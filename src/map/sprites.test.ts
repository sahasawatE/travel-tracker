import { expect, test } from 'vitest'
import { MAX_ZOOM } from './camera.ts'
import { TOY } from './render.ts'
import { toyScale } from './sprites.ts'

const radius = (r: number, dpr: number) => toyScale(r, dpr) / TOY.scale // the tile radius in device px that toys are made for
const megabytes = (r: number, dpr: number) => (23 * 4 * TOY.width * TOY.height * toyScale(r, dpr) ** 2) / 1e6

test('from a tablet up toys are sharp at the largest zoom, and nearly so where the memory cap holds them back', () => {
  expect(radius(31, 1)).toBeCloseTo(MAX_ZOOM * 31)
  expect(radius(42, 1)).toBeCloseTo(MAX_ZOOM * 42)
  expect(radius(57, 1)).toBeGreaterThan(0.75 * MAX_ZOOM * 57)
})

test('a phone keeps the size it had, and no screen goes over the memory cap', () => {
  for (const r of [15, 20.8, 25]) expect(radius(r, 2)).toBeCloseTo(180)
  expect(megabytes(20.8, 2)).toBeLessThan(14.2)
  for (const r of [42, 57, 200]) expect(megabytes(r, 2)).toBeLessThan(32.1)
})
