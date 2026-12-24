import { expect, test, vi } from 'vitest'
import { TILES } from '../data/provinces.ts'
import { type Camera, fit, type Insets, worldOrigin } from './camera.ts'
import { hitTest, type Point } from './geometry.ts'
import { type Acts, drawMap, GHOSTS, labelBoxes, loadLabelFont, mapBounds, placeTiles, type Scene, tileAt, type TileState, tileHeight, type ToyId, type Toys, type View } from './render.ts'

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
  const spots = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, text: `t${i}`, x: 100 + (i % 3) * 20, y: 100 + i * 6, foot: 20, width: 60, pin: 0.55 }))
  const boxes = labelBoxes(spots, 15, [])
  expect(boxes.length).toBeGreaterThan(1)
  expect(boxes.length).toBeLessThan(12)
  expect(boxes[0].text).toBe('t11')
  const rects = boxes.map(b => [b.x, b.y, b.width, b.height])
  rects.forEach((a, i) => rects.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)))
})

test('a label takes the side that hides no visited tile', () => {
  const spot = { id: 'a', text: 'a', x: 100, y: 100, foot: 20, width: 50, pin: 0.55 }
  expect(labelBoxes([spot], 20, [])[0].x).toBeGreaterThan(100)
  expect(labelBoxes([spot], 20, [{ x: 140, y: 95, foot: 20, weight: 10 }])[0].x + 50).toBeLessThan(100)
})

const ROOM = { left: 0, top: 0, right: 400, bottom: 400 }
test('a label that would be cut off at the screen edge moves to another side', () => {
  const spot = { id: 'a', text: 'a', x: 30, y: 100, foot: 20, width: 50, pin: 0.55 }
  const [box] = labelBoxes([spot], 20, [], [], { ...ROOM, right: 60 })
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(60)
  expect(labelBoxes([spot], 20, [], [], { ...ROOM, right: 40 })).toEqual([])
})

