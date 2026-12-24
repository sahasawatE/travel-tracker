import { type LandmarkId, type Tile, TILES } from '../data/provinces.ts'
import { type Camera, type Insets, type Rect, type Size, worldOrigin } from './camera.ts'
import { hexCorners, hitTest, type Placed, type Point, TILT } from './geometry.ts'

export type GroupId = 'friends' | 'family' | 'solo'
export type TileState = { layers: GroupId[]; count: number; landmark: LandmarkId | null; label?: string }
export type Scene = { tiles: Record<string, TileState>; selected: string | null }
export type View = Size & { r: number; pad: Insets } // r: tile radius in px at zoom 1

const MAX_LAYERS = 5
const HALF = (Math.sqrt(3) / 2) * TILT // centre to top or bottom edge of a hexagon at r = 1
const LABEL = { size: 13, height: 25, font: '600 13px "IBM Plex Sans Thai", sans-serif' }
const SPRITE_MAX_R = 180 // device px; beyond this only a few tiles are on screen and cached images would eat memory

/** On-screen height of a tile. The only height formula: drawing, taps and bounds all use it. */
export const tileHeight = (layers: number, r: number) => r * (0.3 + 0.34 * Math.min(layers, MAX_LAYERS))

/** World rect of the whole map for tile radius r, with room for the tallest stack anywhere. */
export function mapBounds(r: number): Rect {
  const xs = TILES.map(t => t.pos.x * r), ys = TILES.map(t => t.pos.y * r)
  return {
    left: Math.min(...xs) - r,
    right: Math.max(...xs) + r,
    top: Math.min(...ys) - HALF * r - tileHeight(MAX_LAYERS, r),
    bottom: Math.max(...ys) + HALF * r,
  }
}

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
const COLORS = {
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

type Look = { tile: Tile; state?: TileState; layers: GroupId[]; height: number; shadeN: boolean; shadeNW: boolean; key: string }
let looksOf: Scene['tiles'] | null = null
let looks: Look[] = []

function lookUp(tiles: Scene['tiles']): Look[] {
  if (tiles === looksOf) return looks
  const heightOf = (id?: string) => tileHeight((id && tiles[id]?.layers.length) || 0, 1)
  looksOf = tiles
  return looks = NORTH_TO_SOUTH.map(({ tile, n, nw }) => {
    const state = tiles[tile.id] as TileState | undefined
    const layers = state?.layers ?? []
    const height = heightOf(tile.id), shadeN = heightOf(n) > height, shadeNW = heightOf(nw) > height
    return { tile, state, layers, height, shadeN, shadeNW, key: `${tile.cell ? '' : 'i'}${+shadeN}${+shadeNW}${layers}` }
  })
}

// ---------- one tile
const CORNERS = hexCorners({ x: 0, y: 0 }, 1)
const SIDES = [[2, 3], [1, 2], [0, 1]] // left, front, right
const faceRadius = (t: Tile) => (t.cell ? 0.965 : 0.9)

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
type Sprite = { image: HTMLCanvasElement; x: number; y: number } // x, y: ground centre inside the image
const sprites = new Map<string, Sprite>()
let spriteR = 0
let sea: { r: number; image: HTMLCanvasElement } | null = null

// Next half power of two, so a pinch redraws the images a few times instead of every frame and only ever shrinks them.
const imageRadius = (deviceR: number) => 2 ** (Math.ceil(2 * Math.log2(deviceR)) / 2)

function newImage(width: number, height: number) {
  const image = document.createElement('canvas')
  image.width = Math.max(1, Math.round(width))
  image.height = Math.max(1, Math.round(height))
  return { image, ctx: image.getContext('2d')! }
}

function drawSprite(ctx: CanvasRenderingContext2D, look: Look, x: number, y: number, r: number, dpr: number) {
  const R = imageRadius(r * dpr)
  if (R !== spriteR) sprites.clear()
  spriteR = R
  let s = sprites.get(look.key)
  if (!s) {
    const pad = 2, cx = R + pad, cy = pad + (HALF + look.height) * R
    const { image, ctx: c } = newImage(2 * cx, cy + HALF * R + pad)
    paintTile(c, look, cx, cy, R, dpr)
    sprites.set(look.key, (s = { image, x: cx, y: cy }))
  }
  const k = r / R
  ctx.drawImage(s.image, x - s.x * k, y - s.y * k, s.image.width * k, s.image.height * k)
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

// ---------- labels
type Spot = { id: string; text: string; x: number; y: number; foot: number; width: number } // x, y: centre of the top face; foot: from there down to the ground edge
type Obstacle = Point & { foot: number; weight: number } // a tile, placed like a Spot, and how bad it is to cover it
type Box = { id: string; text: string; x: number; y: number; width: number; height: number }

const cross = (a: Box, b: Omit<Box, 'id' | 'text'>) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const EVERYWHERE: Rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity }

/** Picks the side of each tile where its label hides least, nearest tile first. A label with no free side inside room is left out. */
export function labelBoxes(spots: Spot[], r: number, tiles: Obstacle[], taken: Box[] = [], room = EVERYWHERE): Box[] {
  const placed: Box[] = []
  for (const { id, text, x, y, foot, width } of [...spots].sort((a, b) => b.y + b.foot - a.y - a.foot)) {
    const cost = (b: Box) => tiles.reduce((sum, t) => sum + ((t.x !== x || t.y !== y)
      && cross(b, { x: t.x - 0.7 * r, y: t.y - HALF * r, width: 1.4 * r, height: HALF * r + t.foot }) ? t.weight : 0), 0)
    const { height } = LABEL, beside = r + 4, middle = y - height / 2
    const centred = Math.max(room.left, Math.min(x - width / 2, room.right - width))
    const best = [
      { x: x + beside, y: middle },
      { x: x - beside - width, y: middle },
      { x: centred, y: y + foot + 2 },
      { x: centred, y: y - HALF * r - height - 2 },
    ].map(p => ({ id, text, ...p, width, height }))
      .map((box, i) => ({ box, cost: cost(box) + i })) // i: prefer the earlier side when little is gained
      .filter(({ box: b }) => b.x >= room.left && b.x + width <= room.right && b.y >= room.top && b.y + height <= room.bottom)
      .filter(({ box }) => ![...placed, ...taken].some(p => cross(box, p)))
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
let layout: { looks: Look[]; r: number; free: string; boxes: Box[] } | null = null

/** Trip counts above five and labels, relative to worldOrigin. */
function tags(ctx: CanvasRenderingContext2D, all: Look[], zoom: number, view: View): Box[] {
  const r = view.r * zoom
  const width = view.width - view.pad.left - view.pad.right, height = view.height - view.pad.top - view.pad.bottom
  const free = `${width} ${height}`
  if (layout?.looks === all && layout.r === r && layout.free === free) return layout.boxes
  const spot = (l: Look, text: string, space: number): Spot => ({
    id: l.tile.id, text, x: l.tile.pos.x * r, y: (l.tile.pos.y - l.height) * r, foot: (l.height + HALF) * r,
    width: ctx.measureText(text).width + space,
  })
  // on the left corner of the top face: a landmark stands in the middle, labels go right first
  const badges = all.filter(l => (l.state?.count ?? 0) > MAX_LAYERS).map(l => spot(l, String(l.state!.count), 14))
    .map(({ id, text, x, y, width }) => ({ id, text, x: x - r - width / 2, y: y - 10, width, height: 20 }))
  // what fit leaves free around the middle of the map, growing with the zoom
  const map = mapBounds(r), k = Math.max(1, zoom) / 2
  const x = (map.left + map.right) / 2, y = (map.top + map.bottom) / 2
  const room = { left: x - width * k, right: x + width * k, top: y - height * k, bottom: y + height * k }
  const labels = labelBoxes(all.filter(l => l.state?.label).map(l => spot(l, l.state!.label!, 18)), r,
    all.map(l => ({ ...spot(l, '', 0), weight: l.layers.length ? 10 : 1 })), badges, room)
  layout = { looks: all, r, free, boxes: [...badges, ...labels] }
  return layout.boxes
}

/** The tile a tap at p means: a label or count as last drawn, else the tile itself. */
export function tileAt(scene: Scene, p: Point, cam: Camera, view: View): string | null {
  const o = worldOrigin(cam, view)
  const tag = layout?.boxes.find(b =>
    p.x >= o.x + b.x && p.x <= o.x + b.x + b.width && p.y >= o.y + b.y && p.y <= o.y + b.y + b.height)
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

/** Draws one frame. ctx must be scaled so that 1 unit = 1 CSS px. Returns true when another frame is needed. */
export function drawMap(ctx: CanvasRenderingContext2D, scene: Scene, cam: Camera, view: View, _now: number): boolean {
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
  for (const look of all) {
    const x = o.x + look.tile.pos.x * r, y = o.y + look.tile.pos.y * r
    if (x < -r || x > view.width + r || y < -HALF * r || y > view.height + (HALF + look.height) * r) continue
    if (r * dpr > SPRITE_MAX_R) paintTile(ctx, look, x, y, r, 1)
    else drawSprite(ctx, look, x, y, r, dpr)
    if (look.tile.id === scene.selected) {
      ctx.beginPath()
      hexagon(ctx, x, y - look.height * r, r * faceRadius(look.tile))
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = Math.max(2, r * 0.09)
      ctx.lineJoin = 'round'
      ctx.stroke()
    }
  }
  if (fontReady)
    for (const b of tags(ctx, all, cam.zoom, view)) {
      const x = o.x + b.x, y = o.y + b.y
      if (x < view.width && x + b.width > 0 && y < view.height && y + b.height > 0) drawTag(ctx, b, x, y)
    }
  return false
}
