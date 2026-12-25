import { expect, test } from 'vitest'
import { digest, lastDownloaded, noteDownload } from './backup.ts'
import { BAD_ID, putAside, tidied, unfit } from './move.ts'
import { loadTrips, type Trip } from './trips.ts'

const trip = (id: string, over: Partial<Trip> = {}): Trip =>
  ({ id, title: id, tileId: 'TH-50', group: 'friends', start: '2025-01-01', end: '2025-01-02', people: [], stops: [], note: '', ...over })

/** beforeSet: called with the number of the write that is about to happen; may throw, as a full storage does, or write as another tab. */
function storage(entries: Record<string, string>, beforeSet: (n: number, map: Map<string, string>) => void = () => {}) {
  const map = new Map(Object.entries(entries))
  let n = 0
  return {
    map,
    get length() { return map.size },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem(k: string, v: string) {
      beforeSet(++n, map)
      map.set(k, v)
    },
    removeItem: (k: string) => void map.delete(k),
  } as unknown as Storage & { map: Map<string, string> }
}
const full = () => { throw new DOMException('full', 'QuotaExceededError') }
const list = (s: { map: Map<string, string> }, key: string) => JSON.parse(s.map.get(key) ?? '[]') as (Trip & { movedTo?: string })[]
const ids = (s: { map: Map<string, string> }, key: string) => list(s, key).map(t => t.id)

test('what was moved goes beside, with whom it was moved to and all it held, and the rest stays', () => {
  const a = { ...trip('a'), groupName: 'แก๊งดำน้ำ' }, s = storage({ trips: JSON.stringify([a, trip('b'), trip('c')]) })
  expect(putAside(s, [a, trip('c')], 'me')).toBe(true)
  expect(ids(s, 'trips')).toEqual(['b'])
  expect(list(s, 'trips.moved')).toEqual([{ ...a, movedTo: 'me' }, { ...trip('c'), movedTo: 'me' }])
})

test('earlier moved trips are added to, also those of somebody else, and the same one is not kept twice', () => {
  const s = storage({ trips: JSON.stringify([trip('a'), trip('b')]), 'trips.moved': JSON.stringify([{ ...trip('a'), movedTo: 'other' }, { ...trip('b'), movedTo: 'me' }]) })
  expect(putAside(s, [trip('a'), trip('b')], 'me')).toBe(true)
  expect(list(s, 'trips.moved').map(t => [t.id, t.movedTo])).toEqual([['a', 'other'], ['b', 'me'], ['a', 'me']])
  expect(ids(s, 'trips')).toEqual([])
})

test('a trip edited or added in another tab meanwhile stays, also between the two writes', () => {
  const edited = trip('a', { note: 'แก้แล้ว' })
  let s = storage({ trips: JSON.stringify([edited, trip('b'), trip('new')]) })
  expect(putAside(s, [trip('a'), trip('b')], 'me')).toBe(true)
  expect(list(s, 'trips')).toEqual([edited, trip('new')])
  expect(ids(s, 'trips.moved')).toEqual(['b'])

  s = storage({ trips: JSON.stringify([trip('a'), trip('b')]) }, (n, map) => {
    if (n === 1) map.set('trips', JSON.stringify([edited, trip('b'), trip('new')]))
  })
  expect(putAside(s, [trip('a'), trip('b')], 'me')).toBe(true)
  expect(list(s, 'trips')).toEqual([edited, trip('new')])
})

test('a write that fails leaves every trip in one place or in both, never in none, and trying again ends well', () => {
  const start = { trips: JSON.stringify([trip('a'), trip('b'), trip('c')]), 'trips.moved': JSON.stringify([{ ...trip('old'), movedTo: 'other' }]) }
  for (let at = 1; at <= 2; at++) {
    let broken = true
    const s = storage(start, n => { if (broken && n >= at) full() })
    expect(putAside(s, [trip('a'), trip('b')], 'me'), `${at}`).toBe(false)
    expect(s.map.get('trips')).toBe(start.trips) // byte for byte
    expect(ids(s, 'trips.moved')).toEqual(at === 1 ? ['old'] : ['old', 'a', 'b'])
    broken = false
    expect(putAside(s, [trip('a'), trip('b')], 'me')).toBe(true)
    expect([ids(s, 'trips'), ids(s, 'trips.moved')]).toEqual([['c'], ['old', 'a', 'b']])
  }
})

test('nothing moved writes nothing, and a storage that cannot be read is no reason to fail loudly', () => {
  const raw = ` ${JSON.stringify([trip('a')])}`, s = storage({ trips: raw }, full)
  expect(putAside(s, [], 'me')).toBe(true)
  expect(putAside(s, [trip('z')], 'me')).toBe(true)
  expect(s.map.get('trips')).toBe(raw)
  expect(putAside({ getItem: full } as unknown as Storage, [trip('a')], 'me')).toBe(false)
})

test('trips that cannot be read stay in their copy, and a moved list that cannot be read is not written over', () => {
  const raw = JSON.stringify([trip('a'), { broken: true }]), s = storage({ trips: raw, 'trips.damaged': 'earlier', 'trips.moved': '{oops' })
  expect(putAside(s, [trip('a')], 'me')).toBe(true)
  expect(ids(s, 'trips')).toEqual([])
  expect(ids(s, 'trips.moved')).toEqual(['a'])
  const copies = [...s.map].filter(([k]) => k.startsWith('trips.damaged')).map(([, v]) => v)
  expect(copies.sort()).toEqual(['earlier', raw, '{oops'].sort())
})

