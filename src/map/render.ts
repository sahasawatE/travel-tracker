import { type LandmarkId, type Tile, TILES } from '../data/provinces.ts'
import { type Camera, type Insets, type Rect, type Size, worldOrigin } from './camera.ts'
import { hexCorners, hitTest, type Placed, type Point, TILT } from './geometry.ts'

export type GroupId = 'friends' | 'family' | 'solo'
export type TileState = { layers: GroupId[]; count: number; landmark: LandmarkId | null; label?: string }
export type Scene = { tiles: Record<string, TileState>; selected: string | null; lifted?: boolean } // lifted: the selected stack is shown elsewhere, the map keeps its hole
export type View = Size & { r: number; pad: Insets } // r: tile radius in px at zoom 1

/** White toys for tiles not visited yet; the palm stands on islands. */
export const GHOSTS = ['ghost-0', 'ghost-1', 'ghost-2', 'ghost-3', 'ghost-4', 'ghost-palm'] as const
export type ToyId = LandmarkId | (typeof GHOSTS)[number]
export type Toys = Map<ToyId, ImageBitmap> // a missing toy is left out, its tile is still drawn
/** The box of every toy file, from scripts/export_landmarks.py. foot: from the standing point down to the bottom edge. */
export const TOY = { width: 64, height: 68, foot: 20, scale: 1.12 / 34 } // scale: tile radii per unit

const MAX_LAYERS = 5
export const HALF = (Math.sqrt(3) / 2) * TILT // centre to top or bottom edge of a hexagon at r = 1
const LABEL = { size: 13, height: 25, font: '600 13px "IBM Plex Sans Thai", sans-serif' }
const TOY_TOP = 1.5 // of the tallest toy above the top face, in tile radii
const IMAGE_MS = 1 // spent per frame on new cached images; a zoom needs dozens at once
const SPRITE_MAX_R = 180 // device px; beyond this only a few tiles are on screen and cached images would eat memory

/** On-screen height of a tile. The only height formula: drawing, taps and bounds all use it. */
export const tileHeight = (layers: number, r: number) => r * (0.3 + 0.34 * Math.min(layers, MAX_LAYERS))

/** World rect of the whole map for tile radius r, with room for the tallest stack and toy anywhere. */
export function mapBounds(r: number): Rect {
  const xs = TILES.map(t => t.pos.x * r), ys = TILES.map(t => t.pos.y * r)
  return {
    left: Math.min(...xs) - r,
    right: Math.max(...xs) + r,
    top: Math.min(...ys) - tileHeight(MAX_LAYERS, r) - TOY_TOP * r,
    bottom: Math.max(...ys) + HALF * r,
  }
}

/** How far everything drawn on a tile reaches above its centre, in tile radii. */
export const tileRise = ({ tiles, lifted }: Scene, id: string) =>
  lifted ? HALF : tileHeight(tiles[id]?.layers.length ?? 0, 1) + TOY_TOP

/** Every tile where drawMap puts it. */
export function placeTiles(scene: Scene, cam: Camera, view: View): Placed[] {
  const r = view.r * cam.zoom, o = worldOrigin(cam, view)
  return TILES.map(t => ({
    id: t.id,
    center: { x: o.x + t.pos.x * r, y: o.y + t.pos.y * r },
    height: tileHeight(scene.tiles[t.id]?.layers.length ?? 0, r),
  }))
}

// ---------- colours, from COL and tile() in design/source/c_b.py
const SEA = '#2444c4', DEEP = '#2a4bcd', SHALLOW = '#3a60e2', SHADOW = '#18309a', INK = '#101a4d'

function mix(a: string, b: string, t: number): string {
  const part = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map(i => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t).toString(16).padStart(2, '0')).join('')
}

