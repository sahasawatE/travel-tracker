import { expect, test, vi } from 'vitest'
import { LOCAL_GROUPS } from './groups.ts'
import { SAMPLE } from './sample.ts'
import { addTrip, buildScene, formatDates, loadTrips, newestFirst, newId, placeName, removeTrip, saveTrips, type Trip, updateTrip, visitedCount } from './trips.ts'

const ALL = new Set<string>(['friends', 'family', 'solo'])

const trip = (id: string, over: Partial<Trip> = {}): Trip =>
  ({ id, title: id, tileId: 'TH-50', group: 'friends', start: '2025-01-01', end: '2025-01-02', people: [], stops: [], note: '', ...over })

function storage(entries: Record<string, string> = {}, fail: { get?: boolean; set?: boolean; copy?: boolean } = {}) {
  const map = new Map(Object.entries(entries))
  return {
    map,
    getItem(k: string) {
      if (fail.get) throw new DOMException('blocked', 'SecurityError')
      return map.get(k) ?? null
    },
    setItem(k: string, v: string) {
      if (fail.set || (fail.copy && k !== 'trips')) throw new DOMException('full', 'QuotaExceededError')
      map.set(k, v)
    },
  } as unknown as Storage & { map: Map<string, string> }
}

test('dates read as Thai with the Buddhist year', () => {
  expect(formatDates('2025-12-12', '2025-12-15')).toBe('12-15 ธ.ค. 2568')
  expect(formatDates('2025-12-12', '2025-12-12')).toBe('12 ธ.ค. 2568')
  expect(formatDates('2025-04-29', '2025-05-02')).toBe('29 เม.ย. - 2 พ.ค. 2568')
  expect(formatDates('2025-12-30', '2026-01-02')).toBe('30 ธ.ค. 2568 - 2 ม.ค. 2569')
  expect(formatDates('2024-12-05', '2025-12-07')).toBe('5 ธ.ค. 2567 - 7 ธ.ค. 2568')
})

test('a tile keeps the newest five layers, oldest at the bottom, and counts every trip', () => {
  const groups = ['solo', 'solo', 'family', 'friends', 'family', 'solo', 'friends']
  const trips = groups.map((group, i) => trip(`t${i}`, { group, start: `202${i}-01-01`, end: `202${i}-01-02` }))
  const scene = buildScene([...trips].reverse(), ALL, LOCAL_GROUPS)
  expect(scene['TH-50']).toMatchObject({ layers: groups.slice(2), count: 7, landmark: 'chiangmai' })
})

test('trips of one start date stack by end date, then the one added later on top', () => {
  const trips = [
    trip('b', { group: 'solo' }),
    trip('c', { group: 'family', end: '2025-01-01' }),
    trip('a', { group: 'friends' }),
  ]
  expect(buildScene(trips, ALL, LOCAL_GROUPS)['TH-50'].layers).toEqual(['family', 'solo', 'friends'])
  expect(newestFirst(trips, ALL).map(t => t.id)).toEqual(['a', 'b', 'c'])
})

test('a hidden group leaves no layer, and a tile with nothing visible has no state', () => {
  const trips = [
    trip('old', { group: 'family', start: '2024-01-01', end: '2024-01-02' }),
    trip('new'),
    trip('only', { tileId: 'TH-83' }),
  ]
  const scene = buildScene(trips, new Set<string>(['family', 'solo']), LOCAL_GROUPS)
  expect(scene).toEqual({ 'TH-50': { layers: ['family'], count: 1, landmark: 'chiangmai', label: 'เชียงใหม่' } })
})

test('only the eight most recently visited tiles are labelled, with short names', () => {
  const ids = ['TH-10', 'TH-14', 'TH-30', 'TH-40', 'TH-55', 'TH-42', 'TH-57', 'TH-34', 'TH-50']
  const trips = ids.map((tileId, i) => trip(`t${i}`, { tileId, start: `2025-0${9 - i}-01`, end: `2025-0${9 - i}-02` }))
  const scene = buildScene(trips, ALL, LOCAL_GROUPS)
  expect(ids.map(id => scene[id].label))
    .toEqual(['กรุงเทพฯ', 'อยุธยา', 'นครราชสีมา', 'ขอนแก่น', 'น่าน', 'เลย', 'เชียงราย', 'อุบลราชธานี', undefined])
})

test('Ko Chang and Trat are one province', () => {
  const trips = [trip('a', { tileId: 'TH-23' }), trip('b', { tileId: 'TH-23-chang', group: 'solo' })]
  expect(visitedCount(trips, ALL)).toBe(1)
  expect(visitedCount(trips, new Set<string>())).toBe(0)
})

