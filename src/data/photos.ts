import { type AccountTrip, asOne, client, deleteGroup, remove, within } from './account.ts'

// The photos of trips. A row is there before its two files and goes after them, see supabase/migrations: only so nothing is left that nobody can count or remove.

export type Photo = { id: string; trip: string; width: number; height: number; uploaded: boolean } // uploaded: both files have arrived
export type Shrunk = { large: Blob; small: Blob; width: number; height: number }
export const MAX_PHOTOS = 10 // of a trip; the database holds to it
const MAX_BYTES = 1024 ** 2 // of a file; likewise
const UPLOAD_LIMIT = 60_000 // a photo takes a slow connection longer than a trip

// ---------- on the device
async function draw(from: HTMLImageElement | HTMLCanvasElement, width: number, height: number) {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!
  canvas.width = width
  canvas.height = height
  pen.fillStyle = '#fff' // a JPEG shows what is transparent as black
  pen.fillRect(0, 0, width, height)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(from, 0, 0, width, height)
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality))
    if (blob && blob.size <= MAX_BYTES) return { canvas, blob }
  }
  throw new Error('no JPEG of this size')
}
/** Drawn anew, so nothing of the file but the picture is left: not where it was taken, either. The browser turns it upright. Throws when it cannot read the file. */
export async function shrink(file: File): Promise<Shrunk> {
  const image = new Image(), url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    const fit = (most: number) => [w, h].map(side => Math.max(1, Math.round(side * Math.min(1, most / Math.max(w, h))))) as [number, number]
    const [width, height] = fit(1600), large = await draw(image, width, height)
    const small = await draw(large.canvas, ...fit(400))
    large.canvas.width = small.canvas.width = 0 // Safari frees the memory of a canvas late
    return { large: large.blob, small: small.blob, width, height }
  } finally {
    image.src = ''
    URL.revokeObjectURL(url)
  }
}

// ---------- in the account
const bucket = () => client.storage.from('photos')
type Size = 'large' | 'small'
const nameOf = ({ id, trip }: Pick<Photo, 'id' | 'trip'>, size: Size) => `${trip}/${id}${size === 'small' ? '-s' : ''}.jpg`
type Stored<T> = { data: T | null; error: { message: string; status?: number; statusCode?: string; code?: string } | null }
/** In the shape of the answers of the database. The storage server puts the real status into the body. */
const stored = <T>(job: (signal: AbortSignal) => PromiseLike<Stored<T>>) => () => ({
  async abortSignal(signal: AbortSignal) {
    const { data, error } = await job(signal)
    const status = Number(error?.statusCode) || error?.status || 0, denied = error?.code === 'AccessDenied', session = denied && /claim|signature|JWS/.test(error.message) // it calls a session that is over a missing right
    return { data, error: error && { code: denied ? '42501' : error.code === 'NoSuchKey' ? error.code : '', message: error.message }, status: !error ? 200 : session ? 401 : status }
  },
})

export const loadPhotos = (trip: string): Promise<Photo[]> => within(async ask => {
  const rows = await ask(() => client.from('photos').select('id, width, height, uploaded').eq('trip_id', trip).order('created_at').order('id'))
  return rows.map(r => ({ ...r, trip, uploaded: !!r.uploaded }))
})
/** Asks the server each time and keeps nothing: whoever has left the group gets it no more, and whoever comes next at this browser finds nothing. */
export const loadFile = (photo: Photo, size: Size): Promise<Blob> =>
  within(ask => ask(stored(signal => bucket().download(nameOf(photo, size), {}, { cache: 'no-store', signal }))), UPLOAD_LIMIT)

/** Safe to repeat with the same id: nothing is there twice, and a file that has arrived stays as it is. */
export const addPhoto = (photo: Pick<Photo, 'id' | 'trip'>, { width, height, ...files }: Shrunk): Promise<void> => within(async (ask, me) => {
  await ask(() => client.from('photos').upsert({ id: photo.id, trip_id: photo.trip, uploaded_by: me, width, height }, { onConflict: 'id', ignoreDuplicates: true }).select('id'))
  for (const size of ['large', 'small'] as const) {
    await ask(stored(async () => {
      const { data, error } = await bucket().upload(nameOf(photo, size), files[size], { cacheControl: '0, no-store' }) // the server writes max-age= before it: no cache on the way may keep it
      return { data, error: error?.statusCode === '409' ? null : error } // it has arrived before
    }))
  }
}, UPLOAD_LIMIT)

const AT_ONCE = 500 // two files each, and the server takes 1,000 names
async function removeFiles(photos: Pick<Photo, 'id' | 'trip'>[]) {
  const { step } = asOne()
  for (let n = 0; n < photos.length; n += AT_ONCE) {
    const names = photos.slice(n, n + AT_ONCE).flatMap(p => [nameOf(p, 'large'), nameOf(p, 'small')])
    await step(() => within(ask => ask(stored(() => bucket().remove(names))), UPLOAD_LIMIT))
  }
}
/** Files first, then what they belong to. Once files may have gone, whatever fails must say so. */
async function removeWith(photos: Pick<Photo, 'id' | 'trip'>[], rest: () => Promise<void>) {
  const { step } = asOne()
  try {
    await step(() => removeFiles(photos))
    await step(rest)
  } catch (e) {
    throw e === 'changed' ? 'half' : e === 'offline' || e === 'refused' ? 'partly' : e
  }
}
/** Goes on where an earlier try has stopped. */
export const removePhoto = (photo: Pick<Photo, 'id' | 'trip'>): Promise<void> => removeWith([photo], () => within(async ask => {
  if ((await ask(() => client.from('photos').delete().eq('id', photo.id).select('id'))).length) return
  const there = await ask(() => client.from('photos').select('id').eq('id', photo.id)), trips = await ask(() => client.from('trips').select('id').eq('id', photo.trip))
  if (there.length || !trips.length) throw 'denied' // whoever may not see the trip any more would not see the photo either
}))

const sameIds = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join()
/**
 * Files cannot come back, so before they go it looks once more whether the trip is still as the person has seen it, with no photo they do not know of.
 * What is left is a change between this look and the deletion: then the trip stays without its photos, and that is said.
 */
export async function removeTrip(trip: AccountTrip, known: string[]): Promise<void> {
  const { step } = asOne()
  const [there] = await step(() => within(ask => ask(() => client.from('trips').select('updated_at, photos(id)').eq('id', trip.id))))
  if (!there?.photos.length) return step(() => remove(trip, trip))
  if (there.updated_at !== trip.updatedAt || there.photos.some(p => !known.includes(p.id))) throw 'changed'
  await step(() => removeWith(there.photos.map(p => ({ id: p.id, trip: trip.id })), () => remove(trip, trip)))
}
/** Likewise. trips, people: the ids the owner has been shown. */
export async function removeGroup(id: string, trips: string[], people: string[]): Promise<void> {
  const { me, step } = asOne()
  const [there] = await step(() => within(ask => ask(() => client.from('groups').select('owner, members(user_id), trips(id, photos(id))').eq('id', id))))
  const photos = there?.trips.flatMap(t => t.photos.map(p => ({ id: p.id, trip: t.id }))) ?? []
  if (!photos.length) return step(() => deleteGroup(id, trips, people))
  if (there.owner !== me) throw 'denied'
  if (!sameIds(there.trips.map(t => t.id), trips) || !sameIds(there.members.map(m => m.user_id), people)) throw 'changed'
  await step(() => removeWith(photos, () => deleteGroup(id, trips, people)))
}
