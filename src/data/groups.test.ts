import { expect, test } from 'vitest'
import type { ColorId } from '../map/render.ts'
import { type Group, LOCAL_GROUPS } from './groups.ts'
import { SAMPLE } from './sample.ts'
import { buildScene, isTrip, type Trip } from './trips.ts'

const COLOR_IDS: ColorId[] = ['friends', 'family', 'solo', 'orange', 'purple', 'sky']
const group = (id: string, color: ColorId): Group => ({ id, name: id, color, private: false })
const trip = (id: string, group: string, over: Partial<Trip> = {}): Trip =>
  ({ id, title: id, tileId: 'TH-50', group, start: '2025-01-01', end: '2025-01-02', people: [], stops: [], note: '', ...over })
const ids = (groups: Group[]) => new Set(groups.map(g => g.id))

test('the groups of this device keep their ids, names and colours; only the last is private', () => {
  expect(LOCAL_GROUPS).toEqual([
    { id: 'friends', name: 'แก๊งเพื่อน', color: 'friends', private: false },
    { id: 'family', name: 'ครอบครัว', color: 'family', private: false },
    { id: 'solo', name: 'ส่วนตัว', color: 'solo', private: true },
  ])
})

test('two groups that share a colour are filtered apart', () => {
  const groups = [group('a', 'sky'), group('b', 'sky')]
  const trips = [trip('1', 'a'), trip('2', 'b'), trip('3', 'b', { tileId: 'TH-55' })]
  expect(buildScene(trips, ids(groups), groups)['TH-50']).toMatchObject({ layers: ['sky', 'sky'], count: 2 })
  const onlyA = buildScene(trips, new Set(['a']), groups)
  expect(onlyA['TH-50']).toMatchObject({ layers: ['sky'], count: 1 })
  expect(onlyA).not.toHaveProperty('TH-55')
})

test('a trip whose group is unknown is not drawn, not even when its id is among the visible ones', () => {
  const groups = [group('a', 'orange')], trips = [trip('1', 'a'), trip('2', 'gone'), trip('3', 'gone', { tileId: 'TH-55' })]
  const scene = buildScene(trips, new Set(['a', 'gone']), groups)
  expect(Object.keys(scene)).toEqual(['TH-50'])
  expect(scene['TH-50']).toMatchObject({ layers: ['orange'], count: 1 })
})

test.each([1, 3, 10])('with %i groups each layer has the colour of its group', count => {
  const groups = Array.from({ length: count }, (_, i) => group(`g${i}`, COLOR_IDS[i % 6]))
  const tiles = ['TH-50', 'TH-55', 'TH-10', 'TH-30', 'TH-40', 'TH-42', 'TH-57', 'TH-34', 'TH-81', 'TH-14']
  const scene = buildScene(groups.map((g, i) => trip(g.id, g.id, { tileId: tiles[i] })), ids(groups), groups)
  expect(groups.map((_, i) => scene[tiles[i]].layers)).toEqual(groups.map(g => [g.color]))
})

test('what is stored on this device may only name the groups of this device', () => {
  expect(SAMPLE.every(isTrip)).toBe(true)
  for (const id of ['orange', 'purple', 'sky', 'none', '', '4b1f']) expect(isTrip(trip('1', id)), id).toBe(false)
})