test('saved trips load again, and a missing key is not damage', () => {
  const s = storage()
  expect(loadTrips(s)).toEqual({ trips: [], damaged: false })
  expect(saveTrips(s, [trip('a')])).toBe(true)
  expect(loadTrips(s)).toEqual({ trips: [trip('a')], damaged: false })
  expect(s.map.has('trips.damaged')).toBe(false)
})

test('unreadable data gives no trips and is copied aside', () => {
  for (const raw of ['{oops', '{"a":1}', 'null']) {
    const s = storage({ trips: raw })
    expect(loadTrips(s)).toEqual({ trips: [], damaged: true })
    expect(s.map.get('trips.damaged')).toBe(raw)
  }
})

test('a bad entry is dropped, the good ones stay, and the original is copied aside', () => {
  const bad: unknown[] = [
    null,
    'trip',
    { ...trip('x'), title: 1 },
    { ...trip('x'), note: undefined },
    { ...trip('x'), people: 'มิน' },
    { ...trip('x'), stops: [1] },
    { ...trip('x'), tileId: 'TH-99' },
    { ...trip('x'), group: 'work' },
    { ...trip('x'), start: '2025-02-30', end: '2025-03-01' },
    { ...trip('x'), end: '2025-13-01' },
    { ...trip('x'), start: '1 Jan 2025' },
    { ...trip('x'), end: '2024-12-31' },
  ]
  for (const entry of bad) {
    const raw = JSON.stringify([trip('good'), entry])
    const s = storage({ trips: raw })
    expect(loadTrips(s), JSON.stringify(entry)).toEqual({ trips: [trip('good')], damaged: true })
    expect(s.map.get('trips.damaged')).toBe(raw)
  }
})

test('every trip gets an id of its own that fits in an address, the same on every load', () => {
  const ids = ['x', 'x', 'x~2', 'x', '.', '..', '', '\ud800', 'ok/ไทย']
  const raw = JSON.stringify(ids.map((id, i) => trip(id, { title: `${i}` })))
  const s = storage({ trips: raw }), { trips, damaged } = loadTrips(s)
  expect(damaged).toBe(false)
  expect(s.map.size).toBe(1)
  expect(trips.map(t => t.title)).toEqual(ids.map((_, i) => `${i}`))
  expect(trips.map(t => t.id)).toEqual(['x', 'x~3', 'x~2', 'x~4', 'trip~2', 'trip~3', 'trip~4', 'trip~5', 'ok/ไทย'])
  expect(loadTrips(s).trips).toEqual(trips)
  saveTrips(s, trips)
  expect(loadTrips(s).trips).toEqual(trips)
})

test('an earlier damaged copy is never overwritten', () => {
  const s = storage({ trips: '{new', 'trips.damaged': '{first' })
  expect(loadTrips(s).damaged).toBe(true)
  expect(s.map.get('trips.damaged')).toBe('{first')
})

const kept = (s: { map: Map<string, string> }, raw: string) => [...s.map.values()].includes(raw)

test('damage is copied to a new slot when the first one holds something else', () => {
  const s = storage({ trips: '{new', 'trips.damaged': '{first' })
  const { trips } = loadTrips(s)
  expect(saveTrips(s, trips)).toBe(true)
  expect(kept(s, '{new')).toBe(true)
  expect(s.map.get('trips.damaged.2')).toBe('{new')
  s.map.set('trips', '{third')
  expect(saveTrips(s, [])).toBe(true)
  expect([...s.map.entries()].sort()).toEqual(
    [['trips', '[]'], ['trips.damaged', '{first'], ['trips.damaged.2', '{new'], ['trips.damaged.3', '{third']])
})

test('nothing is written when the copy does not fit', () => {
  const raw = JSON.stringify([trip('good'), { ...trip('x'), group: 'work' }])
  const s = storage({ trips: raw }, { copy: true })
  const { trips } = loadTrips(s)
  expect(trips).toEqual([trip('good')])
  expect(saveTrips(s, trips)).toBe(false)
  expect(s.map.get('trips')).toBe(raw)
})

test('nothing is written when the stored value cannot be read', () => {
  const fail = { get: true }
  const raw = JSON.stringify([trip('good')])
  const s = storage({ trips: raw }, fail)
  expect(saveTrips(s, loadTrips(s).trips)).toBe(false)
  expect(s.map.get('trips')).toBe(raw)
})

test('damage that appears after load is copied before the save', () => {
  const s = storage({ trips: JSON.stringify([trip('good')]) })
  const { trips } = loadTrips(s)
  s.map.set('trips', '{later')
  expect(saveTrips(s, trips)).toBe(true)
  expect(kept(s, '{later')).toBe(true)
})

test('the same damage is copied only once', () => {
  const s = storage({ trips: '{oops' })
  for (let i = 0; i < 2; i++) loadTrips(s)
  expect(saveTrips(s, [])).toBe(true)
  s.map.set('trips', '{oops')
  loadTrips(s)
  expect(saveTrips(s, [])).toBe(true)
  expect([...s.map.keys()].sort()).toEqual(['trips', 'trips.damaged'])
})

