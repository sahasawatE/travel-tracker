import { expect, test } from 'vitest'
import { check, christian, dayOf, type Draft, EMPTY, findTiles, fromTrip, knownPeople, toTrip, withEnd, withStart } from './draft.ts'
import { SAMPLE } from './sample.ts'
import type { Trip } from './trips.ts'

const names = (query: string) => findTiles(query).map(t => t.name)
const draft = (over: Partial<Draft> = {}): Draft => ({ ...EMPTY, title: 'ปัวหน้าหนาว', start: '2026-01-23', end: '2026-01-25', ...over })

test('search finds Thai names, short names and islands, whatever the spaces', () => {
  expect(names('น่าน')).toEqual(['น่าน'])
  expect(names('กรุงเทพ')).toEqual(['กรุงเทพมหานคร'])
  expect(names('กรุงเทพฯ')).toEqual(['กรุงเทพมหานคร'])
  expect(names('อยุธยา')).toEqual(['พระนครศรีอยุธยา'])
  expect(names('โคราช')).toEqual(['นครราชสีมา'])
  expect(names(' เชียง ใหม่ ')).toEqual(['เชียงใหม่'])
  expect(names('ล\u0e4d\u0e32พูน')).toEqual(['ลำพูน']) // am typed as two signs
  expect(names('สมุย')).toEqual(['เกาะสมุย'])
  expect(names('นคร').slice(0, 2).every(n => n.startsWith('นคร'))).toBe(true)
  expect(names('ปารีส')).toEqual([])
  expect(names('  ')).toEqual([])
})

test('the end follows the start until it is set by hand', () => {
  let d = withStart(EMPTY, '2026-01-23')
  expect(d.end).toBe('2026-01-23')
  d = withStart(d, '2026-01-20')
  expect(d.end).toBe('2026-01-20')
  d = withStart(withEnd(d, '2026-01-25'), '2026-01-21')
  expect(d).toMatchObject({ start: '2026-01-21', end: '2026-01-25' })
  expect(withStart(withEnd(d, ''), '2026-01-02').end).toBe('2026-01-02') // emptied: follows again
})

test('name and dates are required and must make sense', () => {
  const today = '2026-01-25'
  expect(check(draft(), today)).toEqual({})
  expect(Object.keys(check(EMPTY, today))).toEqual(['title', 'start', 'end'])
  expect(Object.keys(check(draft({ title: ' \n ' }), today))).toEqual(['title'])
  expect(check(draft({ start: '2026-01-26', end: '2026-01-27' }), today).start).toContain('วันนี้')
  expect(check(draft({ start: today, end: '2026-01-30' }), today)).toEqual({}) // still on the way
  expect(Object.keys(check(draft({ end: '2026-01-22' }), today))).toEqual(['end'])
  expect(Object.keys(check(draft({ start: '12024-01-01' }), today))).toEqual(['start']) // could never be read again
  expect(Object.keys(check(draft({ start: '0026-01-01' }), today))).toEqual(['start'])
})

test('Buddhist years become Christian ones, also when only one of the two dates was corrected', () => {
  expect(christian('2568-01-23')).toBe('2025-01-23')
  expect(christian('2400-01-01')).toBe('1857-01-01')
  expect(christian('2399-12-31')).toBe('2399-12-31')
  expect(christian('2568-02-29')).toBe('2568-02-29') // 2025 has no such day: left to be refused
  expect(christian('')).toBe('')
  const today = '2026-01-25', typed = withStart(withEnd(withStart(EMPTY, '2568-01-23'), '2568-01-25'), '2025-01-23')
  expect(check({ ...typed, title: 'ปัว' }, today)).toEqual({})
  expect(toTrip(typed, 'TH-55', 'solo')).toMatchObject({ start: '2025-01-23', end: '2025-01-25' })
  expect(Object.keys(check(draft({ start: '2568-02-29', end: '2568-02-29' }), today))).toEqual(['start'])
})

test('a trip lasts at most 365 days, and the end is judged even while the start is wrong', () => {
  const today = '2026-01-25', start = '2025-01-10'
  expect(check(draft({ start, end: '2026-01-10' }), today)).toEqual({})
  expect(check(draft({ start, end: '2026-01-11' }), today)).toEqual({ end: 'วันกลับห่างจากวันไปเกิน 1 ปี' })
  expect(Object.keys(check(draft({ start: '2026-02-10', end: '2026-02-01' }), today))).toEqual(['start', 'end'])
  expect(Object.keys(check(draft({ start: '', end: '0026-01-01' }), today))).toEqual(['start', 'end'])
})

test('invisible characters do not count as a name, and do not split words', () => {
  expect(Object.keys(check(draft({ title: '\u200b\u200d \u2060\ufe0f\u3164' }), '2026-01-25'))).toEqual(['title'])
  expect(toTrip(draft({ title: 'ปัว\u200bหน้า\u200bหนาว 👨‍👩‍👧', person: '\u200b' }), 'TH-55', 'solo')).toMatchObject({ title: 'ปัวหน้าหนาว 👨‍👩‍👧', people: [] })
})