test('a label never sticks out above the room', () => {
  const spot = { id: 'a', text: 'a', x: 30, y: 30, foot: 20, width: 50, pin: 0.55 }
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
const clock = vi.spyOn(performance, 'now').mockReturnValue(0) // cached images are made while this stands still
vi.stubGlobal('Path2D', FakePath)
vi.stubGlobal('DOMMatrix', class {})
vi.stubGlobal('document', {
  fonts: { load: async () => [] },
  createElement: () => ({ width: 0, height: 0, getContext: () => recorder().ctx }),
})

const visited = (count: number, label?: string): TileState =>
  ({ layers: Array(Math.min(5, count)).fill('friends'), count, landmark: null, label })

async function draw(tiles: Scene['tiles'], pad = PAD, width = 390, toys?: Toys, acts?: Acts, extra?: Partial<Scene>) {
  await loadLabelFont()
  const size = { width, height: 844 }, r = fit(size, mapBounds(1), pad).zoom
  const view: View = { ...size, r, pad }, cam: Camera = fit(size, mapBounds(r), pad)
  const scene: Scene = { tiles, selected: null, ...extra }, seen = recorder()
  const more = drawMap(seen.ctx, scene, cam, view, acts, toys)
  const o = worldOrigin(cam, view)
  const top = (id: string): Point => {
    const { pos } = TILES.find(t => t.id === id)!
    return { x: o.x + pos.x * r, y: o.y + pos.y * r - tileHeight(tiles[id]?.layers.length ?? 0, r) }
  }
  const textAt = (t: string) => { const [, x, y] = seen.calls[seen.text(t)].args as [string, number, number]; return { x, y: y - 4 } }
  return { ...seen, scene, cam, view, r, top, textAt, more }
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
  const f = await draw({ 'TH-30': visited(1, 'นครราชสีมา') })
  const p = f.textAt('นครราชสีมา')
  const beneath = hitTest(p, placeTiles(f.scene, f.cam, f.view), f.r)
  expect(beneath).not.toBe('TH-30')
  expect(beneath).not.toBeNull()
  expect(tileAt(f.scene, p, f.cam, f.view)).toBe('TH-30')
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

// ---------- toys and pins
const TOY_IDS = [...new Set(TILES.map(t => t.landmark)), ...GHOSTS]
// larger than any cached image, so that drawMap draws these very objects
const bitmaps = (ids: ToyId[]) => new Map(ids.map(id => [id, { id, width: 10, height: 10 }])) as unknown as Toys
const drawn = (f: { calls: { name: string; args: unknown[] }[] }) => f.calls.filter(c => c.name === 'drawImage')
const toyIndex = (f: Parameters<typeof drawn>[0], id: ToyId) => drawn(f).findIndex(c => (c.args[0] as { id?: string }).id === id)

test('a toy stands on the middle of its top face, over the tile behind and under the tile in front', async () => {
  const f = await draw({ 'TH-50': { ...visited(3), landmark: 'chiangmai' } }, PAD, 390, bitmaps(['chiangmai']))
  const at = toyIndex(f, 'chiangmai')
  expect(at).toBeGreaterThan(0)
  const [, x, y, width, height] = drawn(f)[at].args as [unknown, number, number, number, number]
  const top = f.top('TH-50')
  expect(x + width / 2).toBeCloseTo(top.x)
  expect(y).toBeLessThan(top.y - f.r)
  expect(y + height).toBeGreaterThan(top.y)
  expect(y + height).toBeLessThan(top.y + 0.75 * f.r) // stays off the tile in front
  const order = [...TILES].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x).findIndex(t => t.id === 'TH-50')
  expect(at).toBe(order + 1) // straight after its own tile
})

test('white toys stand on some unvisited tiles, always the same ones, and never on visited ones', async () => {
  const toys = bitmaps([...GHOSTS]), nobody = await draw({}, PAD, 390, toys)
  const count = (f: Parameters<typeof drawn>[0]) => drawn(f).filter(c => String((c.args[0] as { id?: string }).id).startsWith('ghost')).length
  expect(count(nobody)).toBeGreaterThan(30)
  expect(count(nobody)).toBeLessThan(60)
  expect(drawn(await draw({}, PAD, 390, toys)).map(c => c.args)).toEqual(drawn(nobody).map(c => c.args))
  expect(count(await draw(Object.fromEntries(TILES.map(t => [t.id, visited(1)])), PAD, 390, toys))).toBe(0)
})

test('every tile is drawn while toys are missing', async () => {
  const tiles = Object.fromEntries(TILES.map(t => [t.id, { ...visited(1), landmark: t.landmark }]))
  expect(drawn(await draw(tiles))).toHaveLength(79)
  const some = await draw(tiles, PAD, 390, bitmaps(TOY_IDS.filter(id => id !== 'temple')))
  expect(drawn(some)).toHaveLength(2 * 79 - TILES.filter(t => t.landmark === 'temple').length)
})

test('a pin stands on its tile next to the label, and a tap on it means that tile', async () => {
  const f = await draw({ 'TH-40': visited(1, 'ขอนแก่น') })
  const label = f.textAt('ขอนแก่น'), top = f.top('TH-40')
  const [tipX, tipY] = f.calls.findLast(c => c.name === 'translate')!.args as [number, number]
  expect(Math.hypot(tipX - top.x, tipY - top.y)).toBeLessThan(0.75 * f.r)
  const head = { x: tipX, y: tipY - 17 }
  expect(hitTest(head, placeTiles(f.scene, f.cam, f.view), f.r)).not.toBe('TH-40')
  expect(tileAt(f.scene, head, f.cam, f.view)).toBe('TH-40')
  expect(Math.abs(label.x - head.x)).toBeLessThan(29 + 14) // half the label and half the pin
  expect(tileAt(f.scene, { x: tipX, y: tipY - 4 }, f.cam, f.view)).toBe('TH-40') // the point
  for (const side of [-1, 1]) { // beside the point there is no pin, only what lies behind it
    const p = { x: tipX + 8 * side, y: tipY - 3 }, beneath = hitTest(p, placeTiles(f.scene, f.cam, f.view), f.r)
    expect(tileAt(f.scene, p, f.cam, f.view)).toBe(beneath)
  }
})

test('labels stay off the toys of other tiles', () => {
  const spot = { id: 'a', text: 'a', x: 100, y: 100, foot: 20, width: 50, pin: 0.55 }
  const [free] = labelBoxes([spot], 20, [])
  expect(free.x).toBeGreaterThan(100)
  const behind = { x: free.x + 20, y: free.y + free.height + 20, foot: 5, weight: 10 } // its face is below the label
  expect(labelBoxes([spot], 20, [behind])[0].x).toBe(free.x)
  expect(labelBoxes([spot], 20, [{ ...behind, rise: 1.5 }])[0].x).toBeLessThan(100)
})

test('a frame makes few new images; until all are ready it draws the old ones and asks for more frames', async () => {
  const tiles = Object.fromEntries(TILES.map((t, i) => [t.id, visited(1 + i % 5)]))
  expect((await draw(tiles)).more).toBe(false)
  let ms = 0
  clock.mockImplementation(() => ms += 100) // every look at the clock finds the time used up
  const seen: boolean[] = []
  for (let i = 0; i < 40; i++) {
    const f = await draw(tiles, PAD, 1000) // another tile size
    expect(drawn(f)).toHaveLength(79)
    seen.push(f.more)
  }
  clock.mockReturnValue(0)
  expect(seen[0]).toBe(true)
  expect(seen.at(-1)).toBe(false) // one image per frame is guaranteed, so it always ends
})

// ---------- tiles that move, and the tile a new trip goes to
test('taps follow a moving tile: its face, its label and its pin are where they are drawn', async () => {
  const tiles = { 'TH-40': visited(5, 'ขอนแก่น') }, still = await draw(tiles)
  const low = tileHeight(1, 1), acts: Acts = { tiles: new Map([['TH-40', { state: tiles['TH-40'], height: low }]]) }
  const f = await draw(tiles, PAD, 390, undefined, acts)
  const down = tileHeight(4, f.r) - tileHeight(0, f.r)
  expect(f.textAt('ขอนแก่น').y - still.textAt('ขอนแก่น').y).toBeCloseTo(down)
  expect(tileAt(f.scene, f.textAt('ขอนแก่น'), f.cam, f.view, acts)).toBe('TH-40')
  expect(tileAt(f.scene, still.textAt('ขอนแก่น'), f.cam, f.view, acts)).not.toBe('TH-40')
  expect(tileAt(f.scene, f.top('TH-40'), f.cam, f.view)).toBe('TH-40')
  expect(tileAt(f.scene, f.top('TH-40'), f.cam, f.view, acts)).not.toBe('TH-40') // it has sunk below that
})

test('while a trip lands its label is hidden, and what lies there takes the tap', async () => {
  const tiles = { 'TH-40': visited(1, 'ขอนแก่น') }, still = await draw(tiles)
  const acts: Acts = { tiles: new Map([['TH-40', { state: tiles['TH-40'], height: 0.64, pin: 0 }]]) }
  const f = await draw(tiles, PAD, 390, undefined, acts)
  expect(f.text('ขอนแก่น')).toBe(-1)
  expect(tileAt(f.scene, still.textAt('ขอนแก่น'), f.cam, f.view, acts)).not.toBe('TH-40')
})

test('a picked tile is tapped where it floats, and names itself', async () => {
  const f = await draw({}, PAD, 390, undefined, undefined, { selected: 'TH-40', pick: { id: 'TH-40', group: 'solo', layer: false, label: 'ขอนแก่น' } })
  const top = f.top('TH-40')
  expect(tileAt(f.scene, { x: top.x, y: top.y - 0.95 * f.r }, f.cam, f.view)).toBe('TH-40')
  expect(tileAt(f.scene, f.textAt('ขอนแก่น'), f.cam, f.view)).toBe('TH-40')
})

test('names stand only on white tiles that are wide enough for them', async () => {
  const near = await draw({ 'TH-40': visited(1) }, PAD, 390, undefined, undefined, { names: true })
  expect(near.text('เลย')).toBe(-1) // 40 px of text on tiles this small
  const far = await draw({ 'TH-40': visited(1) }, PAD, 1000, undefined, undefined, { names: true })
  expect(far.text('เลย')).toBeGreaterThan(0)
  expect(far.text('ขอนแก่น')).toBe(-1)
  expect((await draw({}, PAD, 1000)).text('เลย')).toBe(-1)
})