test('blocked or full storage does not crash', () => {
  expect(loadTrips(storage({}, { get: true }))).toEqual({ trips: [], damaged: false, blocked: true })
  expect(loadTrips(storage({ trips: '{oops' }, { set: true }))).toEqual({ trips: [], damaged: true })
  expect(saveTrips(storage({}, { set: true }), [trip('a')])).toBe(false)
})

test('the sample is the 18 trips of the design, and it passes the loader', () => {
  const s = storage({ trips: JSON.stringify(SAMPLE) })
  expect(loadTrips(s)).toEqual({ trips: SAMPLE, damaged: false })
  expect(new Set(SAMPLE.map(t => t.id)).size).toBe(18)
  expect(SAMPLE).toHaveLength(18)
  expect(['friends', 'family', 'solo'].map(g => SAMPLE.filter(t => t.group === g).length)).toEqual([8, 6, 4])
  expect(visitedCount(SAMPLE, ALL)).toBe(14)
  expect(SAMPLE.every(t => t.end < '2026-12-24')).toBe(true)
  const scene = buildScene(SAMPLE, ALL, LOCAL_GROUPS)
  expect(scene['TH-50'].count).toBe(3)
  expect(Object.values(scene).flatMap(t => t.label ?? []).sort()).toEqual(
    ['กรุงเทพฯ', 'กระบี่', 'เกาะช้าง', 'เชียงใหม่', 'น่าน', 'นครราชสีมา', 'ภูเก็ต', 'อยุธยา'].sort())
})

test('newestFirst keeps the visible groups, newest start first, and leaves its input alone', () => {
  const trips = [trip('b', { start: '2024-05-01' }), trip('a', { start: '2025-01-01' }), trip('c', { start: '2025-01-01', group: 'solo' }), trip('d', { group: 'family' })]
  expect(newestFirst(trips, new Set<string>(['friends', 'solo'])).map(t => t.id)).toEqual(['c', 'a', 'b'])
  expect(trips.map(t => t.id)).toEqual(['b', 'a', 'c', 'd'])
})

test('places are named as on the map', () => {
  expect(placeName('TH-10')).toBe('กรุงเทพฯ')
  expect(placeName('TH-50')).toBe('เชียงใหม่')
  expect(placeName('TH-23-chang')).toBe('เกาะช้าง')
})

// ---------- adding a trip
const stored = (s: { map: Map<string, string> }) => (JSON.parse(s.map.get('trips')!) as Trip[]).map(t => t.id)

test('a trip is added to what is stored now, also what another tab put there', () => {
  const s = storage({ trips: JSON.stringify([trip('a')]) })
  loadTrips(s)
  s.setItem('trips', JSON.stringify([trip('a'), trip('other tab')]))
  expect(addTrip(s, trip('new'))).toMatchObject({ trips: [{ id: 'a' }, { id: 'other tab' }, { id: 'new' }], damaged: false })
  expect(stored(s)).toEqual(['a', 'other tab', 'new'])
  const first = storage()
  addTrip(first, trip('first'))
  expect(stored(first)).toEqual(['first'])
})

test('trips that could not be read when the app opened are still there after adding one', () => {
  const fail = { get: true }, s = storage({ trips: JSON.stringify([trip('a'), trip('b')]) }, fail)
  expect(loadTrips(s).trips).toEqual([])
  expect(addTrip(s, trip('new'))).toBe('unreadable')
  expect(stored(s)).toEqual(['a', 'b'])
  fail.get = false
  addTrip(s, trip('new'))
  expect(stored(s)).toEqual(['a', 'b', 'new'])
})

test('adding to damaged data keeps a copy of the original, or writes nothing', () => {
  const raw = JSON.stringify([trip('a'), { id: 'broken' }]), s = storage({ trips: raw })
  expect(addTrip(s, trip('new'))).toMatchObject({ damaged: true })
  expect(stored(s)).toEqual(['a', 'new'])
  expect(s.map.get('trips.damaged')).toBe(raw)
  const noRoom = storage({ trips: raw }, { copy: true })
  expect(addTrip(noRoom, trip('new'))).toBe('full')
  expect([...noRoom.map]).toEqual([['trips', raw]])
})

test('a full storage reports it and keeps what is there', () => {
  const raw = JSON.stringify([trip('a')]), s = storage({ trips: raw }, { set: true })
  expect(addTrip(s, trip('new'))).toBe('full')
  expect(s.map.get('trips')).toBe(raw)
})

// ---------- editing and deleting
const list = (...trips: unknown[]) => JSON.stringify(trips)