function palette(top: string, rim: string, ...sides: string[]) { // sides: left, front, right
  return { top, rim, sides, groove: mix(sides[2], INK, 0.4), edge: sides.map(s => mix(s, rim, 0.6)), shade: mix(top, sides[2], 0.38) }
}
export const COLORS = {
  none: palette('#f3f5ff', '#ffffff', '#d3daf5', '#b9c4ec', '#99a7dc'),
  friends: palette('#ff5c9a', '#ff8fba', '#ee3f84', '#d22c73', '#ab1c62'),
  family: palette('#ffc52e', '#ffdc7a', '#f2a91a', '#dd8d0c', '#b96f06'),
  solo: palette('#22cf9d', '#6ce6c3', '#12b48c', '#0a987c', '#087a6b'),
}

// ---------- what each tile looks like; rebuilt only when the scene changes
const at = (x: number, y: number) => TILES.find(t => Math.hypot(t.pos.x - x, t.pos.y - y) < 0.01)
const NORTH_TO_SOUTH = [...TILES].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x).map(tile => ({
  tile,
  n: at(tile.pos.x, tile.pos.y - 2 * HALF)?.id,
  nw: at(tile.pos.x - 1.5, tile.pos.y - HALF)?.id,
}))

/** As in board() of the design: columns with and without toys, the kind changing from tile to tile. */
function ghostOf({ cell }: Tile): ToyId | null {
  if (!cell) return 'ghost-palm'
  const { col, row } = cell, fromSouth = 21 - row - (col & 1)
  return (col * 2) % 5 < 3 ? GHOSTS[(col * 3 + fromSouth) % 5] : null
}

type Look = { tile: Tile; state?: TileState; layers: GroupId[]; height: number; shadeN: boolean; shadeNW: boolean; key: string; toy: ToyId | null }
let looksOf: Scene['tiles'] | null = null
let looks: Look[] = []

function lookUp(tiles: Scene['tiles']): Look[] {
  if (tiles === looksOf) return looks
  const heightOf = (id?: string) => tileHeight((id && tiles[id]?.layers.length) || 0, 1)
  looksOf = tiles
  looks = NORTH_TO_SOUTH.map(({ tile, n, nw }) => {
    const state = tiles[tile.id] as TileState | undefined
    const layers = state?.layers ?? []
    const height = heightOf(tile.id), shadeN = heightOf(n) > height, shadeNW = heightOf(nw) > height
    const toy = layers.length ? state!.landmark : ghostOf(tile)
    return { tile, state, layers, height, shadeN, shadeNW, toy, key: `${tile.cell ? '' : 'i'}${+shadeN}${+shadeNW}${layers}` }
  })
  const used = new Set<string | null>(looks.flatMap(l => [l.key, l.toy]))
  for (const key of images.keys()) if (!used.has(key)) images.delete(key)
  return looks
}

// ---------- one tile
const CORNERS = hexCorners({ x: 0, y: 0 }, 1)
export const SIDES = [[2, 3], [1, 2], [0, 1]] // left, front, right
const GRID_FACE = 0.965
const faceRadius = (t: Tile) => (t.cell ? GRID_FACE : 0.9)

function hexagon(path: CanvasPath, x: number, y: number, r: number) {
  CORNERS.forEach((c, i) => (i ? path.lineTo(x + c.x * r, y + c.y * r) : path.moveTo(x + c.x * r, y + c.y * r)))
  path.closePath()
}

function fillHexagon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath()
  hexagon(ctx, x, y, r)
  ctx.fillStyle = color
  ctx.fill()
}

