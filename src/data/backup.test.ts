import { expect, test } from 'vitest'
import { backupFile, digest, importTrips, lastDownloaded, MAX_BYTES, noteDownload, readAll } from './backup.ts'
import type { Group } from './groups.ts'
import { forDevice } from './move.ts'
import { addCopies, addTrip, loadTrips, removeTrip, type Trip, updateTrip } from './trips.ts'

const trip = (id: string, over: object = {}): Trip =>
  ({ id, title: id, tileId: 'TH-50', group: 'friends', start: '2025-01-01', end: '2025-01-02', people: [], stops: [], note: '', ...over })

/** room: characters it holds, as a browser counts them. */
function storage(entries: Record<string, string> = {}, { room = Infinity, blocked = false } = {}) {
  const map = new Map(Object.entries(entries))
  return {
    map,
    get length() {
      return map.size
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem(k: string) {
      if (blocked) throw new DOMException('blocked', 'SecurityError')
      return map.get(k) ?? null
    },
    setItem(k: string, v: string) {
      const used = [...map].reduce((sum, [key, value]) => sum + (key === k ? 0 : key.length + value.length), 0)
      if (used + k.length + v.length > room) throw new DOMException('full', 'QuotaExceededError')
      map.set(k, v)
    },
    removeItem: (k: string) => void map.delete(k),
  } as unknown as Storage & { map: Map<string, string> }
}
const device = (...trips: unknown[]) => storage({ trips: JSON.stringify(trips) })
const stored = (s: { map: Map<string, string> }) => JSON.parse(s.map.get('trips') ?? '[]') as Trip[]
const all = (s: { map: Map<string, string> }) => Object.fromEntries(s.map)
const file = (trips: unknown[], over: object = {}) => JSON.stringify({ app: 'trip-tracker', version: 1, exportedAt: '2026-12-24T00:00:00.000Z', trips, unreadable: [], ...over })
const DATE = new Date(2026, 0, 5, 0, 30) // still the day before in UTC, seen from Thailand

// ---------- the file
test('the file is named after the local day and holds the trips as stored, unknown fields too', async () => {
  const trips = [trip('a', { photo: { id: 7 } }), trip('b')]
  const made = backupFile(readAll(device(...trips))!, DATE)
  expect(made.name).toBe('trip-tracker-2026-01-05.json')
  expect(made.type).toBe('application/json')
  expect(JSON.parse(await made.text())).toEqual({ app: 'trip-tracker', version: 1, exportedAt: DATE.toISOString(), trips, unreadable: [] })
})

test('what cannot be read goes into the file as it is: every copy, and the current value', () => {
  const raw = JSON.stringify([trip('good'), { id: 'broken' }])
  const s = storage({ trips: raw, 'trips.damaged': '{one', 'trips.damaged.3': '{three', other: '{no' })
  expect(readAll(s)).toEqual({ trips: [trip('good')], unreadable: ['{one', '{three', raw] })
  loadTrips(s) // makes a copy of the current value
  expect(readAll(s)!.unreadable.sort()).toEqual(['{one', '{three', raw].sort())
})

test('an empty storage gives an empty file, a blocked one none', () => {
  expect(readAll(storage())).toEqual({ trips: [], unreadable: [] })
  expect(readAll(storage({}, { blocked: true }))).toBeNull()
})

test('the largest file a full storage can give is one the app reads back', async () => {
  // Browsers keep 5 Mi characters. Half a surrogate pair is the longest to write, 6 bytes, and a damaged list goes into the file twice: its good trips, and as it is.
  const room = 5 * 1024 * 1024, rest = JSON.stringify([trip('a', { note: '' }), 0]), note = '\ud800'.repeat(room - rest.length - 'trips'.length)
  const full = storage({}, { room })
  full.setItem('trips', rest.replace('"note":""', () => `"note":"${note}"`))
  const made = backupFile(readAll(full)!)
  expect(made.size).toBeGreaterThan(11.9 * room)
  expect(made.size).toBeLessThan(MAX_BYTES)
  const back = storage()
  expect(importTrips(back, await made.text())).toMatchObject({ added: 1, unread: 1 })
  expect(stored(back)[0].note === note).toBe(true)
})

// ---------- import
test('a round trip to an empty device brings everything back', async () => {
  const raw = JSON.stringify([trip('good', { photo: 1 }), trip('twin'), trip('twin2', { title: 'twin' }), { id: 'broken' }])
  const old = storage({ trips: raw, 'trips.damaged': '{one' }), fresh = storage()
  const result = importTrips(fresh, await backupFile(readAll(old)!).text())
  expect(result).toMatchObject({ added: 3, skipped: 0, unread: 2, damaged: false })
  expect(stored(fresh)).toEqual(JSON.parse(raw).slice(0, 3))
  expect(readAll(fresh)).toEqual(readAll(old))
})

test('the same file twice adds nothing the second time', () => {
  const text = file([trip('a'), trip('b'), { id: 'broken' }], { unreadable: ['{one'] }), s = device(trip('mine'))
  expect(importTrips(s, text)).toMatchObject({ added: 2, skipped: 0, unread: 2 })
  const before = all(s)
  expect(importTrips(s, text)).toMatchObject({ added: 0, skipped: 2, unread: 2 })
  expect(all(s)).toEqual(before)
})

test('the same trip is known by its content, whatever its id or the order of its fields', () => {
  const s = device(trip('a', { extra: { x: 1, y: [2, 3] } }))
  const { id: _, ...rest } = trip('a')
  expect(importTrips(s, file([{ extra: { y: [2, 3], x: 1 }, ...rest, id: 'z' }]))).toMatchObject({ added: 0, skipped: 1 })
  expect(importTrips(s, file([trip('z', { title: 'a', extra: { x: 1, y: [3, 2] } })]))).toMatchObject({ added: 1, skipped: 0 })
})

test('a trip stored with other content is not added but reported, and is added beside it only on request, once', () => {
  const s = device(trip('a'), trip('b')), other = trip('a', { title: 'other' }), text = file([other, trip('a~2', { title: 'third' }), trip('b')])
  expect(importTrips(s, text)).toMatchObject({ added: 1, skipped: 1, differing: [other] })
  expect(stored(s)).toEqual([trip('a'), trip('b'), trip('a~2', { title: 'third' })])
  const again = importTrips(s, text)
  expect(again).toMatchObject({ added: 0, skipped: 2, differing: [other] })

  const all = [trip('a'), trip('b'), trip('a~2', { title: 'third' }), trip('a~3', { title: 'other' })]
  for (let i = 0; i < 2; i++) expect(addCopies(s, [other])).toEqual({ trips: all, damaged: false })
  expect(stored(s)).toEqual(all)
  expect(importTrips(s, text)).toMatchObject({ added: 0, skipped: 3, differing: [] })
})

test('a file from before an edit and a delete brings back the deleted trip only', async () => {
  const s = device(trip('a'), trip('b'), trip('c')), text = await backupFile(readAll(s)!).text()
  updateTrip(s, trip('a', { title: 'new' }), trip('a'))
  removeTrip(s, trip('b'))
  expect(importTrips(s, text)).toMatchObject({ added: 1, skipped: 1, differing: [trip('a')] })
  expect(stored(s)).toEqual([trip('a', { title: 'new' }), trip('c'), trip('b')])
})

test('an id repeated in the file stands for trips of their own, also after one of them was edited', () => {
  const s = device(trip('x', { title: '1' })), text = file([trip('x', { title: '1' }), trip('x', { title: '2' })])
  expect(importTrips(s, text)).toMatchObject({ added: 1, skipped: 1, differing: [] })
  const second = trip('x~2', { title: '2' })
  expect(stored(s)).toEqual([trip('x', { title: '1' }), second])
  updateTrip(s, { ...second, title: 'new' }, second)
  expect(importTrips(s, text)).toMatchObject({ added: 0, skipped: 1, differing: [second] })
})

test('copies that cannot be stored change nothing', () => {
  const entries = { trips: JSON.stringify([trip('a')]) }, s = storage(entries, { room: 150 })
  expect(addCopies(s, [trip('a', { title: 'other' })])).toBe('full')
  expect(all(s)).toEqual(entries)
})

test('an invalid trip does not stop the good ones, and is kept as it came', () => {
  const bad = { ...trip('x'), group: 'work' }, s = device()
  expect(importTrips(s, file([trip('a'), bad, trip('b')]))).toMatchObject({ added: 2, unread: 1, damaged: false })
  expect(stored(s)).toEqual([trip('a'), trip('b')])
  expect(s.map.get('trips.damaged')).toBe(JSON.stringify([bad]))
})

test('unreadable entries are stored beside the copies already there, each once', () => {
  const s = storage({ trips: '[]', 'trips.damaged': '{mine' })
  importTrips(s, file([], { unreadable: ['{one', '{mine', { not: 'text' }] }))
  expect(all(s)).toEqual({ trips: '[]', 'trips.damaged': '{mine', 'trips.damaged.2': '{one', 'trips.damaged.3': '{"not":"text"}' })
})

test('damage on this device is copied before the import is saved over it', () => {
  const raw = JSON.stringify([trip('good'), { id: 'broken' }]), s = storage({ trips: raw })
  expect(importTrips(s, file([trip('a')]))).toMatchObject({ added: 1, damaged: true, trips: [trip('good'), trip('a')] })
  expect(s.map.get('trips.damaged')).toBe(raw)
})

test.each([
  ['the trips', 260], // the copies fit, the trips do not
  ['the copies', 170],
])('a full storage changes nothing: no room for %s', (_, room) => {
  const entries = { trips: JSON.stringify([trip('a')]), 'trips.damaged': '{mine' }
  const s = storage(entries, { room })
  expect(importTrips(s, file([trip('b'), trip('c')], { unreadable: ['{one', '{two'.padEnd(40)] }))).toBe('full')
  expect(all(s)).toEqual(entries)
})

test('a full storage keeps the only copy of its own damage', () => {
  const raw = JSON.stringify([trip('a'), { id: 'broken' }]), s = storage({ trips: raw }, { room: 2 * raw.length + 40 })
  expect(importTrips(s, file([trip('b'), trip('c'), trip('d')]))).toBe('full')
  expect(s.map.get('trips')).toBe(raw)
})

test.each([
  ['no JSON', '{oops', 'broken'],
  ['an empty file', '', 'broken'],
  ['null', 'null', 'foreign'],
  ['a bare list', JSON.stringify([trip('b')]), 'foreign'],
  ['another app', file([trip('b')], { app: 'other' }), 'foreign'],
  ['no version', file([trip('b')], { version: undefined }), 'foreign'],
  ['a higher version', file([trip('b')], { version: 2 }), 'newer'],
  ['a higher version of another shape', file([], { version: 2, trips: { b: trip('b') } }), 'newer'],
  ['no list of trips', file([], { trips: undefined }), 'broken'],
  ['unreadable entries that are no list', file([trip('b')], { unreadable: '{one' }), 'broken'],
  ['a trip nested too deep to compare', file([trip('b', { x: 0 })]).replace('"x":0', `"x":${'['.repeat(50_000)}${']'.repeat(50_000)}`), 'broken'],
])('refused without a change: %s', (_, text, why) => {
  const s = device(trip('a')), before = all(s)
  expect(importTrips(s, text)).toBe(why)
  expect(all(s)).toEqual(before)
})

test('a blocked storage says so', () => {
  expect(importTrips(storage({}, { blocked: true }), file([trip('a')]))).toBe('unreadable')
})

// ---------- what the last file holds
const backedUp = (s: Storage) => {
  const { trips } = loadTrips(s)
  return lastDownloaded(s, trips) === digest(trips)
}

test('trips count as backed up until one is added, edited or deleted, and a full storage does not matter', () => {
  const s = device(trip('a'), trip('b'))
  expect(lastDownloaded(s, stored(s))).toBeUndefined()
  for (const change of [
    () => addTrip(s, trip('c')),
    () => updateTrip(s, trip('a', { title: 'new' }), trip('a')), // not the last one
    () => removeTrip(s, trip('b')),
    () => removeTrip(s, trip('c')), // the last one
  ]) {
    noteDownload(s, stored(s))
    expect(backedUp(s)).toBe(true)
    change()
    expect(backedUp(s)).toBe(false)
  }
  expect(readAll(s)!.unreadable).toEqual([])
  expect(() => noteDownload(storage({}, { room: 0 }), [trip('a')])).not.toThrow()
})

test('the marker of earlier versions, the id of the last trip, counts until something changes', () => {
  const old = (...trips: Trip[]) => storage({ trips: JSON.stringify(trips), 'trips.downloaded': 'b' })
  expect(backedUp(old(trip('a'), trip('b')))).toBe(true)
  expect(backedUp(old(trip('a'), trip('b'), trip('c')))).toBe(false)
  for (const change of [(s: Storage) => updateTrip(s, trip('a', { title: 'new' }), trip('a')), (s: Storage) => removeTrip(s, trip('a'))]) {
    const s = old(trip('a'), trip('b'))
    lastDownloaded(s, stored(s)) // the app opens
    change(s) // b is still the last one
    expect(backedUp(s)).toBe(false)
  }
  const s = old(trip('a'), trip('b'), trip('c'))
  lastDownloaded(s, stored(s))
  removeTrip(s, trip('c'))
  updateTrip(s, trip('a', { title: 'new' }), trip('a'))
  expect(backedUp(s)).toBe(false) // b became the last one again, but the file has another a
})

test('the backup of an account has the groups of a device, the real name beside them, and nothing of the account', () => {
  const groups: Group[] = [
    { id: 'a', name: 'ส่วนตัว', color: 'solo', private: true, owner: 'me' },
    { id: 'b', name: 'บ้าน', color: 'family', private: false },
    { id: 'c', name: 'แก๊ง', color: 'sky', private: false },
  ]
  const own = forDevice(groups.map(g => trip(g.name, { group: g.id, createdBy: 'me', updatedAt: 'now', sourceId: 's' })), groups)
  expect(own).toEqual([trip('ส่วนตัว', { group: 'solo', groupName: 'ส่วนตัว' }), trip('บ้าน', { group: 'family', groupName: 'บ้าน' }), trip('แก๊ง', { group: 'friends', groupName: 'แก๊ง' })])
  const s = device()
  expect(importTrips(s, JSON.stringify({ app: 'trip-tracker', version: 1, trips: own, unreadable: [] }))).toMatchObject({ added: 3, unread: 0 })
  expect(stored(s)).toEqual(own)
})
