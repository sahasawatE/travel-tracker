import { expect, test } from 'vitest'
import { check, dayOf, type Draft, EMPTY, findTiles, knownPeople, toTrip, withEnd, withStart } from './draft.ts'
import { SAMPLE } from './sample.ts'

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
