import { TILES } from '../data/provinces.ts'
import { type Acts, type ColorId, HALF, type Scene, STILL, tileHeight, type TileState } from './render.ts'

/** lift: added to the height, in tile radii. squash: width. landmark, pin: size, 1 = full. meepleY: how far the piece is above the top face, null: gone. */
export type Pose = { lift: number; squash: number; landmark: number; pin: number; meepleY: number | null }
export const DROP_MS = 800, FILTER_MS = 300, OPEN_MS = 400

type Key = [ms: number, value: number]
/** Value at ms, passing softly from key to key. */
function track(ms: number, ...keys: Key[]): number {
  const next = keys.findIndex(([at]) => at > ms)
  if (next < 0) return keys[keys.length - 1][1]
  if (!next) return keys[0][1]
  const [t0, a] = keys[next - 1], [t1, b] = keys[next], t = (ms - t0) / (t1 - t0)
  return a + (b - a) * t * t * (3 - 2 * t)
}

const HIT = 200 // the tile is at its lowest
const TURN = 240 // it takes its new colour as it comes up
const FALL = 170, GONE = 560
const pieceAt = (ms: number) => (ms < FALL ? 0.9 * (1 - (ms / FALL) ** 2) : track(ms, [240, 0], [400, 0.55], [GONE, 0.9]))

/** ring 0: the tile of the new trip, 1: the tiles around it. */
export function dropPose(ms: number, ring: 0 | 1): Pose {
  if (ring) return { lift: track(ms, [150, 0], [230, -0.1], [400, 0.14], [560, -0.05], [DROP_MS, 0]), squash: 1, landmark: 1, pin: 1, meepleY: null }
  return {
    lift: track(ms, [130, 0], [HIT, -0.2], [400, 0.5], [560, -0.08], [690, 0.04], [DROP_MS, 0]),
    squash: track(ms, [130, 1], [HIT, 1.05], [400, 0.93], [560, 1.03], [DROP_MS, 1]),
    landmark: track(ms, [0, 1], [150, 0], [400, 0], [620, 1.15], [720, 0.95], [DROP_MS, 1]),
    pin: track(ms, [540, 0], [740, 1]),
    meepleY: ms < GONE ? pieceAt(ms) : null,
  }
}

/** Time into a movement, from 0 to total. */
export const settle = (reduced: boolean, ms: number, total: number) => (reduced ? total : Math.max(0, Math.min(ms, total)))

// ---------- what moves on the map now
type Tiles = Scene['tiles']
/** from: the tile without the new trip. */
export type Drop = { id: string; color: ColorId; from?: TileState }
type Shift = { full: TileState; less?: TileState; from: number; to: number; start: number }

const rest = (state?: TileState) => tileHeight(state?.layers.length ?? 0, 1)
function around(id: string): string[] {
  const { pos } = TILES.find(t => t.id === id)!
  return TILES.filter(t => t.id !== id && Math.abs(t.pos.x - pos.x) < 1.6 && Math.abs(t.pos.y - pos.y) < 2.1 * HALF).map(t => t.id)
}

/** Which layers of a stack are still there when only less is left. From the top, where nothing is cut off: two groups may share a colour. */
function staying(layers: ColorId[], less: ColorId[]): boolean[] {
  let left = less.length
  return [...layers].reverse().map(c => c === less[left - 1] && left-- > 0).reverse()
}

/** Runs the movements of the tiles. Each new one takes over from where the last one is. */
export function createStage() {
  const shifts = new Map<string, Shift>()
  let tiles: Tiles = {}
  let drop: (Drop & { ring: string[]; start: number }) | null = null
  let acts = STILL

  function step(now: number, reduced: boolean, hold = false): boolean {
    const next: Acts = { tiles: new Map() }
    for (const [id, s] of shifts) {
      s.start ||= now
      const ms = settle(reduced, now - s.start, FILTER_MS)
      if (ms === FILTER_MS) {
        shifts.delete(id)
        continue
      }
      const height = track(ms, [0, s.from], [FILTER_MS, s.to]), low = rest(s.less), high = rest(s.full)
      const there = high > low ? Math.max(0, Math.min(1, (height - low) / (high - low))) : 1 // how much of what goes or comes is up
      const { layers } = s.full
      next.tiles.set(id, s.less
        ? { state: s.full, height, white: 0, parts: staying(layers, s.less.layers).map(stays => (stays ? 1 : there)) }
        : { state: s.full, height, white: 1 - there, toy: 2 * there - 1 })
    }
    if (drop && reduced) drop = null
    if (drop && (drop.start || !hold)) {
      const { id, color, from, ring } = drop, to = tiles[id] as TileState | undefined
      drop.start ||= now
      const ms = settle(reduced, now - drop.start, DROP_MS)
      if (ms === DROP_MS) drop = null
      else {
        const pose = dropPose(ms, 0), ripple = dropPose(ms, 1).lift
        const height = track(ms, [HIT, rest(from)], [400, rest(to)]) + pose.lift
        next.drop = { id, color, ms, pose }
        next.tiles.set(id, { state: ms < TURN ? from : to, height, width: pose.squash, toy: pose.landmark, pin: pose.pin })
        ring.forEach((n, i) => {
          const act = next.tiles.get(n), state = act?.state ?? tiles[n]
          next.tiles.set(n, { ...act, state, height: (act?.height ?? rest(state)) + ripple * (i % 2 ? 0.6 : 1) })
        })
      }
    } else if (drop) { // the stack as it was, while the camera is on its way
      next.tiles.set(drop.id, { state: drop.from, height: rest(drop.from), pin: 0, ...next.tiles.get(drop.id) })
    }
    acts = next
    return shifts.size > 0 || !!drop
  }

  return {
    /** As drawn last. */
    get acts() {
      return acts
    },
    /** The tiles are others now: they rise or sink to their new height. fall: a trip was added. */
    change(before: Tiles, after: Tiles, fall?: Drop) {
      tiles = after
      if (fall) drop = { ...fall, ring: around(fall.id), start: 0 }
      for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const a = before[id] as TileState | undefined, b = id === fall?.id ? fall.from : after[id]
        if (`${a?.layers}` === `${b?.layers}`) continue
        if (!fall) drop = null
        const [full, less] = rest(b) >= rest(a) ? [b, a] : [a, b]
        const from = acts.tiles.get(id)?.height ?? rest(a), to = rest(b)
        shifts.delete(id)
        if (full && from !== to) shifts.set(id, { full, less, from, to, start: 0 })
      }
    },
    /** Everything to its end. */
    end() {
      shifts.clear()
      drop = null
    },
    step,
  }
}
