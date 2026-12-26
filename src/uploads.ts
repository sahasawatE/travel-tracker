import { useSyncExternalStore } from 'react'
import { addPhoto, loadPhotos, MAX_PHOTOS, type Photo, removePhoto, shrink, type Shrunk } from './data/photos.ts'
import { ask } from './session.ts'
import { state } from './useTrips.ts'

// The photos of each trip that this page knows, and those on their way. Only in memory: a page that is closed takes along what has not been sent, the trip is saved by then.

/** In the place of a trip: the form of a new one. */
export const FORM = ''
export type Item = Shrunk & { id: string; url: string } // url: of the small one, for this page
export type Batch = {
  there?: Photo[] // in the account; none: not read yet
  at?: number // which reading or change they are of
  trouble?: boolean // the last reading failed
  items: Item[] // not there yet
  preparing: number // chosen, not shrunk yet
  done: number // there since these were sent
  failure?: string // why no more are sent
  left?: string // what was not taken or not removed, and why
}
const EMPTY: Batch = { items: [], preparing: 0, done: 0 }
let all: Record<string, Batch> = {}
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const batch = (key: string) => all[key] ?? EMPTY
function put(key: string, part: Partial<Batch>) {
  const next = { ...batch(key), ...part }
  for (const { url } of batch(key).items.filter(i => !next.items.includes(i))) URL.revokeObjectURL(url)
  all = { ...all, [key]: next }
  listeners.forEach(l => l())
}
export const useBatches = () => useSyncExternalStore(subscribe, () => all)
export const useBatch = (key: string) => useBatches()[key] ?? EMPTY
const photosShown = (trip: string) => batch(trip).there ?? []
/** Of the photos this page shows, those on their way included: their rows may have arrived. */
export const idsIn = (trip: string) => [...photosShown(trip), ...batch(trip).items].map(p => p.id)

let person = 0 // goes up when somebody else, or nobody, is signed in
const choosing = new Set<{ key: string }>(), sending = new Set<string>()
/** Nothing of the person before stays. */
export function forgetPhotos() {
  person++
  choosing.clear()
  sending.clear()
  for (const key of Object.keys(all)) put(key, { items: [] })
  all = {}
  listeners.forEach(l => l())
}

export const roomIn = ({ there = [], items, preparing }: Batch) => MAX_PHOTOS - preparing - new Set([...there, ...items].map(p => p.id)).size
let shrinking: Promise<unknown> = Promise.resolve() // one at a time: a photo of a phone takes some 200 MB once it is unpacked
export async function choose(key: string, files: File[]) {
  const mine = person, job = { key }, taken = files.slice(0, Math.max(0, roomIn(batch(key)))), over = files.length - taken.length, broken: string[] = []
  const left = () => [over && `ใส่ได้ทริปละ ${MAX_PHOTOS} รูป ไม่ได้ใส่ ${over} รูป`, broken.length && `เปิด ${broken.join(', ')} ไม่ได้ ใช้รูปแบบ JPEG PNG หรือ WebP`].filter(Boolean).join(' ') || undefined
  choosing.add(job)
  put(key, { preparing: batch(key).preparing + taken.length, left: left() })
  for (const file of taken) {
    const next = shrinking.then(() => (mine === person ? shrink(file) : null)).catch(() => null)
    shrinking = next
    const shrunk = await next
    if (mine !== person) return
    if (!shrunk) broken.push(file.name)
    const { items, preparing } = batch(job.key) // the trip may have been saved meanwhile
    put(job.key, { preparing: preparing - 1, left: left(), items: shrunk ? [...items, { ...shrunk, id: crypto.randomUUID(), url: URL.createObjectURL(shrunk.small) }] : items })
    if (job.key !== FORM) void start(job.key)
  }
  choosing.delete(job)
}
export const takeBack = (key: string, id: string) => put(key, { items: batch(key).items.filter(i => i.id !== id), left: undefined })

export const hasChosen = () => batch(FORM).items.length + batch(FORM).preparing > 0
/** The new trip is stored: what was chosen in its form follows. In a moment, as it may be asked for while a screen is being drawn. */
export const sendChosen = (trip: string) => queueMicrotask(() => {
  if (!hasChosen()) return
  const { [FORM]: chosen, ...rest } = all
  all = { ...rest, [trip]: chosen }
  for (const job of choosing) if (job.key === FORM) job.key = trip
  listeners.forEach(l => l())
  void start(trip)
})

/** One after the other. What stops one would stop the next as well, so then all wait for the person. */
async function start(trip: string) {
  if (sending.has(trip)) return
  sending.add(trip)
  const mine = person
  while (batch(trip).items.length && !batch(trip).failure) {
    const [item] = batch(trip).items
    const dropped = () => !!batch(trip).failure || !batch(trip).items.includes(item) || !state.book?.trips.some(t => t.id === trip) // or being deleted: see pause
    const failure = await ask(() => addPhoto({ id: item.id, trip }, item).catch(e => {
      throw e === 'denied' && dropped() ? 'gone' : e // the page did that itself: no reason to erase the copy of the other trips
    }), 'photo', () => undefined)
    if (mine !== person) return
    if (failure) {
      put(trip, { failure })
      await load(trip, true) // its row may have arrived
      if (mine !== person) return
    } else {
      await load(trip)
      if (mine !== person) return
      const { items, done } = batch(trip)
      put(trip, { items: items.filter(i => i !== item), done: done + 1 })
    }
  }
  sending.delete(trip)
  const { items, preparing } = batch(trip)
  if (!items.length && !preparing) put(trip, { done: 0, failure: undefined }) // it may have been paused behind the last one
}
export function sendAgain(trip: string) {
  put(trip, { failure: undefined })
  void start(trip)
}
/** What came of them so far is removed too. Where that fails they show as not complete. */
export async function giveUp(trip: string) {
  const { items } = batch(trip)
  put(trip, { items: [], done: 0, failure: undefined })
  await load(trip)
  for (const photo of photosShown(trip).filter(p => items.some(i => i.id === p.id))) await removeOne(photo)
}

let turn = 0
export async function load(trip: string, quietly = false): Promise<void> {
  const at = ++turn, there = await ask(() => loadPhotos(trip), 'look', photos => ({ photos }))
  if (at < (batch(trip).at ?? 0)) return load(trip, quietly) // from before what shows by now
  if (typeof there !== 'string') put(trip, { there: there.photos, trouble: false, at })
  else if (!quietly) put(trip, { trouble: true })
}
/** In words: why it is not known to be done. */
export async function removeOne(photo: Photo): Promise<string | null> {
  const { id, trip, uploaded } = photo, why = await ask(() => removePhoto(photo), 'photo', () => null)
  if (why) {
    await load(trip)
    if (uploaded && !isWhole(photo)) put(trip, { left: why }) // the viewer that asked has closed, as there is no picture any more
  } else put(trip, { there: photosShown(trip).filter(p => p.id !== id), left: undefined, at: ++turn })
  return why
}
export const isWhole = ({ id, trip }: Photo) => photosShown(trip).some(p => p.id === id && p.uploaded)
/** The trip is to be deleted: nothing more goes there, unless it stays. */
export const pause = (trip: string) => batch(trip).items.length && put(trip, { failure: 'หยุดไว้ตอนที่จะลบทริป' })
export const drop = (trip: string) => put(trip, { items: [], done: 0, failure: undefined })