test('what is no trip in the moved list keeps nothing from leaving, and stays in it', () => {
  const odd = [null, 7, 'x', [], {}, { id: 'half' }], s = storage({ trips: JSON.stringify([trip('a'), trip('b')]), 'trips.moved': JSON.stringify(odd) })
  expect(putAside(s, [trip('a')], 'me')).toBe(true)
  expect(ids(s, 'trips')).toEqual(['b'])
  expect(list(s, 'trips.moved')).toEqual([...odd, { ...trip('a'), movedTo: 'me' }])
})

test('two trips with one id in the storage are told apart as the app shows them', () => {
  const s = storage({ trips: JSON.stringify([trip('x', { title: '1' }), trip('x', { title: '2' })]) }), [, second] = loadTrips(s).trips
  expect(putAside(s, [second], 'me')).toBe(true)
  expect(list(s, 'trips').map(t => t.title)).toEqual(['1'])
  expect(list(s, 'trips.moved')).toEqual([{ ...second, movedTo: 'me' }])
})

test('trips that were in the last backup file still are after a move, and others are not said to be', () => {
  const all = [trip('a'), trip('b')], raw = JSON.stringify(all)
  let s = storage({ trips: raw })
  noteDownload(s, all)
  putAside(s, [trip('a')], 'me')
  expect(lastDownloaded(s, loadTrips(s).trips)).toBe(digest([trip('b')]))
  s = storage({ trips: raw })
  noteDownload(s, [trip('a')])
  putAside(s, [trip('a')], 'me')
  expect(lastDownloaded(s, loadTrips(s).trips)).not.toBe(digest([trip('b')]))
})

test('what the database would refuse is said in words', () => {
  const many = (n: number, text = 'ก') => Array.from({ length: n }, () => text)
  const fits: Partial<Trip>[] = [
    { title: '😀'.repeat(200), note: '😀'.repeat(5000), people: many(100, 'ก'.repeat(100)), stops: many(100, 'ก'.repeat(100)) },
    { title: ' ', people: [''], note: '\u200b\n\t"\\' }, { start: '0001-01-01', end: '9999-12-31' }, { id: 'ก'.repeat(100) },
  ]
  for (const over of fits) expect(unfit(trip('a', over)), JSON.stringify(over).slice(0, 80)).toBeUndefined()
  for (const [over, why] of [
    [{ title: '' }, 'ไม่มีชื่อทริป'], [{ title: 'ก'.repeat(201) }, 'ชื่อทริปยาวเกิน 200 ตัวอักษร'],
    [{ people: many(101) }, 'มีคนไปด้วยเกิน 100 คน'], [{ stops: many(101) }, 'มีจุดแวะเกิน 100 แห่ง'],
    [{ people: ['ก'.repeat(101)] }, 'มีชื่อคนยาวเกิน 100 ตัวอักษร'], [{ stops: ['ก'.repeat(101)] }, 'มีชื่อจุดแวะยาวเกิน 100 ตัวอักษร'],
    [{ note: 'ก'.repeat(5001) }, 'บันทึกยาวเกิน 5,000 ตัวอักษร'],
    [{ start: '0000-01-01' }, 'วันที่ไม่ถูกต้อง'], [{ end: '+010000-01' }, 'วันที่ไม่ถูกต้อง'],
    [{ title: 'a\0' }, 'ชื่อทริปมีตัวอักษรที่เสียอยู่'], [{ people: ['\ud800'] }, 'ชื่อคนมีตัวอักษรที่เสียอยู่'], [{ stops: ['\ud800'] }, 'จุดแวะมีตัวอักษรที่เสียอยู่'], [{ note: '\udc00' }, 'บันทึกมีตัวอักษรที่เสียอยู่'],
    [{ id: 'a\0' }, BAD_ID], [{ id: 'a'.repeat(101), title: '' }, BAD_ID], // first: no edit helps against it
  ] as [Partial<Trip>, string][]) expect(unfit(trip('a', over))).toBe(why)
})

test('what a form would tidy makes no other trip, and everything else does', () => {
  const text = (over: Partial<Trip>) => JSON.stringify(tidied(trip('a', over)))
  for (const [loose, tidy] of [
    [{ title: ' เดิน  ช้า ' }, { title: 'เดิน ช้า' }], [{ people: ['ต้น ', '\u200b'] }, { people: ['ต้น'] }], [{ stops: ['ปัว\u00a0'] }, { stops: ['ปัว'] }], [{ note: '\nก\n\nข ' }, { note: 'ก\n\nข' }],
  ]) expect(text(loose)).toBe(text(tidy))
  for (const [one, other] of [
    [{ title: 'เดินช้า' }, { title: 'เดิน ช้า' }], [{ people: ['ต้น', 'นิด'] }, { people: ['นิด', 'ต้น'] }], [{ stops: ['ปัว', 'ปัว'] }, { stops: ['ปัว'] }], [{ note: 'ก\nข' }, { note: 'ก ข' }],
  ]) expect(text(one)).not.toBe(text(other))
})