/** x, y: ground centre. px: size of one CSS px in the units of ctx. */
function paintTile(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, r: number, px: number) {
  const rr = r * faceRadius(look.tile), h = look.height * r
  const layers = look.layers.length ? look.layers : ['none' as const]
  const step = h / layers.length
  const groove = Math.max(px, Math.min(r * 0.03, step * 0.12))
  const band = ([a, b]: number[], from: number, to: number, color: string, seam: boolean) => {
    const A = CORNERS[a], B = CORNERS[b]
    ctx.beginPath()
    ctx.moveTo(x + A.x * rr, y + A.y * rr - from)
    ctx.lineTo(x + B.x * rr, y + B.y * rr - from)
    ctx.lineTo(x + B.x * rr, y + B.y * rr - to)
    ctx.lineTo(x + A.x * rr, y + A.y * rr - to)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
    if (seam) { // hides the hairline antialiasing leaves between two faces
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }
  ctx.lineWidth = 0.6 * px
  ctx.lineJoin = 'round'
  layers.forEach((g, n) => SIDES.forEach((s, i) => band(s, step * n, step * (n + 1), COLORS[g].sides[i], true)))
  layers.forEach((g, n) => {
    if (!n) return
    const below = COLORS[layers[n - 1]], z = step * n
    SIDES.forEach((s, i) => {
      band(s, z, z + groove, COLORS[g].groove, false)
      band(s, z - groove, z, below.edge[i], false)
    })
  })
  const c = COLORS[layers[layers.length - 1]], top = y - h
  fillHexagon(ctx, x, top, rr, c.rim)
  fillHexagon(ctx, x, top + rr * 0.015, rr * 0.9, c.top)
  // shadow that a taller neighbour throws on this top face
  const cast = (a: number, b: number, ax: number, ay: number, bx: number, by: number) => {
    const A = CORNERS[a], B = CORNERS[b]
    ctx.beginPath()
    ctx.moveTo(x + A.x * rr, top + A.y * rr)
    ctx.lineTo(x + B.x * rr, top + B.y * rr)
    ctx.lineTo(x + (B.x + bx) * rr, top + (B.y + by * TILT) * rr)
    ctx.lineTo(x + (A.x + ax) * rr, top + (A.y + ay * TILT) * rr)
    ctx.closePath()
    ctx.fillStyle = c.shade
    ctx.fill()
  }
  if (look.shadeNW) cast(3, 4, 0.24, 0.42, 0.24, 0.42)
  if (look.shadeN) cast(4, 5, 0.24, 0.42, 0.1, 0.4)
}

// ---------- cached images: tiles that look alike share one, so a frame is mostly drawImage
type Cached = { image: HTMLCanvasElement; r: number; x: number; y: number } // r: tile radius it was made for; x, y: standing point inside it
const images = new Map<string, Cached>()
let sea: { r: number; image: HTMLCanvasElement } | null = null
let deadline = 0, made = 0, outdated = false // of the running frame

// Next half power of two, so a pinch redraws the images a few times instead of every frame and, once it rests, only ever shrinks them.
const imageRadius = (deviceR: number) => 2 ** (Math.ceil(2 * Math.log2(deviceR)) / 2)

function newImage(width: number, height: number) {
  const image = document.createElement('canvas')
  image.width = Math.max(1, Math.round(width))
  image.height = Math.max(1, Math.round(height))
  return { image, ctx: image.getContext('2d')! }
}

/** Draws the image of key, made for radius R. Out of time for a new one, it stretches the old one, or paints without one. */
function drawCached(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, r: number, R: number, make: () => Cached, paint: () => void) {
  let c = images.get(key)
  if (c?.r !== R) {
    if (!made++ || performance.now() < deadline) images.set(key, (c = make())) // one per frame at least, or it never ends
    else outdated = true
  }
  if (!c) return paint()
  const k = r / c.r
  ctx.drawImage(c.image, x - c.x * k, y - c.y * k, c.image.width * k, c.image.height * k)
}

function drawTile(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, r: number, dpr: number) {
  const paint = () => paintTile(ctx, look, x, y, r, 1)
  if (r * dpr > SPRITE_MAX_R) return paint()
  const R = imageRadius(r * dpr)
  drawCached(ctx, look.key, x, y, r, R, () => {
    const pad = 2, cx = R + pad, cy = pad + (HALF + look.height) * R
    const { image, ctx: c } = newImage(2 * cx, cy + HALF * R + pad)
    paintTile(c, look, cx, cy, R, dpr)
    return { image, r: R, x: cx, y: cy }
  }, paint)
}

/** x, y: where it stands. */
function drawToy(ctx: CanvasRenderingContext2D, id: ToyId, toy: ImageBitmap, x: number, y: number, r: number, dpr: number) {
  const box = (r: number) => {
    const k = TOY.scale * r
    return { width: TOY.width * k, height: TOY.height * k, x: (TOY.width / 2) * k, y: (TOY.height - TOY.foot) * k }
  }
  const paint = () => { const b = box(r); ctx.drawImage(toy, x - b.x, y - b.y, b.width, b.height) }
  const R = imageRadius(r * dpr), small = box(R)
  if (small.width >= toy.width) return paint()
  // shrunk once with good filtering: a plain drawImage from far larger pixels flickers while the map moves
  drawCached(ctx, id, x, y, r, R, () => {
    const { image, ctx: c } = newImage(small.width, small.height)
    c.imageSmoothingQuality = 'high'
    c.drawImage(toy, 0, 0, image.width, image.height)
    return { image, r: R, x: small.x, y: small.y }
  }, paint)
}

function drawSea(ctx: CanvasRenderingContext2D, view: Size, o: Point, r: number, dpr: number) {
  ctx.fillStyle = SEA
  ctx.fillRect(0, 0, view.width, view.height)
  const R = imageRadius(r * dpr), w = 3, h = 2 * HALF // the hex grid repeats every w by h
  if (sea?.r !== R) {
    const { image, ctx: c } = newImage(w * R, h * R)
    c.scale(image.width / w, image.height / h)
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) fillHexagon(c, x, y, 0.94, DEEP)
    sea = { r: R, image }
  }
  const pattern = ctx.createPattern(sea.image, 'repeat')!
  pattern.setTransform(new DOMMatrix([(w * r) / sea.image.width, 0, 0, (h * r) / sea.image.height, o.x, o.y]))
  ctx.fillStyle = pattern
  ctx.fillRect(0, 0, view.width, view.height)
}

