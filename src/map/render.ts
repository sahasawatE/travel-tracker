import { type LandmarkId, type Tile, TILES } from '../data/provinces.ts'
import { MAX_LAYERS, placeName } from '../data/trips.ts'
import { type Camera, type Insets, type Rect, type Size, worldOrigin } from './camera.ts'
import { hexCorners, hitTest, type Placed, type Point, TILT } from './geometry.ts'
import type { Pose } from './motion.ts'

/** friends, family and solo are the colours the groups of those names have had from the start. */
export type ColorId = 'friends' | 'family' | 'solo' | 'orange' | 'purple' | 'sky'
export type TileState = { layers: ColorId[]; count: number; landmark: LandmarkId | null; label?: string }
export type Scene = {
  tiles: Record<string, TileState>
  selected: string | null
  lifted?: boolean // the selected stack is shown elsewhere, the map keeps its hole
  pick?: Pick // the tile a new trip goes to, picked up or with the new layer over it
  names?: boolean // white tiles carry their name where it fits
}
type Pick = { id: string; color: ColorId | 'none'; layer: boolean; label?: string } // layer: the new one shows, in this colour; none: no group is chosen
export type View = Size & { r: number; pad: Insets } // r: tile radius in px at zoom 1

/** White toys for tiles not visited yet; the palm stands on islands. */
export const GHOSTS = ['ghost-0', 'ghost-1', 'ghost-2', 'ghost-3', 'ghost-4', 'ghost-palm'] as const
export type ToyId = LandmarkId | (typeof GHOSTS)[number]
export type Toys = Map<ToyId, ImageBitmap> // a missing toy is left out, its tile is still drawn
/** The box of every toy file, from scripts/export_landmarks.py. foot: from the standing point down to the bottom edge. */
export const TOY = { width: 64, height: 68, foot: 20, scale: 1.12 / 34 } // scale: tile radii per unit

/** A tile that is moving. Heights in tile radii, sizes as a share of the full one. */
export type Act = {
  state?: TileState // drawn instead of the one in the scene; undefined: a white tile
  height: number
  parts?: number[] // how much of each layer is there
  white?: number // how far its colours have faded to white
  width?: number
  toy?: number // below 0: that of a white tile
  pin?: number
}
/** Everything that moves in one frame. A tile that is not in here rests as the scene says. */
export type Acts = { tiles: Map<string, Act>; drop?: { id: string; color: ColorId; ms: number; pose: Pose } }
export const STILL: Acts = { tiles: new Map() }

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

// from add_place() and rising() in design/source/c_b2.py
const PICKED = 0.95 // how far a tile is picked up
const NEW = { gap: 0.42, height: 0.3 } // of the new layer over its stack

/** Height of the top face of a tile at rest, in tile radii. */
function topOf({ tiles, pick }: Scene, id: string) {
  const height = tileHeight(tiles[id]?.layers.length ?? 0, 1)
  return pick?.id === id ? height + (pick.layer ? NEW.gap + NEW.height : PICKED) : height
}

/** How far everything drawn on a tile reaches above its centre, in tile radii. */
export const tileRise = (scene: Scene, id: string) => (scene.lifted ? HALF : topOf(scene, id) + TOY_TOP)

/** Every tile where drawMap puts it. */
export function placeTiles(scene: Scene, cam: Camera, view: View, acts = STILL): Placed[] {
  const r = view.r * cam.zoom, o = worldOrigin(cam, view)
  return TILES.map(t => ({
    id: t.id,
    center: { x: o.x + t.pos.x * r, y: o.y + t.pos.y * r },
    height: (acts.tiles.get(t.id)?.height ?? topOf(scene, t.id)) * r,
  }))
}

// ---------- colours, from COL and tile() in design/source/c_b.py
const SEA = '#2444c4', DEEP = '#2a4bcd', SHALLOW = '#3a60e2', SHADOW = '#18309a', INK = '#101a4d'

export function mix(a: string, b: string, t: number): string {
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
  // light enough for dark words, and apart from the others and the water also to colour-blind eyes: see colors.test.ts
  orange: palette('#f69351', '#ffb685', '#e57a35', '#c9611f', '#9c440f'),
  purple: palette('#b899ff', '#d9c9ff', '#a98af0', '#a380dc', '#9c7ac0'),
  sky: palette('#a4d1ff', '#d0e7ff', '#7db8f5', '#5c9fe3', '#3f8ccf'),
}

