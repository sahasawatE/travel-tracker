import { LOCAL_GROUPS } from '../data/groups.ts'
import { TILES } from '../data/provinces.ts'
import { SAMPLE } from '../data/sample.ts'
import { buildScene, type Trip } from '../data/trips.ts'
import { type Camera, fit, MAX_ZOOM, MIN_ZOOM } from './camera.ts'
import { drawMap, loadLabelFont, mapBounds, type Scene, STILL, type Toys, type View } from './render.ts'
import { createStage, DROP_MS, FILTER_MS } from './motion.ts'
import { loadSprites } from './sprites.ts'

const IDLE_MS = 500, RUN_MS = 2500, LIMIT_MS = 17

/** Every tile visited one to nine times. Not the worst case: only 21 of the 79 look different, and tiles that look alike share one image. */
const everywhere: Trip[] = TILES.flatMap((t, i) => Array.from({ length: 1 + (i * 5) % 9 }, (_, n) => ({
  id: `${t.id}-${n}`, title: '', tileId: t.id, group: LOCAL_GROUPS[(i + n * (1 + i % 3)) % 3].id,
  start: `2025-01-${10 + n}`, end: `2025-01-${10 + n}`, people: [], stops: [], note: '',
})))

/** The same movements every time; t runs from 0 to 1. */
function pan(t: number, home: Camera, view: View): Camera {
  const zoom = t < 0.5 ? 1 : 2.5, a = 4 * Math.PI * t // the whole map, then closer up
  return { x: home.x + 0.3 * view.width * Math.sin(a), y: home.y + 0.3 * view.height * Math.sin(a / 2), zoom }
}
function pinch(t: number, home: Camera): Camera {
  return { ...home, zoom: MIN_ZOOM * (MAX_ZOOM / MIN_ZOOM) ** (1 - Math.abs(2 * t - 1)) }
}
const rest = (_t: number, home: Camera) => home

type Change = { visible: Set<string>; lands?: string } // lands: the tile a trip is added to
const ALL = new Set(LOCAL_GROUPS.map(g => g.id))
/** One group off, all on, the next one off. */
const filter = (n: number): Change => ({ visible: n % 2 ? ALL : new Set([...ALL].filter((_, i) => i !== (n / 2) % 3)) })
const add = (n: number): Change => ({ visible: ALL, lands: TILES[(n * 13) % TILES.length].id })

type Run = { name: string; trips: Trip[]; move: typeof pan; change?: (n: number) => Change; every?: number; names?: boolean }
const RUNS: Run[] = [
  { name: 'ตัวอย่าง เลื่อน', trips: SAMPLE, move: pan },
  { name: 'ตัวอย่าง ซูม', trips: SAMPLE, move: pinch },
  { name: 'ครบทุกที่ เลื่อน', trips: everywhere, move: pan },
  { name: 'ครบทุกที่ ซูม', trips: everywhere, move: pinch },
  { name: 'ชื่อจังหวัด เลื่อน', trips: [], move: pan, names: true },
  { name: 'สลับกลุ่ม', trips: everywhere, move: rest, change: filter, every: FILTER_MS },
  { name: 'เพิ่มทริป', trips: everywhere, move: rest, change: add, every: DROP_MS },
]

const nextFrame = () => new Promise<number>(requestAnimationFrame)
function percentile(values: number[], p: number) {
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
}

type Measured = { idle: number[]; runs: { frames: number[] }[]; hidden: boolean } // frame times in ms; idle: with nothing to draw
type Verdict = { kind: 'pass' | 'fail' | 'interrupted' | 'limited'; limit: number }

export function verdict({ idle, runs, hidden }: Measured): Verdict {
  const frames = runs.flatMap(run => run.frames)
  // Safari reads its clock in whole ms, so an even 16.7 ms shows as 16, 17 or 18. A dropped frame is 33.
  const limit = LIMIT_MS + ([...idle, ...frames].every(Number.isInteger) ? 1 : 0)
  if (hidden || [...idle, ...frames].some(ms => ms > 1000)) return { kind: 'interrupted', limit }
  if (percentile(idle, 0.5) > 25) return { kind: 'limited', limit }
  return { kind: runs.every(run => percentile(run.frames, 0.95) <= limit) ? 'pass' : 'fail', limit }
}