test('an edit replaces the trip in its place, keeps fields the app does not know, and what another tab added', () => {
  const s = storage({ trips: list({ ...trip('a'), photo: { id: 7 } }, trip('b')) }), [seen] = loadTrips(s).trips
  s.setItem('trips', list({ ...trip('a'), photo: { id: 7 } }, trip('b'), trip('other tab')))
  const next = [{ ...trip('a', { title: 'new', tileId: 'TH-55' }), photo: { id: 7 } }, trip('b'), trip('other tab')]
  expect(updateTrip(s, trip('a', { title: 'new', tileId: 'TH-55' }), seen)).toEqual({ trips: next, damaged: false })
  expect(JSON.parse(s.map.get('trips')!)).toEqual(next)
})

test('a delete takes only that trip, also from a list that grew in another tab', () => {
  const s = storage({ trips: list(trip('a'), trip('b'), trip('other tab')) })
  expect(removeTrip(s, trip('b'))).toEqual({ trips: [trip('a'), trip('other tab')], damaged: false })
  expect(stored(s)).toEqual(['a', 'other tab'])
})

test('of two trips stored under one id, only the one seen is edited or deleted', () => {
  const raw = list(trip('x', { title: '1' }), trip('x', { title: '2' })), s = storage({ trips: raw })
  updateTrip(s, trip('x~2', { title: 'new' }), loadTrips(s).trips[1])
  expect(loadTrips(s).trips.map(t => t.title)).toEqual(['1', 'new'])
  const other = storage({ trips: raw })
  removeTrip(other, loadTrips(other).trips[0])
  expect(loadTrips(other).trips.map(t => t.title)).toEqual(['2'])
})

test('a trip changed since it was seen is neither edited nor deleted', () => {
  for (const now of [trip('a', { note: 'other tab' }), { ...trip('a'), photo: 1 }]) {
    const raw = list(now, trip('b')), s = storage({ trips: raw })
    expect(updateTrip(s, trip('a', { title: 'new' }), trip('a'))).toBe('changed')
    expect(removeTrip(s, trip('a'))).toBe('changed')
    expect([...s.map]).toEqual([['trips', raw]])
  }
})

test('the order of its fields does not make a trip a changed one', () => {
  const { id, ...rest } = trip('a'), s = storage({ trips: list({ ...rest, id }) })
  expect(updateTrip(s, trip('a', { title: 'new' }), trip('a'))).toMatchObject({ trips: [{ title: 'new' }] })
})

test('a trip that is gone is not brought back by an edit, and deleting it again is fine', () => {
  for (const entries of [{ trips: list(trip('b')) }, {}] as Record<string, string>[]) {
    const s = storage(entries, { set: true })
    expect(updateTrip(s, trip('a', { title: 'new' }), trip('a'))).toBe('gone')
    expect(removeTrip(s, trip('a'))).toMatchObject({ damaged: false })
    expect(Object.fromEntries(s.map)).toEqual(entries)
  }
})

test.each([
  ['an edit', (s: Storage) => updateTrip(s, trip('a', { title: 'new' }), trip('a'))],
  ['a delete', (s: Storage) => removeTrip(s, trip('a'))],
])('%s that cannot be stored changes nothing, and damage is copied first', (_, job) => {
  const raw = list(trip('a'), trip('b')), broken = list(trip('a'), { id: 'broken' })
  for (const [value, fail, why] of [[raw, { set: true }, 'full'], [raw, { get: true }, 'unreadable'], [broken, { copy: true }, 'full']] as const) {
    const s = storage({ trips: value }, fail)
    expect(job(s)).toBe(why)
    expect([...s.map]).toEqual([['trips', value]])
  }
  const s = storage({ trips: broken })
  expect(job(s)).toMatchObject({ damaged: true })
  expect(s.map.get('trips.damaged')).toBe(broken)
  expect(s.map.get('trips')).not.toBe(broken)
})

test('a new id needs no secure page, fits an address and does not repeat', () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) }) // all that http over Wi-Fi offers
  const ids = Array.from({ length: 1000 }, newId)
  vi.unstubAllGlobals()
  expect(new Set(ids).size).toBe(1000)
  for (const id of ids) expect(encodeURIComponent(id)).toBe(id)
  expect(ids[0].length).toBeGreaterThan(12)
})

test('only the eight newest places have labels, and the one just added', () => {
  const trips = ['TH-10', 'TH-11', 'TH-12', 'TH-13', 'TH-14', 'TH-15', 'TH-16', 'TH-17', 'TH-55'].map((tileId, i) => trip(tileId, { tileId, start: `20${20 - i}-01-01`, end: `20${20 - i}-01-01` }))
  expect(buildScene(trips, ALL, LOCAL_GROUPS)['TH-55'].label).toBeUndefined()
  expect(buildScene(trips, ALL, LOCAL_GROUPS, 'TH-55')['TH-55'].label).toBe('น่าน')
})