test('the day is the one on the clock here, not in London', () => {
  expect(dayOf(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05')
  expect(dayOf(new Date(2026, 0, 5, 23, 50))).toBe('2026-01-05')
})

test('saving trims, and counts a name or stop still in its box once', () => {
  const trip = toTrip(draft({ title: '  ปัว  หน้าหนาว ', people: ['มิน'], person: ' ต้น ', stops: ['วัดภูมินทร์'], stop: 'วัดภูมินทร์', note: ' หนาว\nมาก \n' }), 'TH-55', 'solo')
  expect(trip).toEqual({
    title: 'ปัว หน้าหนาว', tileId: 'TH-55', group: 'solo', start: '2026-01-23', end: '2026-01-25',
    people: ['มิน', 'ต้น'], stops: ['วัดภูมินทร์'], note: 'หนาว\nมาก',
  })
})

test('names used before come once each, those of the last added trip first', () => {
  const [a, b] = SAMPLE
  expect(knownPeople([{ ...a, people: ['มิน', 'ต้น'] }, { ...b, people: ['แม่', 'มิน'] }])).toEqual(['แม่', 'มิน', 'ต้น'])
})

test('names are known also where arrays have no toReversed', () => {
  const trips = [{ people: ['มิน'] }, { people: ['ต้น'] }] as Parameters<typeof knownPeople>[0]
  const real = Array.prototype.toReversed
  Array.prototype.toReversed = undefined as never
  try {
    expect(knownPeople(trips)).toEqual(['ต้น', 'มิน'])
    expect(trips[0].people).toEqual(['มิน']) // the trips stay in their order
  } finally {
    Array.prototype.toReversed = real
  }
})

test('a trip opened for editing and saved as it is stays the same, and its end stays when the start moves', () => {
  for (const { id: _, ...trip } of SAMPLE) {
    expect(toTrip(fromTrip({ id: 'x', ...trip }), trip.tileId, trip.group)).toEqual(trip)
    expect(check(fromTrip({ id: 'x', ...trip }), '2026-12-25')).toEqual({})
  }
  expect(withStart(fromTrip({ ...SAMPLE[0], start: '2025-01-05', end: '2025-01-05' }), '2025-01-03').end).toBe('2025-01-05')
})

// as an import may bring it
const odd: Trip = { id: 'x', title: ' ปัว  หน้าหนาว', tileId: 'TH-55', group: 'solo', start: '2568-01-01', end: '2570-01-01', people: [' มิน', ' มิน'], stops: ['ปัว  '], note: ' ฝน \n' }
const { id: _, ...asStored } = odd

test('what an edit leaves alone is neither judged nor changed', () => {
  const today = '2026-12-25', d = { ...fromTrip(odd), note: 'ใหม่ ' }
  expect(check(d, today, odd)).toEqual({})
  expect(toTrip(d, 'TH-55', 'solo', odd)).toEqual({ ...asStored, note: 'ใหม่' })
  expect(toTrip({ ...fromTrip(odd), title: ' ก ', person: 'ต้น' }, 'TH-55', 'solo', odd)).toEqual({ ...asStored, title: 'ก', people: [' มิน', ' มิน', 'ต้น'] })
  expect(check(fromTrip({ ...odd, start: '2099-01-01', end: '2099-01-01' }), today, { ...odd, start: '2099-01-01', end: '2099-01-01' })).toEqual({})
  expect(Object.keys(check(fromTrip({ ...odd, title: ' ' }), today, { ...odd, title: ' ' }))).toEqual(['title'])
})

test('a date that was changed is judged, also against the one that was not', () => {
  const today = '2026-12-25', seen = { ...odd, start: '2025-01-05', end: '2025-01-06' }
  const errors = (over: Partial<Draft>, trip = seen) => check({ ...fromTrip(trip), ...over }, today, trip)
  expect(errors({ start: '2025-01-07' })).toEqual({ end: 'วันกลับอยู่ก่อนวันไป' })
  expect(errors({ end: '2025-01-04' })).toEqual({ end: 'วันกลับอยู่ก่อนวันไป' })
  expect(Object.keys(errors({ start: '' }))).toEqual(['start'])
  expect(Object.keys(errors({ end: '' }))).toEqual(['end'])
  expect(Object.keys(errors({ start: '2099-01-01', end: '2099-01-01' }))).toEqual(['start'])
  expect(errors({ start: '2568-01-04' })).toEqual({}) // typed as a Buddhist year
  expect(toTrip({ ...fromTrip(seen), start: '2568-01-04' }, 'TH-55', 'solo', seen)).toMatchObject({ start: '2025-01-04', end: '2025-01-06' })
  expect(Object.keys(errors({ start: '2568-01-04' }, odd))).toEqual(['end']) // the other one is still in the year 2570
})