let ground: { shallow: Path2D; shadow: Path2D } | null = null // at r = 1
function groundPaths() {
  if (ground) return ground
  const shallow = new Path2D(), shadow = new Path2D()
  const around = [[0, -2], [0, 2], [-1.5, -1], [-1.5, 1], [1.5, -1], [1.5, 1]]
  const ring = new Map<string, Point>()
  for (const { cell, pos } of TILES) {
    hexagon(shadow, pos.x + 0.2, pos.y + 0.3, 1.02)
    if (cell) for (const [dx, dy] of around) {
      const p = { x: pos.x + dx, y: pos.y + dy * HALF }
      if (!at(p.x, p.y)) ring.set(`${p.x.toFixed(1)} ${p.y.toFixed(1)}`, p)
    }
  }
  ring.forEach(p => hexagon(shallow, p.x, p.y, 0.94))
  return ground = { shallow, shadow }
}

// ---------- labels and their pins
type Spot = { id: string; text: string; x: number; y: number; foot: number; width: number; pin: number } // x, y: centre of the top face; foot: from there down to the ground edge; pin: its scale
type Obstacle = Point & { foot: number; weight: number; rise?: number } // a tile, placed like a Spot, and how bad it is to cover it; rise: what stands on it, in tile radii
type Area = { x: number; y: number; width: number; height: number }
type Box = Area & { id: string; text: string; pin?: Point & { scale: number } } // pin: its tip

const cross = (a: Area, b: Area) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** 0 when apart, 1 when the smaller one is hidden. */
const overlap = (a: Area, b: Area) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  / Math.min(a.width * a.height, b.width * b.height)
const contains = (a: Area, p: Point) => p.x >= a.x && p.x <= a.x + a.width && p.y >= a.y && p.y <= a.y + a.height