/** Moves the map by itself for a quarter of a minute, then shows how long the frames took. Opened with /?perf. */
export async function runPerf(root: HTMLElement) {
  root.innerHTML = '<div class="map"><canvas></canvas></div><div role="status" style="position:fixed;inset:16px 16px auto;'
    + 'box-sizing:border-box;max-width:420px;padding:16px;border-radius:14px;background:#fff;font-size:15px;line-height:1.6"></div>'
  const canvas = root.querySelector('canvas')!, status = root.querySelector<HTMLElement>('[role=status]')!
  const say = (html: string) => { status.innerHTML = html }
  const title = (text: string, color: string) => `<h1 style="margin:0;font-size:22px;color:${color}">${text}</h1>`
  const askAgain = (heading: string, why: string) => {
    say(`${title(heading, '#101a4d')}${why}
      <button type="button" style="display:block;width:100%;min-height:48px;margin-top:12px;border:0;border-radius:12px;background:#2444c4;color:#fff;font:700 17px 'IBM Plex Sans Thai',sans-serif">วัดใหม่</button>`)
    status.querySelector('button')!.onclick = () => location.reload()
  }
  say('กำลังโหลด')
  const dpr = Math.min(devicePixelRatio, 2), pad = { top: 16, right: 16, bottom: 16, left: 16 }
  const size = { width: canvas.clientWidth, height: canvas.clientHeight }
  const r = fit(size, mapBounds(1), pad).zoom, view: View = { ...size, r, pad }, home = fit(size, mapBounds(r), pad)
  const toys: Toys = new Map()
  await Promise.all([loadSprites(r, dpr, (id, toy) => toys.set(id, toy)), loadLabelFont()])
  canvas.width = Math.round(size.width * dpr)
  canvas.height = Math.round(size.height * dpr)
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  let hidden = document.hidden
  document.addEventListener('visibilitychange', () => { hidden ||= document.hidden })
  /** Frame times over a while, with draw called in every frame. */
  async function time(duration: number, draw?: (t: number, now: number) => void) {
    const frames: number[] = [], start = await nextFrame()
    for (let last = start, now; last - start < duration && !hidden; last = now) {
      draw?.((last - start) / duration, last)
      now = await nextFrame()
      frames.push(now - last)
    }
    return frames
  }

  say('กำลังเตรียมวัด')
  drawMap(ctx, { tiles: buildScene(SAMPLE, ALL, LOCAL_GROUPS), selected: 'TH-50' }, home, view, STILL, toys) // a picture to look at, then nothing more to draw
  const idle = await time(IDLE_MS)
  const runs: { name: string; frames: number[]; draws: number[] }[] = []
  for (const { name, trips, move, change, every, names } of RUNS) {
    if (['interrupted', 'limited'].includes(verdict({ idle, runs, hidden }).kind)) break
    say(`กำลังวัด ${runs.length + 1} จาก ${RUNS.length}`)
    let scene: Scene = { tiles: buildScene(trips, ALL, LOCAL_GROUPS), selected: 'TH-50', names }, changes = 0
    const stage = createStage()
    const draw = (t: number, now: number) => {
      stage.step(now, false)
      return drawMap(ctx, scene, move(t, home, view), view, stage.acts, toys)
    }
    while (draw(0, await nextFrame())); // start from a map at rest
    const draws: number[] = []
    const frames = await time(RUN_MS, (t, now) => {
      if (change && t * RUN_MS >= changes * every!) {
        const { visible, lands } = change(changes++), before = scene.tiles
        scene = { ...scene, tiles: buildScene(trips, visible, LOCAL_GROUPS) }
        const from = lands && { ...before[lands], layers: before[lands].layers.slice(0, -1) }
        stage.change(before, scene.tiles, from ? { id: lands, color: 'friends', from } : undefined)
      }
      const before = performance.now()
      draw(t, now)
      draws.push(performance.now() - before)
    })
    runs.push({ name, frames, draws })
  }

  const { kind, limit } = verdict({ idle, runs, hidden })
  if (kind === 'interrupted') return askAgain('วัดไม่ครบ ต้องวัดใหม่', 'หน้าจอดับหรือสลับไปแอปอื่นระหว่างวัด ผลรอบนี้จึงใช้ไม่ได้ เปิดหน้านี้ค้างไว้จนวัดเสร็จ ราว 20 วินาที')
  if (kind === 'limited') return askAgain('ยังวัดไม่ได้: เครื่องจำกัดเฟรมอยู่', `ถึงไม่มีอะไรให้วาด หน้าจอก็ใช้เวลาเฟรมละ ${percentile(idle, 0.5).toFixed(0)} ms ปิดโหมดประหยัดแบตเตอรี่แล้ววัดใหม่`)

  const results = runs.map(({ name, frames, draws }) => ({
    name, frames: frames.length, p50: percentile(frames, 0.5), p95: percentile(frames, 0.95),
    draw50: percentile(draws, 0.5), draw95: percentile(draws, 0.95), drawMax: Math.max(...draws),
    slow: frames.filter(ms => ms > 25).length / frames.length,
  }))
  const ms = (v: number) => `<td style="padding-left:12px;text-align:right">${v.toFixed(1)}</td>`
  const head = (text: string) => `<th style="padding-left:12px;text-align:right">${text}</th>`
  say(`${kind === 'pass' ? title('ผ่าน: ลื่นพอ', '#066353') : title('ไม่ผ่าน: ยังกระตุก', '#ab1c62')}
    เกณฑ์: เฟรม p95 ของทุกแถวไม่เกิน ${LIMIT_MS} ms${limit > LIMIT_MS ? ' (เผื่อให้อีก 1 ms เพราะเบราว์เซอร์นี้จับเวลาได้ละเอียดแค่ 1 ms)' : ''}
    <table style="width:100%;border-collapse:collapse"><tr><th style="text-align:left">เวลา (ms)</th>${head('เฟรม p50')}${head('เฟรม p95')}${head('วาด p95')}</tr>
      ${results.map(run => `<tr><td style="white-space:nowrap">${run.name}</td>${ms(run.p50)}${ms(run.p95)}${ms(run.draw95)}</tr>`).join('')}</table>`)
  status.dataset.results = JSON.stringify(results)
}
