import { expect, test } from 'vitest'
import { createStage, DROP_MS, dropPose, FILTER_MS, settle } from './motion.ts'
import { type TileState, tileHeight } from './render.ts'

const range = Array.from({ length: 81 }, (_, i) => i * 10)

test('the tile gives way at 200 ms, shoots past its end at 400 ms and rests exactly at 800 ms', () => {
  const end = dropPose(DROP_MS, 0)
  expect(dropPose(200, 0).lift).toBeLessThan(0)
  expect(dropPose(400, 0).lift).toBeGreaterThan(end.lift)
  expect(end).toEqual({ lift: 0, squash: 1, landmark: 1, pin: 1, meepleY: null })
  expect(dropPose(DROP_MS + 500, 0)).toEqual(end)
})

test('the piece falls, lands before the tile gives way, and never sinks into it', () => {
  expect(dropPose(0, 0).meepleY).toBeGreaterThan(0.5)
  expect(dropPose(200, 0).meepleY).toBe(0)
  for (const ms of range) expect(dropPose(ms, 0).meepleY ?? 0).toBeGreaterThanOrEqual(0)
  for (const ms of range) expect(0.3 + dropPose(ms, 0).lift).toBeGreaterThan(0) // the lowest tile stays above the ground
})

test('the tiles around it move a little and come to rest', () => {
  const lifts = range.map(ms => Math.abs(dropPose(ms, 1).lift))
  expect(Math.max(...lifts)).toBeLessThanOrEqual(0.15)
  expect(Math.max(...lifts)).toBeGreaterThan(0.05)
  expect(dropPose(DROP_MS, 1).lift).toBe(0)
  expect(dropPose(400, 1).meepleY).toBeNull()
})

test('reduced motion is at its end at once, time never runs backwards or past the end', () => {
  expect(settle(true, 0, 800)).toBe(800)
  expect(settle(false, 300, 800)).toBe(300)
  expect(settle(false, 900, 800)).toBe(800)
  expect(settle(false, -5, 800)).toBe(0)
})

// ---------- what moves on the map
const state = (...layers: TileState['layers']): TileState => ({ layers, count: layers.length, landmark: 'nan' })
const height = (n: number) => tileHeight(n, 1)

test('tiles of a hidden group sink to a white tile, the others stay; then nothing is left to do', () => {
  const stage = createStage()
  const all = { a: state('friends'), 'TH-55': state('friends'), 'TH-50': state('friends', 'family'), 'TH-40': state('family') }
  stage.change(all, { 'TH-50': state('family'), 'TH-40': state('family') })
  expect(stage.step(1000, false)).toBe(true)
  expect(stage.acts.tiles.get('TH-55')).toMatchObject({ height: height(1), white: 0 })
  expect(stage.acts.tiles.has('TH-40')).toBe(false)
  stage.step(1000 + FILTER_MS / 2, false)
  const gone = stage.acts.tiles.get('TH-55')!, less = stage.acts.tiles.get('TH-50')!
  expect(gone.height).toBeGreaterThan(height(0))
  expect(gone.height).toBeLessThan(height(1))
  expect(gone.white).toBeGreaterThan(0)
  expect(less.height).toBeLessThan(height(2))
  expect(less.parts![0]).toBeLessThan(1)
  expect(less.parts![1]).toBe(1)
  expect(stage.step(1000 + FILTER_MS, false)).toBe(false)
  expect(stage.acts.tiles.size).toBe(0)
})

test('of two layers in one colour only the one that goes shrinks', () => {
  const shrinking = (less: TileState) => {
    const stage = createStage()
    stage.change({ 'TH-55': state('friends', 'family', 'friends') }, { 'TH-55': less })
    stage.step(1000, false)
    stage.step(1000 + FILTER_MS / 2, false)
    return stage.acts.tiles.get('TH-55')!.parts!.map(p => p < 1)
  }
  expect(shrinking(state('family', 'friends'))).toEqual([true, false, false])
  expect(shrinking(state('friends', 'family'))).toEqual([false, false, true])
})

test('a group switched back halfway rises from where its tiles are', () => {
  const stage = createStage(), on = { 'TH-55': state('friends', 'friends', 'friends') }
  stage.change(on, {})
  stage.step(1000, false)
  stage.step(1100, false)
  const { height: halfway } = stage.acts.tiles.get('TH-55')!
  stage.change({}, on)
  stage.step(1116, false)
  expect(stage.acts.tiles.get('TH-55')!.height).toBeCloseTo(halfway)
  stage.step(1200, false)
  expect(stage.acts.tiles.get('TH-55')!.height).toBeGreaterThan(halfway)
})

test('a drop waits for the camera with the old stack, then ends in the new one', () => {
  const stage = createStage(), before = { 'TH-55': state('solo') }, after = { 'TH-55': state('solo', 'friends') }
  stage.change(before, after, { id: 'TH-55', color: 'friends', from: before['TH-55'] })
  expect(stage.step(1000, false, true)).toBe(true)
  expect(stage.acts.tiles.get('TH-55')).toMatchObject({ state: before['TH-55'], height: height(1) })
  expect(stage.acts.drop).toBeUndefined()
  stage.step(1400, false)
  expect(stage.acts.drop).toMatchObject({ id: 'TH-55', ms: 0 })
  stage.step(1800, false)
  expect(stage.acts.tiles.get('TH-55')!.state).toBe(after['TH-55'])
  expect(stage.acts.tiles.get('TH-55')!.height).toBeGreaterThan(height(2))
  expect([...stage.acts.tiles.keys()].sort()).toEqual(['TH-42', 'TH-54', 'TH-55', 'TH-56']) // Loei, Phrae and Phayao around it move too
  expect(stage.step(1400 + DROP_MS, false)).toBe(false)
  expect(stage.acts.tiles.size).toBe(0)
})

test('a second drop, a filter change or opening a tile takes over at once', () => {
  const stage = createStage(), one = { 'TH-55': state('friends') }, two = { ...one, 'TH-90': state('friends') }
  stage.change({}, one, { id: 'TH-55', color: 'friends' })
  stage.step(1000, false)
  stage.step(1300, false)
  stage.change(one, two, { id: 'TH-90', color: 'friends' })
  stage.step(1316, false)
  expect(stage.acts.drop!.id).toBe('TH-90')
  expect(stage.acts.tiles.has('TH-55')).toBe(false)
  stage.change(two, {})
  stage.step(1400, false)
  expect(stage.acts.drop).toBeUndefined()
  stage.end()
  expect(stage.step(1416, false)).toBe(false)
})

test('equal tiles in a new list cut nothing short', () => {
  const stage = createStage(), one = () => ({ 'TH-55': state('friends') }), both = () => ({ ...one(), 'TH-90': state('solo') })
  stage.change({}, one(), { id: 'TH-55', color: 'friends' })
  stage.step(1000, false)
  stage.change(one(), one())
  stage.step(1300, false)
  expect(stage.acts.drop).toMatchObject({ id: 'TH-55', ms: 300 })
  stage.end()
  stage.change(one(), both())
  stage.step(2000, false)
  stage.change(both(), both())
  stage.step(2100, false)
  expect(stage.acts.tiles.has('TH-90')).toBe(true)
})

test('reduced motion leaves nothing moving in the first frame', () => {
  const stage = createStage()
  stage.change({ 'TH-40': state('family') }, { 'TH-55': state('friends') }, { id: 'TH-55', color: 'friends' })
  expect(stage.step(1000, true)).toBe(false)
  expect(stage.acts).toEqual({ tiles: new Map() })
})
