import type { Point } from './geometry.ts'

// World unit = 1 CSS px at zoom 1. fit(view, bounds at r = 1, pad).zoom is therefore the tile radius r at zoom 1.
export type Size = { width: number; height: number }
export type Rect = { left: number; top: number; right: number; bottom: number }
export type Insets = { top: number; right: number; bottom: number; left: number }
export type Camera = { x: number; y: number; zoom: number } // world point at the centre of the screen

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 }
export const MIN_ZOOM = 0.8, MAX_ZOOM = 6 // relative to fit

// The previous value widens the limits: a camera already outside may stay or come back, but never jumps.
const limit = (next: number, prev: number, lo: number, hi: number) =>
  Math.min(Math.max(next, Math.min(lo, prev)), Math.max(hi, prev))

/** Camera that puts a world point in the middle of the area the insets leave free. */
export const centerOn = (p: Point, zoom: number, pad: Insets): Camera =>
  ({ x: p.x - (pad.left - pad.right) / 2 / zoom, y: p.y - (pad.top - pad.bottom) / 2 / zoom, zoom })

/** Inverse of centerOn: the world point in the middle of the free area. */
export const freeCenter = (c: Camera, pad: Insets): Point =>
  ({ x: c.x + (pad.left - pad.right) / 2 / c.zoom, y: c.y + (pad.top - pad.bottom) / 2 / c.zoom })

/** Screen position of world point 0,0. */
export const worldOrigin = (c: Camera, view: Size): Point =>
  ({ x: view.width / 2 - c.x * c.zoom, y: view.height / 2 - c.y * c.zoom })

export function fit(view: Size, world: Rect, pad: Insets): Camera {
  const width = Math.max(1, view.width - pad.left - pad.right)
  const height = Math.max(1, view.height - pad.top - pad.bottom)
  const zoom = Math.min(width / (world.right - world.left), height / (world.bottom - world.top))
  return centerOn({ x: (world.left + world.right) / 2, y: (world.top + world.bottom) / 2 }, zoom, pad)
}

/** dx, dy: finger movement in screen px; the map follows the finger. */
export const panBy = (c: Camera, dx: number, dy: number, world: Rect): Camera => ({
  x: limit(c.x - dx / c.zoom, c.x, world.left, world.right),
  y: limit(c.y - dy / c.zoom, c.y, world.top, world.bottom),
  zoom: c.zoom,
})

export function zoomAt(c: Camera, factor: number, at: Point, view: Size): Camera {
  const zoom = limit(c.zoom * factor, c.zoom, MIN_ZOOM, MAX_ZOOM)
  const k = 1 / c.zoom - 1 / zoom
  return { x: c.x + (at.x - view.width / 2) * k, y: c.y + (at.y - view.height / 2) * k, zoom }
}

/**
 * Keeps a move inside world and, for a drag, a tile on screen. Zooming in over open sea may still end with sea only,
 * because the point under the fingers must hold; from there a drag can only come closer to a tile.
 */
export function clampCamera(next: Camera, prev: Camera, world: Rect, tiles: Point[], view: Size): Camera {
  const { zoom } = next
  const c = { x: limit(next.x, prev.x, world.left, world.right), y: limit(next.y, prev.y, world.top, world.bottom), zoom }
  const gap = (p: Point, t: Point) => Math.hypot(p.x - t.x, p.y - t.y)
  const nearest = (p: Point) => tiles.reduce((a, b) => (gap(p, b) < gap(p, a) ? b : a))
  const t = nearest(c)
  const reach = Math.max((0.45 * Math.min(view.width, view.height)) / zoom, gap(prev, nearest(prev)))
  const k = Math.min(1, reach / gap(c, t))
  return k < 1 ? { x: t.x + (c.x - t.x) * k, y: t.y + (c.y - t.y) * k, zoom } : c
}