const PIN = { half: 18.5, height: 50.5, head: 32 } // at scale 1; head: its middle above the tip
const pinArea = ({ x, y, scale: s }: NonNullable<Box['pin']>): Area =>
  ({ x: x - PIN.half * s, y: y - PIN.height * s, width: 2 * PIN.half * s, height: PIN.height * s })
/** Is p on the head or the stem? The empty corners beside the stem belong to the tiles behind. */
const onPin = ({ x, y, scale: s }: NonNullable<Box['pin']>, p: Point) =>
  Math.hypot(p.x - x, p.y - y + PIN.head * s) <= PIN.half * s
  || (Math.abs(p.x - x) <= 5 * s && p.y <= y && p.y >= y - PIN.head * s)
/** Everything a box covers. */
const areas = (b: Box): Area[] => (b.pin ? [b, pinArea(b.pin)] : [b])

const EVERYWHERE: Rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }

/** Picks the side of each tile where its label and pin hide least, nearest tile first. A label with no free side inside room is left out. */
export function labelBoxes(spots: Spot[], r: number, tiles: Obstacle[], taken: Box[] = [], room = EVERYWHERE): Box[] {
  const placed: Box[] = []
  const covers = tiles.map(t => {
    const rise = Math.max(HALF, t.rise ?? 0) * r
    return { t, area: { x: t.x - 0.7 * r, y: t.y - rise, width: 1.4 * r, height: rise + t.foot } }
  })
  for (const { id, text, x, y, foot, width, pin: scale } of [...spots].sort((a, b) => b.y + b.foot - a.y - a.foot)) {
    const others = covers.filter(({ t }) => t.x !== x || t.y !== y)
    const cost = (b: Box) => {
      const parts = areas(b)
      return others.reduce((sum, { t, area }) => sum + t.weight * parts.reduce((s, a) => s + overlap(a, area), 0), 0)
    }
    const { height } = LABEL
    const out = Math.max(0.62 * r, 0.95 * r - PIN.half * scale) // of a pin at the side: at the edge once the tile is large, clear of the toy
    const beside = PIN.half * scale + 2, middle = y - PIN.head * scale - height / 2
    const centred = (x: number) => Math.max(room.left, Math.min(x - width / 2, room.right - width))
    const right = { x: x + out, y, scale }, left = { x: x - out, y, scale }
    const front = { x: x + 0.45 * r, y: y + 0.36 * r, scale }, back = { x: x - 0.55 * r, y: y + 0.05 * r, scale }
    const best = [
      { x: right.x + beside, y: middle, pin: right },
      { x: left.x - beside - width, y: middle, pin: left },
      { x: centred(back.x), y: Math.min(back.y - PIN.height * scale, y - TOY_TOP * r) - height - 2, pin: back },
      { x: centred(front.x), y: y + foot + 2, pin: front },
    ].map(p => ({ id, text, ...p, width, height }))
      .map((box, i) => ({ box, cost: cost(box) + i })) // i: prefer the earlier side when little is gained
      .filter(({ box: b }) => b.x >= room.left && b.x + width <= room.right && b.y >= room.top && b.y + height <= room.bottom)
      .filter(({ box }) => ![...placed, ...taken].some(p => areas(p).some(a => areas(box).some(b => cross(a, b)))))
      .sort((a, b) => a.cost - b.cost)[0]
    if (best) placed.push(best.box)
  }
  return placed
}

let fontReady = false
/** Resolves when labels may be drawn. A font that fails to load must not hide the labels for good. */
export async function loadLabelFont() {
  await document.fonts.load(LABEL.font, 'กA1').catch(() => {})
  fontReady = true
}

// Laid out from the zoom alone, never from the pan: tags do not jump while the map is dragged and a drag costs no layout.
let layout: { looks: Look[]; r: number; selected: string | null; free: string; boxes: Box[] } | null = null

