import { TILES } from '../data/provinces.ts'
import { SAMPLE } from '../data/sample.ts'
import { buildScene, type Trip } from '../data/trips.ts'
import { type Camera, fit, MAX_ZOOM, MIN_ZOOM } from './camera.ts'
import { drawMap, type GroupId, loadLabelFont, mapBounds, type Scene, type View } from './render.ts'
import { loadSprites } from './sprites.ts'

const RUN_MS = 2500, LIMIT_MS = 17
const GROUPS: GroupId[] = ['friends', 'family', 'solo']

/** Every tile visited one to nine times, the heaviest map there can be. */
const everywhere: Trip[] = TILES.flatMap((t, i) => Array.from({ length: 1 + (i * 5) % 9 }, (_, n) => ({
  id: `${t.id}-${n}`, title: '', tileId: t.id, group: GROUPS[(i + n * (1 + i % 3)) % 3],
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
const RUNS = [
  { name: 'ทริปตัวอย่าง เลื่อน', trips: SAMPLE, move: pan },
  { name: 'ทริปตัวอย่าง ซูม', trips: SAMPLE, move: pinch },
  { name: 'ไปครบทุกที่ เลื่อน', trips: everywhere, move: pan },
  { name: 'ไปครบทุกที่ ซูม', trips: everywhere, move: pinch },
]

const nextFrame = () => new Promise<number>(requestAnimationFrame)
function percentile(values: number[], p: number) {
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
}

/** Moves the map by itself for ten seconds, then shows how long the frames took. Opened with /?perf. */
export async function runPerf(root: HTMLElement) {
  root.innerHTML = '<div class="map"><canvas></canvas></div><div role="status" style="position:fixed;inset:16px 16px auto;'
    + 'box-sizing:border-box;max-width:420px;padding:16px;border-radius:14px;background:#fff;font-size:15px;line-height:1.6"></div>'
  const canvas = root.querySelector('canvas')!, status = root.querySelector<HTMLElement>('[role=status]')!
  const say = (html: string) => { status.innerHTML = html }
  say('กำลังโหลด')
  const dpr = Math.min(devicePixelRatio, 2), pad = { top: 16, right: 16, bottom: 16, left: 16 }
  const [toys] = await Promise.all([loadSprites(dpr), loadLabelFont()])

  const size = { width: canvas.clientWidth, height: canvas.clientHeight }
  const r = fit(size, mapBounds(1), pad).zoom, view: View = { ...size, r, pad }, home = fit(size, mapBounds(r), pad)
  canvas.width = Math.round(size.width * dpr)
  canvas.height = Math.round(size.height * dpr)
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  const results = []
  for (const { name, trips, move } of RUNS) {
    say(`กำลังวัด ${results.length + 1} จาก ${RUNS.length}`)
    const scene: Scene = { tiles: buildScene(trips, new Set(GROUPS)), selected: 'TH-50' }
    const draw = (t: number, now: number) => drawMap(ctx, scene, move(t, home, view), view, now, toys)
    while (draw(0, await nextFrame())); // start from a map at rest
    const frames: number[] = [], draws: number[] = [], start = await nextFrame()
    for (let last = start, now; last - start < RUN_MS; last = now) {
      const before = performance.now()
      draw((last - start) / RUN_MS, last)
      draws.push(performance.now() - before)
      now = await nextFrame()
      frames.push(now - last)
    }
    results.push({
      name, frames: frames.length, p50: percentile(frames, 0.5), p95: percentile(frames, 0.95),
      draw50: percentile(draws, 0.5), draw95: percentile(draws, 0.95), drawMax: Math.max(...draws),
      slow: frames.filter(ms => ms > 25).length / frames.length,
    })
  }

  // Safari reads its clock in whole ms, so an even 16.7 ms shows as 16, 17 and now and then 18. A dropped frame is 33.
  const coarse = Number.isInteger(results[0].p50) && results.every(run => Number.isInteger(run.p95))
  const limit = LIMIT_MS + (coarse ? 1 : 0)
  const pass = results.every(run => run.p95 <= limit)
  const ms = (v: number) => `<td style="padding-left:12px;text-align:right">${v.toFixed(1)}</td>`
  say(`<strong style="display:block;font-size:22px;color:${pass ? '#066353' : '#ab1c62'}">${pass ? 'ผ่าน: ลื่นพอ' : 'ไม่ผ่าน: ยังกระตุก'}</strong>
    เกณฑ์: p95 ของทุกแถวไม่เกิน ${LIMIT_MS} ms${coarse ? ' (เผื่อให้อีก 1 ms เพราะเบราว์เซอร์นี้จับเวลาได้ละเอียดแค่ 1 ms)' : ''}
    <table style="width:100%;border-collapse:collapse"><tr><th style="text-align:left">เวลาต่อเฟรม (ms)</th>
      <th style="text-align:right">p50</th><th style="text-align:right">p95</th></tr>
      ${results.map(run => `<tr><td>${run.name}</td>${ms(run.p50)}${ms(run.p95)}</tr>`).join('')}</table>`)
  status.dataset.results = JSON.stringify(results)
}