const FADES = 16
const fades = new Map<string, ReturnType<typeof palette>>()
/** A colour on its way to those of a white tile. */
function faded(id: ColorId, white: number) {
  const step = Math.round(white * FADES), key = `${id}${step}`
  let c = fades.get(key)
  if (!c) {
    const from = COLORS[id], to = COLORS.none, t = step / FADES
    fades.set(key, (c = palette(mix(from.top, to.top, t), mix(from.rim, to.rim, t), ...from.sides.map((s, i) => mix(s, to.sides[i], t)))))
  }
  return c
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

type Look = { tile: Tile; state?: TileState; layers: ColorId[]; height: number; shadeN: boolean; shadeNW: boolean; key: string; toy: ToyId | null }
const keyOf = (tile: Tile, layers: ColorId[], shadeN: boolean, shadeNW: boolean) => `${tile.cell ? '' : 'i'}${+shadeN}${+shadeNW}${layers}`
let looksOf: Scene['tiles'] | null = null
let looks: Look[] = []

function lookUp(tiles: Scene['tiles']): Look[] {
  if (tiles === looksOf) return looks
  const heightOf = (id?: string) => tileHeight((id && tiles[id]?.layers.length) || 0, 1)
  looksOf = tiles
  const last = looks
  looks = NORTH_TO_SOUTH.map(({ tile, n, nw }) => {
    const state = tiles[tile.id] as TileState | undefined
    const layers = state?.layers ?? []
    const height = heightOf(tile.id), shadeN = heightOf(n) > height, shadeNW = heightOf(nw) > height
    const toy = layers.length ? state!.landmark : ghostOf(tile)
    return { tile, state, layers, height, shadeN, shadeNW, toy, key: keyOf(tile, layers, shadeN, shadeNW) }
  })
  const used = new Set<string | null>([...last, ...looks].flatMap(l => [l.key, l.toy])) // the last ones too: a group switched off mostly comes back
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
function paintTile(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, r: number, px: number, { parts, white, width = 1 }: Partial<Act> = {}) {
  const rr = r * faceRadius(look.tile) * width, h = look.height * r
  const layers = look.layers.length ? look.layers : ['none' as const]
  const colors = layers.map(g => (white && g !== 'none' ? faded(g, white) : COLORS[g]))
  const step = h / layers.length
  const sum = parts?.reduce((a, b) => a + b, 0) ?? layers.length
  const floor = [0] // of each layer, then the top
  layers.forEach((_, n) => floor.push(floor[n] + (h * (parts?.[n] ?? 1)) / sum))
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
  const plain = white !== undefined && r < 40 // dozens may sink at once: nobody sees the finest lines then, and they cost half the time
  colors.forEach((c, n) => SIDES.forEach((s, i) => band(s, floor[n], floor[n + 1], c.sides[i], !plain)))
  colors.forEach((c, n) => {
    if (!n) return
    const below = colors[n - 1], z = floor[n]
    SIDES.forEach((s, i) => {
      band(s, z, z + groove, c.groove, false)
      if (!plain) band(s, z - groove, z, below.edge[i], false)
    })
  })
  const c = colors[colors.length - 1], top = y - h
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

/** x, y: where it stands. size: of the toy for tile radius r. */
function drawToy(ctx: CanvasRenderingContext2D, id: ToyId, toy: ImageBitmap, x: number, y: number, r: number, dpr: number, size = 1) {
  const box = (r: number) => {
    const k = TOY.scale * r
    return { width: TOY.width * k, height: TOY.height * k, x: (TOY.width / 2) * k, y: (TOY.height - TOY.foot) * k }
  }
  const paint = () => { const b = box(r * size); ctx.drawImage(toy, x - b.x, y - b.y, b.width, b.height) }
  const R = imageRadius(r * dpr), small = box(R)
  if (small.width >= toy.width) return paint()
  // shrunk once with good filtering: a plain drawImage from far larger pixels flickers while the map moves
  drawCached(ctx, id, x, y, r * size, R, () => {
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
    width: (text ? ctx.measureText(text).width : 0) + space,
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

/** How much lower than at rest the tag of a tile is, in tile radii: it stands on a moving tile. null: it is not there. */
function sag(id: string, scene: Scene, acts: Acts): number | null {
  const act = acts.tiles.get(id)
  if (!act) return 0
  return act.pin === undefined || act.pin === 1 ? topOf(scene, id) - act.height : null
}

/** The tile a tap at p means: a label, pin or count as last drawn, else the tile itself. acts: as last drawn too. */
export function tileAt(scene: Scene, p: Point, cam: Camera, view: View, acts = STILL): string | null {
  const o = worldOrigin(cam, view), r = view.r * cam.zoom
  const hit = (b: Box, down: number) => {
    const at = { x: p.x - o.x, y: p.y - o.y - down * r }
    return contains(b, at) || (b.pin && onPin(b.pin, at))
  }
  if (scene.pick && pickTag && hit(pickTag, 0)) return pickTag.id
  const tag = layout?.boxes.find(b => {
    const down = sag(b.id, scene, acts)
    return down !== null && hit(b, down)
  })
  return tag?.id ?? hitTest(p, placeTiles(scene, cam, view, acts), r)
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
let pinPaths: { body: Path2D; shade: Path2D } | null = null, meeplePath: Path2D | null = null
function drawPin(ctx: CanvasRenderingContext2D, color: ColorId | 'none', x: number, y: number, scale: number) {
  pinPaths ??= {
    body: new Path2D('M0 0C-4 -12 -17 -19 -17 -32A17 17 0 1 1 17 -32C17 -19 4 -12 0 0Z'),
    shade: new Path2D('M5 -48.3A17 17 0 0 1 17 -32C17 -19 4 -12 0 0C6 -16 12 -22 11 -33C10.4 -42 8 -46 5 -48.3Z'),
  }
  const c = COLORS[color]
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
  ctx.fill(meeplePath ??= new Path2D(MEEPLE))
  ctx.restore()
}

/** A playing piece standing at x, y. */
function drawMeeple(ctx: CanvasRenderingContext2D, color: ColorId, x: number, y: number, width: number, height: number) {
  const body = (meeplePath ??= new Path2D(MEEPLE))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width, height)
  ctx.translate(0.1, -0.02)
  ctx.fillStyle = COLORS[color].sides[2]
  ctx.fill(body)
  ctx.translate(-0.1, 0.02)
  ctx.fillStyle = COLORS[color].top
  ctx.fill(body)
  ctx.restore()
}

/** Strokes from pairs of points, in tile radii around x, y. */
function drawLines(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lines: number[][], color: string, width: number, dash: number[] = []) {
  ctx.beginPath()
  for (const [x1, y1, x2, y2] of lines) {
    ctx.moveTo(x + x1 * r, y + y1 * r)
    ctx.lineTo(x + x2 * r, y + y2 * r)
  }
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.setLineDash(dash)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.lineCap = 'butt'
}

// ---------- the drop, from motion() in design/source/c_b.py. Lengths in tile radii
const CONFETTI: [x: number, y: number, turn: number, color: ColorId][] = [
  [-1.2, -0.55, 0.3, 'family'], [1.15, -0.65, 0.9, 'friends'], [-0.9, -1.15, 1.2, 'solo'],
  [0.95, -1.2, 0.2, 'family'], [-0.6, -1.55, 0.6, 'friends'], [1.45, -0.2, 0, 'solo'],
]
const bothSides = (...lines: number[][]) => lines.flatMap(([a, b, c, d]) => [[a, b, c, d], [-a, b, -c, d]])
const HANGING = [[-0.17, -0.3, -0.17, -0.13], [0.17, -0.3, 0.17, -0.13], [0, -0.35, 0, -0.18]]
const IMPACT = bothSides([0.63, -0.18, 0.85, -0.35], [0.69, -0.02, 0.94, -0.06], [0.44, -0.37, 0.57, -0.57])
const RISE = bothSides([1.15, 0.1, 1.15, 0.5], [1.3, 0.33, 1.3, 0.74])

/** What flies around the tile x, y (its top face) while a trip lands on it. */
function drawDrop(ctx: CanvasRenderingContext2D, { color, ms, pose }: NonNullable<Acts['drop']>, x: number, y: number, r: number) {
  const { meepleY, squash } = pose, thick = Math.max(1.5, 0.05 * r)
  const fade = (from: number, peak: number, to: number) => Math.max(0, Math.min((ms - from) / (peak - from), (to - ms) / (to - peak), 1))
  const strokes = (lines: number[][], color: string, alpha: number) => {
    if (!alpha) return
    ctx.globalAlpha = alpha
    drawLines(ctx, x, y, r, lines, color, thick)
  }
  strokes(HANGING, '#8f9dd2', fade(-1, 0, 120))
  strokes(IMPACT, INK, fade(160, 190, 290))
  strokes(RISE, COLORS[color].sides[2], fade(270, 380, 520))
  if (meepleY !== null) {
    const falling = ms < 170 ? meepleY : 0, size = 0.68 * r, wide = squash > 1 ? 1 + 6.4 * (squash - 1) : 1 + 2.3 * (squash - 1)
    for (const [up, alpha] of [[0.5, 0.18], [0.27, 0.35]]) { // where it was a moment ago
      if (falling < 0.2) break
      ctx.globalAlpha = alpha
      drawMeeple(ctx, color, x - up * 0.55 * r, y - (meepleY + up) * r, size, size)
    }
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, ms - 420) / 140)
    drawMeeple(ctx, color, x, y - (meepleY - 0.05) * r, size * wide, size / wide)
  }
  const spread = 1 - (1 - Math.max(0, Math.min(1, (ms - 230) / 300))) ** 2, paper = 0.075 * r
  ctx.globalAlpha = fade(230, 260, 790)
  for (const [dx, dy, turn, paperColor] of CONFETTI) {
    ctx.save()
    ctx.translate(x + dx * spread * r, y + (dy * spread + (Math.max(0, ms - 400) / 400) ** 2 * 0.5) * r)
    ctx.rotate(turn + ms / 160)
    ctx.fillStyle = COLORS[paperColor].top
    ctx.fillRect(-paper, -0.7 * paper, 2 * paper, 1.4 * paper)
    ctx.restore()
  }
  ctx.globalAlpha = 1
}

// ---------- the tile a new trip goes to
let pickTag: Box | null = null // as drawn last, relative to worldOrigin
const EDGES = [[-1, 0], [1, 0], [-0.5, HALF], [0.5, HALF]] // corners of a hexagon seen from the front
const rods = (from: number, to: number) => EDGES.map(([x, y]) => [x * GRID_FACE, y * GRID_FACE - from, x * GRID_FACE, y * GRID_FACE - to])

function drawPick(ctx: CanvasRenderingContext2D, look: Look, pick: Pick, x: number, y: number, r: number, dpr: number, toys: Toys) {
  const face = r * faceRadius(look.tile), top = pick.layer ? look.height + NEW.gap + NEW.height : look.height + PICKED
  if (pick.layer) {
    drawTile(ctx, look, x, y, r, dpr)
    fillHexagon(ctx, x, y - look.height * r, 0.8 * face, COLORS[look.layers.at(-1) ?? 'none'].sides[1])
    drawLines(ctx, x, y, r, rods(look.height + 0.04, look.height + NEW.gap), INK, 2.2, [1, 6])
    paintTile(ctx, { ...look, layers: pick.color === 'none' ? [] : [pick.color], height: NEW.height, shadeN: false, shadeNW: false }, x, y - (look.height + NEW.gap) * r, r, 1)
  } else {
    fillHexagon(ctx, x, y, face, '#8f9fdc')
    fillHexagon(ctx, x, y, 0.72 * face, '#5f73c4')
    drawLines(ctx, x, y, r, rods(0.05, PICKED - 0.1), '#ffffff', 2, [1, 6])
    drawTile(ctx, { ...look, key: keyOf(look.tile, look.layers, false, false), shadeN: false, shadeNW: false }, x, y - PICKED * r, r, dpr)
  }
  drawRim(ctx, look, x, y - top * r, r)
  const id = pick.layer ? look.tile.landmark : look.toy, toy = id && toys.get(id)
  if (toy) drawToy(ctx, id!, toy, x, y - top * r, r, dpr)
}

/** Names the picked tile, on the side with room for it. */
function drawPickTag(ctx: CanvasRenderingContext2D, scene: Scene, pick: Pick, o: Point, r: number, view: View) {
  const { pos } = TILES.find(t => t.id === pick.id)!, text = pick.label!
  const width = ctx.measureText(text).width + 18, scale = 0.8, half = PIN.half * scale + 2
  const x = pos.x * r, y = (pos.y - topOf(scene, pick.id)) * r
  const side = o.x + x + 0.56 * r + half + width > view.width - 8 ? -1 : 1
  const pin = { x: x + side * 0.56 * r, y, scale }
  pickTag = { id: pick.id, text, x: side > 0 ? pin.x + half : pin.x - half - width, y: y - PIN.head * scale - LABEL.height / 2, width, height: LABEL.height, pin }
  drawPin(ctx, pick.color, o.x + pin.x, o.y + pin.y, scale)
  drawTag(ctx, pickTag, o.x + pickTag.x, o.y + pickTag.y)
}

function drawRim(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, r: number) {
  ctx.beginPath()
  hexagon(ctx, x, y, r * faceRadius(look.tile))
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = Math.max(2, r * 0.09)
  ctx.lineJoin = 'round'
  ctx.stroke()
}

const nameWidths = new Map<string, number>()
/** Writes the name of a white tile on its face. false: it does not fit. */
function drawName(ctx: CanvasRenderingContext2D, { tile }: Look, x: number, y: number, r: number): boolean {
  let width = nameWidths.get(tile.id)
  if (width === undefined) nameWidths.set(tile.id, (width = ctx.measureText(placeName(tile.id)).width))
  if (r < 28 || width > 1.8 * r) return false // on smaller tiles they run into each other
  ctx.fillStyle = INK
  ctx.fillText(placeName(tile.id), x, y + 5)
  return true
}

const NO_TOYS: Toys = new Map()

/** Draws one frame. ctx must be scaled so that 1 unit = 1 CSS px. Returns true when another frame is needed because images are still being sharpened after a zoom. */
export function drawMap(ctx: CanvasRenderingContext2D, scene: Scene, cam: Camera, view: View, acts = STILL, toys: Toys = NO_TOYS): boolean {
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
  pickTag = null
  for (const look of all) {
    const { id } = look.tile, x = o.x + look.tile.pos.x * r, y = o.y + look.tile.pos.y * r
    const act = acts.tiles.get(id), height = act?.height ?? topOf(scene, id)
    if (x < -r || x > view.width + r || y < -HALF * r || y > view.height + (TOY_TOP + height) * r) continue
    if (scene.lifted && id === scene.selected) { // from province() in design/source/c_b2.py
      fillHexagon(ctx, x, y, r * GRID_FACE, '#8f9fdc') // on islands too: as wide as the layers shown above it
      fillHexagon(ctx, x, y + 0.05 * r, 0.86 * r * GRID_FACE, '#6d80cf')
      continue
    }
    if (act) {
      drawActing(ctx, look, act, x, y, r, dpr, toys)
      continue
    }
    if (scene.pick?.id === id) {
      drawPick(ctx, look, scene.pick, x, y, r, dpr, toys)
      continue
    }
    drawTile(ctx, look, x, y, r, dpr)
    if (id === scene.selected) drawRim(ctx, look, x, y - height * r, r)
    if (scene.names && fontReady && !look.state && drawName(ctx, look, x, y - height * r, r)) continue
    const toy = look.toy && toys.get(look.toy)
    if (toy) drawToy(ctx, look.toy!, toy, x, y - height * r, r, dpr)
  }
  if (fontReady) {
    const screen = { x: -o.x, y: -o.y, width: view.width, height: view.height }
    for (const b of tags(ctx, all, scene.selected, cam.zoom, view)) {
      if (!areas(b).some(a => cross(a, screen))) continue
      const landing = acts.tiles.get(b.id)?.pin ?? 1 // the pin comes down with its label
      if (!landing) continue
      const down = (sag(b.id, scene, acts) ?? landing - 1) * r
      ctx.globalAlpha = landing
      if (b.pin) drawPin(ctx, scene.tiles[b.id].layers.at(-1)!, o.x + b.pin.x, o.y + b.pin.y + down, b.pin.scale)
      drawTag(ctx, b, o.x + b.x, o.y + b.y + down)
      ctx.globalAlpha = 1
    }
    if (scene.pick?.label) drawPickTag(ctx, scene, scene.pick, o, r, view)
  }
  if (acts.drop) {
    const { pos } = TILES.find(t => t.id === acts.drop!.id)!
    drawDrop(ctx, acts.drop, o.x + pos.x * r, o.y + (pos.y - acts.tiles.get(acts.drop.id)!.height) * r, r)
  }
  return outdated
}

function drawActing(ctx: CanvasRenderingContext2D, look: Look, act: Act, x: number, y: number, r: number, dpr: number, toys: Toys) {
  const { state, height, toy: size = 1 } = act
  paintTile(ctx, { ...look, layers: state?.layers ?? [], height }, x, y, r, 1, act)
  const id = state && size > 0 ? state.landmark : ghostOf(look.tile), toy = id && toys.get(id)
  if (toy && size) drawToy(ctx, id!, toy, x, y - height * r, r, dpr, Math.abs(size))
}