/** Trip counts above five and labels with pins, relative to worldOrigin. The selected tile has none: its screen names it. */
function tags(ctx: CanvasRenderingContext2D, all: Look[], selected: string | null, zoom: number, view: View): Box[] {
  const r = view.r * zoom
  const width = view.width - view.pad.left - view.pad.right, height = view.height - view.pad.top - view.pad.bottom
  const free = `${width} ${height}`
  if (layout?.looks === all && layout.r === r && layout.selected === selected && layout.free === free) return layout.boxes
  const spot = (l: Look, text: string, space: number): Spot => ({
    id: l.tile.id, text, x: l.tile.pos.x * r, y: (l.tile.pos.y - l.height) * r, foot: (l.height + HALF) * r,
    width: ctx.measureText(text).width + space,
    pin: Math.min(0.68, 0.37 + 0.0087 * r),
  })
  // on the left corner of the top face: a landmark stands in the middle, labels go right first
  const tagged = all.filter(l => l.tile.id !== selected)
  const badges = tagged.filter(l => (l.state?.count ?? 0) > MAX_LAYERS).map(l => spot(l, String(l.state!.count), 14))
    .map(({ id, text, x, y, width }) => ({ id, text, x: x - r - width / 2, y: y - 10, width, height: 20 }))
  // what fit leaves free around the middle of the map, growing with the zoom
  const map = mapBounds(r), k = Math.max(1, zoom) / 2
  const x = (map.left + map.right) / 2, y = (map.top + map.bottom) / 2
  const room = { left: x - width * k, right: x + width * k, top: y - height * k, bottom: y + height * k }
  const labels = labelBoxes(tagged.filter(l => l.state?.label).map(l => spot(l, l.state!.label!, 18)), r,
    all.flatMap(l => {
      const whole = { ...spot(l, '', 0), weight: 0.5 } // white tiles and side faces may be covered, toys and the faces under them not
      return l.layers.length ? [whole, { ...whole, foot: HALF * r, rise: 1.3, weight: 10 }] : [whole]
    }), badges, room)
  layout = { looks: all, r, selected, free, boxes: [...badges, ...labels] }
  return layout.boxes
}

/** The tile a tap at p means: a label, pin or count as last drawn, else the tile itself. */
export function tileAt(scene: Scene, p: Point, cam: Camera, view: View): string | null {
  const o = worldOrigin(cam, view), at = { x: p.x - o.x, y: p.y - o.y }
  const tag = layout?.boxes.find(b => contains(b, at) || (b.pin && onPin(b.pin, at)))
  return tag?.id ?? hitTest(p, placeTiles(scene, cam, view), view.r * cam.zoom)
}

function drawTag(ctx: CanvasRenderingContext2D, b: Box, x: number, y: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, b.width, b.height, 6)
  ctx.fillStyle = INK
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(b.text, x + b.width / 2, y + b.height / 2 + LABEL.size * 0.35)
}

