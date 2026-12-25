import type { TileState } from '../map/render.ts'
import { type Group, LOCAL_GROUPS } from './groups.ts'
import { TILES } from './provinces.ts'

export type Trip = { id: string; title: string; tileId: string; group: string; start: string; end: string; people: string[]; stops: string[]; note: string } // group: its id; dates are 'YYYY-MM-DD'

export const KEY = 'trips', DAMAGED_KEY = 'trips.damaged'
export const MOVED_KEY = 'trips.moved' // trips that went into an account, each with movedTo: the id of its person
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const SHORT: Record<string, string> = { 'กรุงเทพมหานคร': 'กรุงเทพฯ', 'พระนครศรีอยุธยา': 'อยุธยา' }
const TILE = new Map(TILES.map(t => [t.id, t]))
export const MAX_LAYERS = 5 // one per trip; a tile with more shows their number
const MAX_LABELS = 8

/** Read from the string, not through Date, which would shift the day in some time zones. */
export function formatDates(start: string, end: string): string {
  const [y1, m1, d1] = start.split('-').map(Number), [y2, m2, d2] = end.split('-').map(Number)
  const to = `${d2} ${MONTHS[m2 - 1]} ${y2 + 543}`
  if (start === end) return to
  if (y1 !== y2) return `${d1} ${MONTHS[m1 - 1]} ${y1 + 543} - ${to}`
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]} - ${to}`
  return `${d1}-${to}`
}

// Equal dates compare as equal, so the sort keeps the order they are stored in: the one added later is the newer.
const oldestFirst = (a: Trip, b: Trip) => {
  const x = `${a.start} ${a.end}`, y = `${b.start} ${b.end}`
  return x < y ? -1 : x > y ? 1 : 0
}

/** The trips of the visible groups in the order every screen lists them. */
export const newestFirst = (trips: Trip[], visible: Set<string>): Trip[] =>
  trips.filter(t => visible.has(t.group)).sort(oldestFirst).reverse()

/** Short where the map needs it short. */
export function placeName(tileId: string): string {
  const { name } = TILE.get(tileId)!
  return SHORT[name] ?? name
}

export const placeAndDates = (t: Trip) => `${placeName(t.tileId)} · ${formatDates(t.start, t.end)}`

/** Map state of every tile that has a visible trip. named: a tile that has its label however old its trips are. */
export function buildScene(trips: Trip[], visible: Set<string>, groups: Group[], named?: string): Record<string, TileState> {
  const colors = new Map(groups.map(g => [g.id, g.color]))
  const byTile = new Map<string, Trip[]>() // newest tile first, each list newest trip first
  for (const t of newestFirst(trips, visible)) {
    if (!colors.has(t.group)) continue
    const list = byTile.get(t.tileId)
    if (list) list.push(t)
    else byTile.set(t.tileId, [t])
  }
  return Object.fromEntries([...byTile].map(([id, list], i) => [id, {
    layers: list.slice(0, MAX_LAYERS).map(t => colors.get(t.group)!).reverse(),
    count: list.length,
    landmark: TILE.get(id)!.landmark,
    label: i < MAX_LABELS || id === named ? placeName(id) : undefined,
  }]))
}

export const visitedCount = (trips: Trip[], visible: Set<string>): number =>
  new Set(trips.filter(t => visible.has(t.group)).map(t => TILE.get(t.tileId)!.provinceId)).size

// ---------- storage
const isText = (v: unknown) => typeof v === 'string'
const isList = (v: unknown) => Array.isArray(v) && v.every(isText)
export const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string') return false
  const time = Date.parse(v)
  // the round trip rejects other formats and days like 30 February, which parse rolls over
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === v
}

export function isTrip(v: unknown): v is Trip {
  if (typeof v !== 'object' || !v) return false
  const t = v as Record<keyof Trip, unknown>
  return isText(t.id) && isText(t.title) && isText(t.note) && isList(t.people) && isList(t.stops)
    && TILE.has(t.tileId as string) && LOCAL_GROUPS.some(g => g.id === t.group)
    && isDate(t.start) && isDate(t.end) && (t.end as string) >= (t.start as string)
}

const UNFIT = /^\.{0,2}$|\p{Surrogate}/u // no address can hold such an id

/** Every trip keeps an id of its own, for lists and addresses: a repeated or unfit one gets the next free number. */
export function withOwnIds(trips: Trip[]): Trip[] {
  const taken = new Set(trips.map(t => t.id)), seen = new Set<string>()
  return trips.map(t => {
    const fit = !UNFIT.test(t.id)
    if (fit && !seen.has(t.id)) {
      seen.add(t.id)
      return t
    }
    let n = 2
    while (taken.has(`${fit ? t.id : 'trip'}~${n}`)) n++
    const id = `${fit ? t.id : 'trip'}~${n}`
    taken.add(id)
    return { ...t, id }
  })
}

/** clean: nothing in raw would be lost by saving the trips read from it. */
export function parseTrips(raw: string): { trips: Trip[]; clean: boolean } {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    // data stays undefined: nothing to keep
  }
  const trips = Array.isArray(data) ? data.filter(isTrip) : []
  return { trips: withOwnIds(trips), clean: Array.isArray(data) && trips.length === data.length }
}

/** Makes sure a copy of raw is stored, never replacing another one. false: there is none. */
export function backUp(s: Storage, raw: string): boolean {
  try {
    for (let n = 1; ; n++) {
      const key = n === 1 ? DAMAGED_KEY : `${DAMAGED_KEY}.${n}`
      const copy = s.getItem(key)
      if (copy === raw) return true
      if (copy === null) {
        s.setItem(key, raw)
        return true
      }
    }
  } catch {
    return false
  }
}

/** damaged: something stored could not be used. A copy of the original is then kept under 'trips.damaged'. blocked: the storage cannot be read. */
export function loadTrips(s: Storage): { trips: Trip[]; damaged: boolean; blocked?: boolean } {
  let raw: string | null
  try {
    raw = s.getItem(KEY)
  } catch {
    return { trips: [], damaged: false, blocked: true }
  }
  if (raw === null) return { trips: [], damaged: false }
  const { trips, clean } = parseTrips(raw)
  if (!clean) backUp(s, raw) // without room for it the good trips still load; saveTrips tries again
  return { trips, damaged: !clean }
}

/** false: not saved, and nothing was written over. */
export function saveTrips(s: Storage, trips: Trip[]): boolean {
  try {
    // checked here and not only at load: the value may have changed since, or the copy failed then
    const raw = s.getItem(KEY)
    if (raw !== null && !parseTrips(raw).clean && !backUp(s, raw)) return false
    s.setItem(KEY, JSON.stringify(trips))
    return true
  } catch {
    return false
  }
}

/** Random hex. Not crypto.randomUUID: a page opened over plain http, such as on a phone in the same Wi-Fi, has none. */
export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')

type Stored = ReturnType<typeof loadTrips>
/** Changes what is stored now, never a list read earlier: that one may be older, or empty because reading it failed. In words: why nothing was written. */
function change<Refusal extends string>(s: Storage, job: (trips: Trip[]) => Trip[] | Refusal): Stored | 'unreadable' | 'full' | Refusal {
  let raw: string | null
  try {
    raw = s.getItem(KEY)
  } catch {
    return 'unreadable'
  }
  const { trips, clean } = raw === null ? { trips: [], clean: true } : parseTrips(raw)
  const next = job(trips)
  if (typeof next === 'string') return next
  return next === trips || saveTrips(s, next) ? { trips: next, damaged: !clean } : 'full'
}

export const addTrip = (s: Storage, trip: Trip) => change<never>(s, trips => [...trips, trip])

/** Equal for trips that differ only in their id or in the order of their fields. */
export const contentOf = (trip: Trip) => JSON.stringify({ ...trip, id: undefined }, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v)

/** Adds each beside the trip that has its id, unless its content is stored already. */
export const addCopies = (s: Storage, copies: Trip[]) => change<never>(s, trips => {
  const known = new Set(trips.map(contentOf)), fresh = copies.filter(t => !known.has(contentOf(t)))
  return fresh.length ? withOwnIds([...trips, ...fresh]) : trips
})

/** seen: the trip as the user knows it. If the stored one is another by now, nothing is written over it. */
export const updateTrip = (s: Storage, trip: Trip, seen: Trip) => change<'changed' | 'gone'>(s, trips => {
  const now = trips.find(t => t.id === seen.id)
  if (!now) return 'gone'
  if (contentOf(now) !== contentOf(seen)) return 'changed'
  return trips.map(t => (t === now ? { ...now, ...trip } : t))
})

export const removeTrip = (s: Storage, seen: Trip) => change<'changed'>(s, trips => {
  const now = trips.find(t => t.id === seen.id)
  if (!now) return trips
  if (contentOf(now) !== contentOf(seen)) return 'changed'
  return trips.filter(t => t !== now)
})
