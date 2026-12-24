import { expect, test, vi } from 'vitest'
import { TILES } from '../data/provinces.ts'
import { type Camera, fit, type Insets, worldOrigin } from './camera.ts'
import { hitTest, type Point } from './geometry.ts'
import { drawMap, labelBoxes, loadLabelFont, mapBounds, placeTiles, type Scene, tileAt, type TileState, tileHeight, type View } from './render.ts'

const PAD: Insets = { top: 16, right: 16, bottom: 16, left: 16 }

test('height grows by one layer per trip and stops at five', () => {
  expect(tileHeight(0, 20)).toBeCloseTo(6)
  expect(tileHeight(1, 20)).toBeCloseTo(12.8)
  expect(tileHeight(3, 20)).toBeCloseTo(26.4)
})

test('taps use the drawn heights: the raised top of a stack is the stack, not the tile behind', () => {
  const view = { width: 390, height: 844, r: 20, pad: PAD }
  const cam = { x: 200, y: 200, zoom: 1 }
  const tiles: Scene['tiles'] = { 'TH-50': { layers: Array(5).fill('friends'), count: 5, landmark: null } }
  const cm = TILES.find(t => t.id === 'TH-50')!
  const top = {
    x: view.width / 2 + cm.pos.x * 20 - 200,
    y: view.height / 2 + cm.pos.y * 20 - 200 - tileHeight(5, 20) - 5,
  }
  expect(hitTest(top, placeTiles({ tiles, selected: null }, cam, view), 20)).toBe('TH-50')
  expect(hitTest(top, placeTiles({ tiles: {}, selected: null }, cam, view), 20)).not.toBe('TH-50')
})

const overlaps = (a: number[], b: number[]) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

test('labels never overlap; when crowded the tile nearest the viewer keeps its label', () => {
  const spots = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, text: `t${i}`, x: 100 + (i % 3) * 20, y: 100 + i * 6, foot: 20, width: 60 }))
  const boxes = labelBoxes(spots, 15, [])
  expect(boxes.length).toBeGreaterThan(1)
  expect(boxes.length).toBeLessThan(12)
  expect(boxes[0].text).toBe('t11')
  const rects = boxes.map(b => [b.x, b.y, b.width, b.height])
  rects.forEach((a, i) => rects.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)))
})

test('a label takes the side that hides no visited tile', () => {
  const spot = { id: 'a', text: 'a', x: 100, y: 100, foot: 20, width: 50 }
  expect(labelBoxes([spot], 20, [])[0].x).toBeGreaterThan(100)
  expect(labelBoxes([spot], 20, [{ x: 140, y: 95, foot: 20, weight: 10 }])[0].x + 50).toBeLessThan(100)
})

const ROOM = { left: 0, top: 0, right: 400, bottom: 400 }
test('a label that would be cut off at the screen edge moves to another side', () => {
  const spot = { id: 'a', text: 'a', x: 30, y: 100, foot: 20, width: 50 }
  const [box] = labelBoxes([spot], 20, [], [], { ...ROOM, right: 60 })
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(60)
  expect(labelBoxes([spot], 20, [], [], { ...ROOM, right: 40 })).toEqual([])
})

test('a label never sticks out above the room', () => {
  const spot = { id: 'a', text: 'a', x: 30, y: 30, foot: 20, width: 50 }
  const front = { x: 30, y: 60, foot: 20, weight: 10 } // makes the side above the cheapest one
  expect(labelBoxes([spot], 20, [front], [], { ...ROOM, right: 60 })[0].y).toBeGreaterThan(30)
})

// ---------- whole frames, on a canvas that only records what is drawn
class FakePath { moveTo() {} lineTo() {} closePath() {} }
function recorder() {
  const calls: { name: string; args: unknown[] }[] = []
  const answers: Record<string, unknown> = { getTransform: { a: 2 }, measureText: { width: 40 }, createPattern: { setTransform() {} } }
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name: string) => (...args: unknown[]) => { calls.push({ name, args }); return answers[name] },
    set: () => true,
  })
  return { ctx, calls, text: (t: string) => calls.findIndex(c => c.name === 'fillText' && c.args[0] === t) }
}
vi.stubGlobal('Path2D', FakePath)
vi.stubGlobal('DOMMatrix', class {})
vi.stubGlobal('document', {
  fonts: { load: async () => [] },
  createElement: () => ({ width: 0, height: 0, getContext: () => recorder().ctx }),
})

const visited = (count: number, label?: string): TileState =>
  ({ layers: Array(Math.min(5, count)).fill('friends'), count, landmark: null, label })

async function draw(tiles: Scene['tiles'], pad = PAD, width = 390) {
  await loadLabelFont()
  const size = { width, height: 844 }, r = fit(size, mapBounds(1), pad).zoom
  const view: View = { ...size, r, pad }, cam: Camera = fit(size, mapBounds(r), pad)
  const scene = { tiles, selected: null }, seen = recorder()
  drawMap(seen.ctx, scene, cam, view, 0)
  const o = worldOrigin(cam, view)
  const top = (id: string): Point => {
    const { pos } = TILES.find(t => t.id === id)!
    return { x: o.x + pos.x * r, y: o.y + pos.y * r - tileHeight(tiles[id]?.layers.length ?? 0, r) }
  }
  const textAt = (t: string) => { const [, x, y] = seen.calls[seen.text(t)].args as [string, number, number]; return { x, y: y - 4 } }
  return { ...seen, scene, cam, view, r, top, textAt }
}

test('the count of a stack is drawn over a tall southern neighbour and beside the landmark spot', async () => {
  const f = await draw({ 'TH-30': visited(7), 'TH-25': visited(5), 'TH-27': visited(5) })
  const lastTile = f.calls.findLastIndex(c => c.name === 'drawImage')
  expect(f.text('7')).toBeGreaterThan(lastTile)
  const badge = f.textAt('7'), top = f.top('TH-30')
  expect(Math.abs(badge.x - top.x) - 11).toBeGreaterThan(0.4 * f.r)
  expect(Math.abs(badge.x - top.x)).toBeLessThanOrEqual(f.r)
  expect(Math.abs(badge.y - top.y)).toBeLessThan(0.7 * f.r)
  expect(tileAt(f.scene, badge, f.cam, f.view)).toBe('TH-30')
})

test('tapping a label picks the province it names, not the tile beneath', async () => {
  const f = await draw({ 'TH-40': visited(1, 'ขอนแก่น') })
  const p = f.textAt('ขอนแก่น')
  const beneath = hitTest(p, placeTiles(f.scene, f.cam, f.view), f.r)
  expect(beneath).not.toBe('TH-40')
  expect(beneath).not.toBeNull()
  expect(tileAt(f.scene, p, f.cam, f.view)).toBe('TH-40')
  expect(tileAt(f.scene, f.top('TH-34'), f.cam, f.view)).toBe('TH-34')
})

test('labels keep to the area a side panel leaves free', async () => {
  const tiles = { 'TH-83': visited(2, 'ภูเก็ต'), 'TH-50': visited(3, 'เชียงใหม่'), 'TH-34': visited(1, 'อุบล') }
  const alone = await draw(tiles), beside = await draw(tiles, { ...PAD, left: 344 }, 390 + 328)
  for (const { label } of Object.values(tiles)) {
    const p = beside.textAt(label!)
    expect(p.x - 29).toBeGreaterThanOrEqual(344 - 0.01) // 40 px of text plus padding, halved
    expect(p.x + 29).toBeLessThanOrEqual(390 + 328 - 16 + 0.01)
    expect(p.x - 328).toBeCloseTo(alone.textAt(label!).x)
  }
})
