import { type Tile, TILES } from './provinces.ts'
import { isDate, placeName, type Trip } from './trips.ts'

/** A trip while it is being written. person, stop: typed but not added to their list yet. endSet: the end no longer follows the start. */
export type Draft = Pick<Trip, 'title' | 'start' | 'end' | 'people' | 'stops' | 'note'> & { tileId?: string; group?: string; endSet: boolean; person: string; stop: string }
export const EMPTY: Draft = { title: '', start: '', end: '', endSet: false, people: [], person: '', stops: [], stop: '', note: '' }

export const withStart = (d: Draft, start: string): Draft => ({ ...d, start, end: d.endSet ? d.end : start })
export const withEnd = (d: Draft, end: string): Draft => ({ ...d, end, endSet: end !== '' })

/** Thais count years 543 ahead, and a date field takes such a year for a far one. */
export function christian(date: string): string {
  const [year, ...rest] = date.split('-'), ours = [Number(year) - 543, ...rest].join('-')
  return Number(year) >= 2400 && isDate(ours) ? ours : date
}
/** As they would be stored. seen: the trip that is edited; a date left as it is there is not read anew. */
export const datesOf = ({ start, end }: Draft, seen?: Trip) => ({ start: start === seen?.start ? start : christian(start), end: end === seen?.end ? end : christian(end) })

/** The date on the clock of this device. */
export const dayOf = (now = new Date()) => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

export const tidy = (text: string) => (/^[\s\p{Cc}\p{DI}]*$/u.test(text) ? '' : text.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim()) // DI: characters that show nothing
/** The list with one more name, unless it is empty or already there. */
export function withName(list: string[], text: string): string[] {
  const name = tidy(text)
  return !name || list.includes(name) ? list : [...list, name]
}

export const FIRST_DAY = '1900-01-01'
export type Errors = { title?: string; start?: string; end?: string } // in the order of the fields

/** seen: the trip that is edited. A date left as it is there is only judged against one that was changed. */
export function check(draft: Draft, today: string, seen?: Trip): Errors {
  const errors: Errors = {}, { start, end } = datesOf(draft, seen), newStart = start !== seen?.start, newEnd = end !== seen?.end
  const real = (date: string) => isDate(date) && date >= FIRST_DAY
  if (!tidy(draft.title)) errors.title = 'ตั้งชื่อทริปก่อน'
  if (newStart) {
    if (!start) errors.start = 'เลือกวันไปก่อน'
    else if (!real(start)) errors.start = 'ปีไม่ถูกต้อง'
    else if (start > today) errors.start = 'เลือกวันไปไม่เกินวันนี้'
  }
  const pair = (newStart || newEnd) && (!newStart || real(start))
  if (!end) errors.end = 'เลือกวันกลับก่อน'
  else if (newEnd && !real(end)) errors.end = 'ปีไม่ถูกต้อง'
  else if (pair && end < start) errors.end = 'วันกลับอยู่ก่อนวันไป'
  else if (pair && Date.parse(end) - Date.parse(start) > 365 * 86_400_000) errors.end = 'วันกลับห่างจากวันไปเกิน 1 ปี'
  return errors
}

/** seen: the trip that is edited. What was left alone stays exactly as it is there. */
export const toTrip = (d: Draft, tileId: string, group: string, seen?: Trip): Omit<Trip, 'id'> => ({
  title: d.title === seen?.title ? d.title : tidy(d.title), tileId, group, ...datesOf(d, seen),
  people: withName(d.people, d.person), stops: withName(d.stops, d.stop), note: d.note === seen?.note ? d.note : d.note.trim(),
})

/** endSet: moving the start of a trip that is already dated must not move its end unasked. */
export const fromTrip = ({ title, tileId, group, start, end, people, stops, note }: Trip): Draft =>
  ({ ...EMPTY, title, tileId, group, start, end, endSet: true, people, stops, note })

/** Everyone named before, those of the last added trip first. friends: the people of the group come before them. */
export const knownPeople = (trips: Trip[], friends: string[] = []): string[] => [...new Set([...friends, ...[...trips].reverse().flatMap(t => t.people)])]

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
