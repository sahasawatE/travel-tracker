import type { GroupId } from '../map/render.ts'
import { type Tile, TILES } from './provinces.ts'
import { isDate, placeName, type Trip } from './trips.ts'

/** A trip while it is being written. person, stop: typed but not added to their list yet. endSet: the end no longer follows the start. */
export type Draft = Pick<Trip, 'title' | 'start' | 'end' | 'people' | 'stops' | 'note'> & { tileId?: string; group?: GroupId; endSet: boolean; person: string; stop: string }
export const EMPTY: Draft = { title: '', start: '', end: '', endSet: false, people: [], person: '', stops: [], stop: '', note: '' }

export const withStart = (d: Draft, start: string): Draft => ({ ...d, start, end: d.endSet ? d.end : start })
export const withEnd = (d: Draft, end: string): Draft => ({ ...d, end, endSet: end !== '' })

/** The date on the clock of this device. */
export const dayOf = (now: Date) => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

const tidy = (text: string) => text.replace(/[\s\u200b]+/g, ' ').trim()
/** The list with one more name, unless it is empty or already there. */
export function withName(list: string[], text: string): string[] {
  const name = tidy(text)
  return !name || list.includes(name) ? list : [...list, name]
}

export const FIRST_DAY = '1900-01-01'
export type Errors = { title?: string; start?: string; end?: string } // in the order of the fields

export function check({ title, start, end }: Draft, today: string): Errors {
  const errors: Errors = {}
  if (!tidy(title)) errors.title = 'ตั้งชื่อทริปก่อน'
  if (!start) errors.start = 'เลือกวันไปก่อน'
  else if (!isDate(start) || start < FIRST_DAY) errors.start = 'ปีไม่ถูกต้อง'
  else if (start > today) errors.start = 'เลือกวันไปไม่เกินวันนี้'
  if (!end) errors.end = 'เลือกวันกลับก่อน'
  else if (errors.start) return errors // one message is enough: the end mostly follows the start
  else if (!isDate(end)) errors.end = 'ปีไม่ถูกต้อง'
  else if (end < start) errors.end = 'วันกลับอยู่ก่อนวันไป'
  return errors
}

export const toTrip = (d: Draft, tileId: string, group: GroupId): Omit<Trip, 'id'> => ({
  title: tidy(d.title), tileId, group, start: d.start, end: d.end,
  people: withName(d.people, d.person), stops: withName(d.stops, d.stop), note: d.note.trim(),
})

/** Everyone named before, those of the last added trip first. */
export const knownPeople = (trips: Trip[]): string[] => [...new Set(trips.toReversed().flatMap(t => t.people))]

// ---------- search
const plain = (text: string) => text.normalize('NFKC').replace(/[\s\u200bฯ.]/g, '')
const ALSO: Record<string, string> = { 'TH-10': 'กทม', 'TH-30': 'โคราช' }
const NAMES = TILES.map(tile => ({ tile, names: [tile.name, placeName(tile.id), ALSO[tile.id] ?? ''].map(plain) }))

/** Tiles whose name holds the query, those that begin with it first. */
export function findTiles(query: string): Tile[] {
  const q = plain(query)
  if (!q) return []
  const starts = (names: string[]) => names.some(n => n.startsWith(q))
  return NAMES.filter(({ names }) => names.some(n => n.includes(q)))
    .sort((a, b) => +starts(b.names) - +starts(a.names) || a.tile.name.localeCompare(b.tile.name, 'th'))
    .map(({ tile }) => tile)
}
