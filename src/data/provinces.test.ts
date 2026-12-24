import { expect, test } from 'vitest'
import { TILT, tileCenter } from '../map/geometry.ts'
import { PROVINCE_COUNT, TILES, type Tile } from './provinces.ts'

const tile = (name: string) => TILES.find(t => t.name === name)!

// inverse of the island formula in scripts/assign-tiles.ts (grid origin and radius from design/source/c_b.py)
const RR = 0.47, LO0 = 96.6, LA0 = 5.1357
const drift = (t: Tile) =>
  Math.hypot(LO0 + t.pos.x * RR - t.lon, LA0 + RR * (21 * Math.sqrt(3) - t.pos.y / TILT) - t.lat)

test('77 provinces plus 2 islands, one per cell', () => {
  expect(PROVINCE_COUNT).toBe(77)
  expect(TILES).toHaveLength(79)
  expect(new Set(TILES.map(t => t.id)).size).toBe(79)
  expect(new Set(TILES.map(t => t.provinceId)).size).toBe(77)
  expect(new Set(TILES.map(t => `${t.pos.x},${t.pos.y}`)).size).toBe(79)
  expect(TILES.filter(t => !t.cell).map(t => t.name).sort()).toEqual(['ภูเก็ต', 'เกาะช้าง', 'เกาะสมุย'].sort())
})

test('tiles on the grid sit at their cell centre', () =>
  TILES.forEach(t => { if (t.cell) expect(t.pos).toEqual(tileCenter(t.cell, 1)) }))

test('islands count as their province', () => {
  expect(TILES.find(t => t.id === 'TH-23-chang')!.provinceId).toBe('TH-23')
  expect(TILES.find(t => t.id === 'TH-84-samui')!.provinceId).toBe('TH-84')
})

test.each([['เชียงใหม่', 'น่าน', 'west'], ['เชียงราย', 'เชียงใหม่', 'north'], ['อุบลราชธานี', 'กรุงเทพมหานคร', 'east'],
  ['ภูเก็ต', 'กระบี่', 'west'], ['ชุมพร', 'ประจวบคีรีขันธ์', 'south'], ['นราธิวาส', 'สงขลา', 'south'],
  ['กาญจนบุรี', 'พระนครศรีอยุธยา', 'west']])('%s vs %s: %s', (a, b, dir) => {
  const A = tile(a), B = tile(b)
  if (dir === 'west') expect(A.pos.x).toBeLessThan(B.pos.x)
  if (dir === 'east') expect(A.pos.x).toBeGreaterThan(B.pos.x)
  if (dir === 'north') expect(A.pos.y).toBeLessThan(B.pos.y)
  if (dir === 'south') expect(A.pos.y).toBeGreaterThan(B.pos.y)
})

test('no province on the grid drifts more than 1.8 degrees', () =>
  TILES.filter(t => t.cell).forEach(t => expect(drift(t)).toBeLessThan(1.8)))
