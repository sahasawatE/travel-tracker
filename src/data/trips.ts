import type { GroupId, TileState } from '../map/render.ts'
import { TILES } from './provinces.ts'

export type Trip = { id: string; title: string; tileId: string; group: GroupId; start: string; end: string; people: string[]; stops: string[]; note: string } // dates are 'YYYY-MM-DD'

const KEY = 'trips', DAMAGED_KEY = 'trips.damaged'
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const SHORT: Record<string, string> = { 'กรุงเทพมหานคร': 'กรุงเทพฯ', 'พระนครศรีอยุธยา': 'อยุธยา' }
const TILE = new Map(TILES.map(t => [t.id, t]))
const MAX_LAYERS = 5, MAX_LABELS = 8

/** Read from the string, not through Date, which would shift the day in some time zones. */
export function formatDates(start: string, end: string): string {
  const [y1, m1, d1] = start.split('-').map(Number), [y2, m2, d2] = end.split('-').map(Number)
  const to = `${d2} ${MONTHS[m2 - 1]} ${y2 + 543}`
  if (start === end) return to
  if (y1 !== y2) return `${d1} ${MONTHS[m1 - 1]} ${y1 + 543} - ${to}`
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]} - ${to}`
  return `${d1}-${to}`
}

const oldestFirst = (a: Trip, b: Trip) => {
  const x = `${a.start} ${a.end} ${a.id}`, y = `${b.start} ${b.end} ${b.id}`
  return x < y ? -1 : x > y ? 1 : 0
}

/** Map state of every tile that has a visible trip. */
export function buildScene(trips: Trip[], visible: Set<GroupId>): Record<string, TileState> {
  const byTile = new Map<string, Trip[]>() // newest tile first, each list newest trip first
  for (const t of trips.filter(t => visible.has(t.group)).sort(oldestFirst).reverse()) {
    const list = byTile.get(t.tileId)
    if (list) list.push(t)
    else byTile.set(t.tileId, [t])
  }
  return Object.fromEntries([...byTile].map(([id, list], i) => {
    const tile = TILE.get(id)!
    return [id, {
      layers: list.slice(0, MAX_LAYERS).map(t => t.group).reverse(),
      count: list.length,
      landmark: tile.landmark,
      label: i < MAX_LABELS ? SHORT[tile.name] ?? tile.name : undefined,
    }]
  }))
}

export const visitedCount = (trips: Trip[], visible: Set<GroupId>): number =>
  new Set(trips.filter(t => visible.has(t.group)).map(t => TILE.get(t.tileId)!.provinceId)).size

// ---------- storage
const isText = (v: unknown) => typeof v === 'string'
const isList = (v: unknown) => Array.isArray(v) && v.every(isText)
const isDate = (v: unknown) => {
  if (typeof v !== 'string') return false
  const time = Date.parse(v)
  // the round trip rejects other formats and days like 30 February, which parse rolls over
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === v
}

function isTrip(v: unknown): v is Trip {
  if (typeof v !== 'object' || !v) return false
  const t = v as Record<keyof Trip, unknown>
  return isText(t.id) && isText(t.title) && isText(t.note) && isList(t.people) && isList(t.stops)
    && TILE.has(t.tileId as string) && ['friends', 'family', 'solo'].includes(t.group as string)
    && isDate(t.start) && isDate(t.end) && (t.end as string) >= (t.start as string)
}

/** damaged: something stored could not be used. The original is then kept under 'trips.damaged'. */
export function loadTrips(s: Storage): { trips: Trip[]; damaged: boolean } {
  let raw: string | null
  try {
    raw = s.getItem(KEY)
  } catch {
    return { trips: [], damaged: false } // storage is blocked
  }
  if (raw === null) return { trips: [], damaged: false }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    // data stays undefined: nothing to keep
  }
  const trips = Array.isArray(data) ? data.filter(isTrip) : []
  if (Array.isArray(data) && trips.length === data.length) return { trips, damaged: false }
  try {
    // the first copy wins: a later one must not replace what was lost first
    if (s.getItem(DAMAGED_KEY) === null) s.setItem(DAMAGED_KEY, raw)
  } catch {
    // no room for the copy; the good trips still load
  }
  return { trips, damaged: true }
}

/** false: not saved. */
export function saveTrips(s: Storage, trips: Trip[]): boolean {
  try {
    s.setItem(KEY, JSON.stringify(trips))
    return true
  } catch {
    return false
  }
}