// MP and pinb() in design/source/c_b.py
/** A playing piece, 1 high, standing at 0,0. */
export const MEEPLE = 'M0 -1C.14 -1 .2 -.9 .19 -.8C.19 -.72 .16 -.68 .13 -.65C.3 -.6 .5 -.51 .5 -.42C.5 -.33 .4 -.33 .24 -.34C.26 -.24 .38 -.1 .42 -.04C.44 0 .42 0 .4 0L.14 0C.1 0 .04 -.12 0 -.17C-.04 -.12 -.1 0 -.14 0L-.4 0C-.42 0 -.44 0 -.42 -.04C-.38 -.1 -.26 -.24 -.24 -.34C-.4 -.33 -.5 -.33 -.5 -.42C-.5 -.51 -.3 -.6 -.13 -.65C-.16 -.68 -.19 -.72 -.19 -.8C-.2 -.9 -.14 -1 0 -1Z'
let pinPaths: { body: Path2D; shade: Path2D; meeple: Path2D } | null = null
function drawPin(ctx: CanvasRenderingContext2D, group: GroupId, x: number, y: number, scale: number) {
  pinPaths ??= {
    body: new Path2D('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z'),
    shade: new Path2D('M5 -48.3A17 17 0 0 1 17 -32C17 -19 4 -12 0 0C6 -16 12 -22 11 -33C10.4 -42 8 -46 5 -48.3Z'),
    meeple: new Path2D(MEEPLE),
  }
  const c = COLORS[group]
  const ellipse = (y: number, rx: number, ry: number, color: string) => {
    ctx.beginPath()
    ctx.ellipse(0, y, rx, ry, 0, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ellipse(0, 9, 4, `${INK}59`)
  ctx.fillStyle = c.top
  ctx.fill(pinPaths.body)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.lineJoin = 'round'
  ctx.stroke(pinPaths.body)
  ctx.fillStyle = c.sides[1]
  ctx.fill(pinPaths.shade)
  ellipse(-PIN.head, 11, 11, '#ffffff')
  ctx.transform(16, 0, 0, 16, 0, -24.4)
  ctx.fillStyle = c.sides[0]
  ctx.fill(pinPaths.meeple)
  ctx.restore()
}

const NO_TOYS: Toys = new Map()

/** Draws one frame. ctx must be scaled so that 1 unit = 1 CSS px. Returns true when another frame is needed, here because images are still being sharpened after a zoom. */
export function drawMap(ctx: CanvasRenderingContext2D, scene: Scene, cam: Camera, view: View, _now: number, toys: Toys = NO_TOYS): boolean {
  const r = view.r * cam.zoom, o = worldOrigin(cam, view), dpr = ctx.getTransform().a
  const all = lookUp(scene.tiles)
  drawSea(ctx, view, o, r, dpr)

  ctx.save()
  ctx.translate(o.x, o.y)
  ctx.scale(r, r)
  const { shallow, shadow } = groundPaths()
  ctx.fillStyle = SHALLOW
  ctx.fill(shallow)
  ctx.fillStyle = SHADOW
  ctx.fill(shadow)
  ctx.restore()

  ctx.font = LABEL.font
  ctx.textAlign = 'center'
  deadline = performance.now() + IMAGE_MS
  made = 0
  outdated = false
  for (const look of all) {
    const x = o.x + look.tile.pos.x * r, y = o.y + look.tile.pos.y * r
    if (x < -r || x > view.width + r || y < -HALF * r || y > view.height + (TOY_TOP + look.height) * r) continue
    if (scene.lifted && look.tile.id === scene.selected) { // from province() in design/source/c_b2.py
      fillHexagon(ctx, x, y, r * GRID_FACE, '#8f9fdc') // on islands too: as wide as the layers shown above it
      fillHexagon(ctx, x, y + 0.05 * r, 0.86 * r * GRID_FACE, '#6d80cf')
      continue
    }
    drawTile(ctx, look, x, y, r, dpr)
    if (look.tile.id === scene.selected) {
      ctx.beginPath()
      hexagon(ctx, x, y - look.height * r, r * faceRadius(look.tile))
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = Math.max(2, r * 0.09)
      ctx.lineJoin = 'round'
      ctx.stroke()
    }
    const toy = look.toy && toys.get(look.toy)
    if (toy) drawToy(ctx, look.toy!, toy, x, y - look.height * r, r, dpr)
  }
  if (fontReady) {
    const screen = { x: -o.x, y: -o.y, width: view.width, height: view.height }
    for (const b of tags(ctx, all, scene.selected, cam.zoom, view)) {
      if (!areas(b).some(a => cross(a, screen))) continue
      if (b.pin) drawPin(ctx, scene.tiles[b.id].layers.at(-1)!, o.x + b.pin.x, o.y + b.pin.y, b.pin.scale)
      drawTag(ctx, b, o.x + b.x, o.y + b.y)
    }
  }
  return outdated
}
