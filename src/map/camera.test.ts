import { describe, expect, test } from 'vitest'
import { TILES } from '../data/provinces.ts'
import { type Camera, clampCamera, fit, MAX_ZOOM, MIN_ZOOM, panBy, type Size, worldOrigin, zoomAt } from './camera.ts'
import { TILT } from './geometry.ts'
import { mapBounds, tileHeight } from './render.ts'

const PAD = { top: 16, right: 16, bottom: 16, left: 16 }
const VIEWS: Size[] = [{ width: 390, height: 844 }, { width: 1280, height: 800 }, { width: 844, height: 390 }]
const radius = (view: Size, pad = PAD) => fit(view, mapBounds(1), pad).zoom
const tilePoints = (r: number) => TILES.map(t => ({ x: t.pos.x * r, y: t.pos.y * r }))
const onScreen = (p: { x: number; y: number }, c: Camera, view: Size) => {
  const o = worldOrigin(c, view)
  return { x: o.x + p.x * c.zoom, y: o.y + p.y * c.zoom }
}

describe.each(VIEWS)('$width x $height', view => {
  const r = radius(view)
  const world = mapBounds(r)
  const home = fit(view, world, PAD)

  test('fit is zoom 1 and shows every tile, even five layers high', () => {
    expect(home.zoom).toBeCloseTo(1)
    const half = (Math.sqrt(3) / 2) * r * TILT
    for (const p of tilePoints(r)) {
      const s = onScreen(p, home, view)
      expect(s.x - r).toBeGreaterThanOrEqual(PAD.left - 0.01)
      expect(s.x + r).toBeLessThanOrEqual(view.width - PAD.right + 0.01)
      expect(s.y - half - tileHeight(5, r)).toBeGreaterThanOrEqual(PAD.top - 0.01)
      expect(s.y + half).toBeLessThanOrEqual(view.height - PAD.bottom + 0.01)
    }
  })

  test.each([[2, 40, 700], [0.5, 380, 20], [100, 10, 10], [0.001, 200, 300]])(
    'zoom by %d keeps the point under the finger', (factor, x, y) => {
      const at = { x, y }
      const o = worldOrigin(home, view)
      const point = { x: (x - o.x) / home.zoom, y: (y - o.y) / home.zoom }
      const after = onScreen(point, zoomAt(home, factor, at, view), view)
      expect(Math.hypot(after.x - x, after.y - y)).toBeLessThan(0.5)
    })

  test('zoom stays between the limits', () => {
    expect(zoomAt(home, 1000, { x: 0, y: 0 }, view).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(home, 0.0001, { x: 0, y: 0 }, view).zoom).toBe(MIN_ZOOM)
  })

  test.each([[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]])(
    'after a 10,000px drag towards %d,%d a fifth of the map or of the screen is still map', (dx, dy) => {
      for (const zoom of [MIN_ZOOM, 1, MAX_ZOOM]) {
        const c = panBy({ ...home, zoom }, dx * 10_000, dy * 10_000, world)
        const a = onScreen({ x: world.left, y: world.top }, c, view)
        const b = onScreen({ x: world.right, y: world.bottom }, c, view)
        const seen = Math.max(0, Math.min(b.x, view.width) - Math.max(a.x, 0))
          * Math.max(0, Math.min(b.y, view.height) - Math.max(a.y, 0))
        const most = Math.min((b.x - a.x) * (b.y - a.y), view.width * view.height)
        expect(seen / most).toBeGreaterThanOrEqual(0.2)
      }
    })

  test('a drag never leaves only open sea on screen', () => {
    const points = tilePoints(r)
    for (const zoom of [1, 3, MAX_ZOOM])
      for (let a = 0; a < 16; a++) {
        const from = { ...home, zoom }
        const far = panBy(from, Math.cos((a * Math.PI) / 8) * 10_000, Math.sin((a * Math.PI) / 8) * 10_000, world)
        const c = clampCamera(far, from, world, points, view)
        expect(points.some(p => {
          const s = onScreen(p, c, view)
          return s.x > 0 && s.x < view.width && s.y > 0 && s.y < view.height
        })).toBe(true)
      }
  })
})

test('the map follows the finger', () => {
  const world = { left: 0, top: 0, right: 100, bottom: 100 }
  expect(panBy({ x: 50, y: 50, zoom: 2 }, 10, -20, world)).toEqual({ x: 45, y: 60, zoom: 2 })
})

test('a camera already outside (moved there to clear a sheet) does not snap back on the next drag', () => {
  const world = { left: 0, top: 0, right: 100, bottom: 100 }
  const c = { x: 50, y: 130, zoom: 1 }
  expect(panBy(c, 0, 1, world).y).toBe(129)
  expect(panBy(c, 0, -10, world).y).toBe(130)
})

test('fit centres the map in the part of the screen that insets leave free', () => {
  const pad = { top: 0, right: 0, bottom: 0, left: 344 }
  const view = VIEWS[1]
  const world = mapBounds(radius(view, pad))
  const c = fit(view, world, pad)
  const middle = onScreen({ x: (world.left + world.right) / 2, y: (world.top + world.bottom) / 2 }, c, view)
  expect(middle.x).toBeCloseTo((344 + 1280) / 2)
  expect(middle.y).toBeCloseTo(400)
})

test('a view smaller than its insets still gives a usable camera', () => {
  const c = fit({ width: 20, height: 20 }, mapBounds(1), PAD)
  expect(c.zoom).toBeGreaterThan(0)
  expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true)
})
