import { dayOf } from './draft.ts'
import { type Group, groupOf } from './groups.ts'
import { backUp, contentOf, DAMAGED_KEY, isTrip, KEY, type loadTrips, parseTrips, saveTrips, type Trip, withOwnIds } from './trips.ts'

const APP = 'trip-tracker', VERSION = 1
/** Above the largest file the app can write: a browser stores up to 5 Mi characters per site, and one of them takes at most 12 bytes here (see the test). */
export const MAX_BYTES = 64 * 1024 * 1024
const DOWNLOADED_KEY = 'trips.downloaded'

export type Contents = { trips: Trip[]; unreadable: string[] }

const damagedKeys = (s: Storage) => Array.from({ length: s.length }, (_, i) => s.key(i)!).filter(k => k.startsWith(DAMAGED_KEY)).sort()

/** Everything a backup has to hold, as stored now. null: the storage cannot be read. */
export function readAll(s: Storage): Contents | null {
  try {
    const raw = s.getItem(KEY) ?? '[]', { trips, clean } = parseTrips(raw)
    const copies = damagedKeys(s).map(k => s.getItem(k)!)
    return { trips, unreadable: [...new Set(clean ? copies : [...copies, raw])] }
  } catch {
    return null
  }
}

export function backupFile({ trips, unreadable }: Contents, now = new Date()): File {
  const text = JSON.stringify({ app: APP, version: VERSION, exportedAt: now.toISOString(), trips, unreadable })
  return new File([text], `${APP}-${dayOf(now)}.json`, { type: 'application/json' })
}

/** Trips of an account as any device can import them: its three groups are all it knows, so the real name goes beside. */
export const forDevice = (trips: Trip[], groups: Group[]): Trip[] => trips.map(t => {
  const { color, name, private: own } = groupOf(t, groups), { id, title, tileId, start, end, people, stops, note } = t
  return { id, title, tileId, group: own ? 'solo' : color === 'family' ? color : 'friends', start, end, people, stops, note, groupName: name }
})

/** differing: trips of the file that are stored with other content, for example edited since. Not added. */
export type Imported = ReturnType<typeof loadTrips> & { added: number; skipped: number; differing: Trip[]; unread: number }

/** Adds the trips the file has and the storage has not, also deleted ones: nothing remembers those. In words: why nothing was changed. */
export function importTrips(s: Storage, text: string): Imported | 'broken' | 'foreign' | 'newer' | 'unreadable' | 'full' {
  let file: Record<string, unknown>
  try {
    file = JSON.parse(text) ?? {}
  } catch {
    return 'broken'
  }
  const { app, version, trips, unreadable } = file
  if (app !== APP || typeof version !== 'number') return 'foreign'
  if (version > VERSION) return 'newer'
  if (!Array.isArray(trips) || !Array.isArray(unreadable)) return 'broken'

  let raw: string, copies: string[]
  try {
    raw = s.getItem(KEY) ?? '[]'
    copies = damagedKeys(s)
  } catch {
    return 'unreadable'
  }
  const { trips: here, clean } = parseTrips(raw)
  const good = withOwnIds(trips.filter(isTrip)), bad = trips.filter(t => !isTrip(t))
  let fresh: Trip[], differing: Trip[], others: string[]
  try {
    const known = new Set(here.map(contentOf))
    const ids = new Set(here.map(t => t.id)), unknown = good.filter(t => !known.has(contentOf(t))) // not compared with each other: twins were two trips there too
    fresh = unknown.filter(t => !ids.has(t.id))
    differing = unknown.filter(t => ids.has(t.id))
    others = [...unreadable, ...(bad.length ? [bad] : [])].map(u => (typeof u === 'string' ? u : JSON.stringify(u)))
  } catch {
    return 'broken' // nested deeper than can be written again
  }
  const next = [...here, ...fresh]
  const kept = others.every(value => backUp(s, value))
  if (!kept || (fresh.length && !saveTrips(s, next))) {
    for (const key of damagedKeys(s)) if (!copies.includes(key)) s.removeItem(key) // made just now, from the file or from what is still stored
    return 'full'
  }
  return { trips: next, damaged: !clean, added: fresh.length, skipped: good.length - fresh.length - differing.length, differing, unread: bad.length + unreadable.length }
}

/** Stands for a list of trips in few characters: any change to one of them gives another. Not crypto.subtle, which a page over plain http has not. */
export function digest(trips: Trip[]): string {
  const text = JSON.stringify(trips)
  let hash = 0x811c9dc5 // FNV-1a
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return `#${text.length}:${(hash >>> 0).toString(16)}`
}

/** Remembers what the last backup file holds. Another digest means that some trip was added, edited or deleted since. */
export function noteDownload(s: Storage, trips: Trip[]) {
  try {
    s.setItem(DOWNLOADED_KEY, digest(trips))
  } catch {
    // full: the reminder comes back at the next visit
  }
}

/** The digest of the trips in the last backup file. trips: as stored now. */
export function lastDownloaded(s: Storage, trips: Trip[]): string | undefined {
  const marker = s.getItem(DOWNLOADED_KEY)
  if (!marker || marker.startsWith('#')) return marker ?? undefined
  // Earlier versions only added trips and kept the id of the last one. Replaced before the first edit, which that id would not show.
  if (marker === trips.at(-1)?.id) {
    noteDownload(s, trips)
    return digest(trips)
  }
  s.removeItem(DOWNLOADED_KEY)
}
