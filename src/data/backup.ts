import { dayOf } from './draft.ts'
import { backUp, DAMAGED_KEY, isTrip, KEY, type loadTrips, parseTrips, saveTrips, type Trip, withOwnIds } from './trips.ts'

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

/** Equal for trips that differ only in their id or in the order of their fields. */
const contentOf = (trip: Trip) => JSON.stringify({ ...trip, id: undefined }, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v)

export type Imported = ReturnType<typeof loadTrips> & { added: number; skipped: number; unread: number }

/** Adds what the file has and the storage has not. In words: why nothing was changed. */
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
  const good = trips.filter(isTrip), bad = trips.filter(t => !isTrip(t))
  let fresh: Trip[], others: string[]
  try {
    const known = new Set(here.map(contentOf))
    fresh = good.filter(t => !known.has(contentOf(t))) // not compared with each other: twins were two trips there too
    others = [...unreadable, ...(bad.length ? [bad] : [])].map(u => (typeof u === 'string' ? u : JSON.stringify(u)))
  } catch {
    return 'broken' // nested deeper than can be written again
  }
  const next = withOwnIds([...here, ...fresh])
  const kept = others.every(value => backUp(s, value))
  if (!kept || (fresh.length && !saveTrips(s, next))) {
    for (const key of damagedKeys(s)) if (!copies.includes(key)) s.removeItem(key) // made just now, from the file or from what is still stored
    return 'full'
  }
  return { trips: next, damaged: !clean, added: fresh.length, skipped: good.length - fresh.length, unread: bad.length + unreadable.length }
}

/** Remembers the newest trip of the last backup file. Trips are only ever added at the end, so another last one means some are not in it. */
export function noteDownload(s: Storage, trips: Trip[]) {
  try {
    if (trips.length) s.setItem(DOWNLOADED_KEY, trips.at(-1)!.id)
  } catch {
    // full: the reminder comes back at the next visit
  }
}

export function lastDownloaded(s: Storage): string | undefined {
  return s.getItem(DOWNLOADED_KEY) ?? undefined
}
