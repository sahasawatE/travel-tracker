import { useEffect, useLayoutEffect, useRef } from 'react'
import { TILES } from '../data/provinces.ts'
import { type Camera, centerOn, clampCamera, fit, FOCUS_ZOOM, freeCenter, type Insets, panBy, type Rect, zoomAt } from './camera.ts'
import { type Point } from './geometry.ts'
import { drawMap, loadLabelFont, mapBounds, type Scene, tileAt, type ToyId, type Toys, type View } from './render.ts'
import { loadSprites } from './sprites.ts'

type Props = {
  scene: Scene
  onTapTile: (id: string) => void
  insets: Insets // screen edges covered by other UI
  focus?: string // tile id the camera moves to when this changes
}

const TAP_SLOP = 8
const FOCUS_MS = 400
const FLING_MIN = 0.3, FLING_STOP = 0.05, FLING_DECAY_MS = 120 // speeds in px per ms
const BUTTON_ZOOM = 1.5

/** Owns the camera, the gestures and the draw loop of one canvas. React only hands it new props. */
function createMap(canvas: HTMLCanvasElement, initial: Props) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let props = initial
  let view: View | null = null // null until the canvas has a size
  let world: Rect
  let tiles: Point[]
  let cam: Camera
  let touched = false // false: still at the opening fit, so a layout change may refit
  const toys: Toys = new Map() // fills up while they load; until then the map shows bare tiles
  let frames = 0
  let raf = 0
  let focusMove: { from: Camera; start: number } | null = null
  let speed = { x: 0, y: 0 } // of the finger, px per ms
  let flungAt = 0 // time of the last inertia step, 0 when the map is not gliding

  const density = () => Math.min(devicePixelRatio, 2)

  // ---------- drawing
  function frame(now: number) {
    raf = 0
    if (!view) return
    const moving = step(now)
    const dpr = density()
    const width = Math.round(view.width * dpr), height = Math.round(view.height * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const more = drawMap(ctx, props.scene, cam, view, now, toys)
    canvas.dataset.frames = String(++frames)
    if (moving || more) request()
    if (!moving) canvas.dataset.camera = JSON.stringify({ ...cam, r: view.r }) // where the map rests, for e2e tests
  }
  function request() {
    raf ||= requestAnimationFrame(frame)
  }

  // ---------- camera moves that take time; both stop at the first touch
  function step(now: number): boolean {
    if (focusMove) {
      focusMove.start ||= now
      const t = Math.min(1, (now - focusMove.start) / FOCUS_MS), k = 1 - (1 - t) ** 3
      const { from } = focusMove, to = focusCamera()
      cam = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom: from.zoom * (to.zoom / from.zoom) ** k }
      if (t === 1) focusMove = null
      return t < 1
    }
    if (flungAt) {
      const dt = Math.max(0, Math.min(50, now - flungAt)), decay = Math.exp(-dt / FLING_DECAY_MS)
      const from = cam
      flungAt = now
      move(panBy(cam, speed.x * dt, speed.y * dt, world))
      speed = { x: speed.x * decay, y: speed.y * decay }
      // Held by a limit: a glide nobody can see must not swallow the next tap. The margin absorbs float noise.
      const stuck = dt > 0 && Math.hypot(cam.x - from.x, cam.y - from.y) < 1e-6
      if (stuck || Math.hypot(speed.x, speed.y) < FLING_STOP) stop()
    }
    return flungAt > 0
  }
  function stop() {
    focusMove = null
    speed = { x: 0, y: 0 }
    flungAt = 0
  }
  function move(next: Camera) {
    cam = clampCamera(next, cam, world, tiles, view!)
    touched = true
    request()
  }
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  function focusCamera(): Camera {
    const i = TILES.findIndex(t => t.id === props.focus)
    return i < 0 ? cam : centerOn(tiles[i], Math.max(focusMove?.from.zoom ?? cam.zoom, FOCUS_ZOOM), props.insets)
  }
  function moveToFocus(animate: boolean) {
    stop()
    touched = true
    if (animate && !reducedMotion()) focusMove = { from: cam, start: 0 }
    else cam = focusCamera()
  }

  // ---------- size
  /** Recomputes the fit. Returns how much the tile radius at zoom 1 changed. */
  function measure(width: number, height: number): number {
    const before = view?.r
    const r = fit({ width, height }, mapBounds(1), props.insets).zoom
    view = { width, height, r, pad: props.insets }
    world = mapBounds(r)
    tiles = TILES.map(t => ({ x: t.pos.x * r, y: t.pos.y * r }))
    return before ? r / before : 1
  }
  function addToy(id: ToyId, toy: ImageBitmap) {
    toys.set(id, toy)
    request()
  }
  function resize(width: number, height: number) {
    if (!width || !height) return // hidden: keep the last camera for when it comes back
    const first = !view
    const middle = first ? null : freeCenter(cam, props.insets)
    const k = measure(width, height)
    // shortcut: made for the size and screen the page opened with, load again here and in watchDensity if toys look soft after either grew
    if (first) void loadSprites(view!.r, density(), addToy)
    if (middle && touched) cam = centerOn({ x: middle.x * k, y: middle.y * k }, cam.zoom, props.insets)
    else cam = fit(view!, world, props.insets)
    if (focusMove || (first && props.focus)) moveToFocus(false)
    // Draw now: waiting for the next frame would show the old picture stretched.
    cancelAnimationFrame(raf)
    frame(performance.now())
  }

  function update(next: Props) {
    const prev = props
    props = next
    if (!view) return
    const focusing = next.focus && next.focus !== prev.focus
    touched ||= !!focusing
    const a = prev.insets, b = next.insets
    if (a.top !== b.top || a.right !== b.right || a.bottom !== b.bottom || a.left !== b.left) {
      const k = measure(view.width, view.height)
      // A panel opened or closed: the picture stays where it is, only the units under it change.
      const same = (c: Camera): Camera => ({ x: c.x * k, y: c.y * k, zoom: c.zoom / k })
      if (focusMove) focusMove.from = same(focusMove.from)
      cam = touched ? same(cam) : fit(view, world, b)
    }
    if (focusing) moveToFocus(true)
    else if (!next.focus) focusMove = null
    request()
  }

  // ---------- gestures
  const pointers = new Map<number, Point>()
  let tap: Point | null = null // where a press began, while it can still become a tap
  let lastMove = 0

  /** Middle of the fingers and their mean distance from it. */
  function grip() {
    const all = [...pointers.values()], n = all.length
    const x = all.reduce((s, p) => s + p.x, 0) / n, y = all.reduce((s, p) => s + p.y, 0) / n
    return { x, y, spread: all.reduce((s, p) => s + Math.hypot(p.x - x, p.y - y), 0) / n }
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    const gliding = flungAt > 0 // this touch only stops the map
    stop()
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    tap = pointers.size === 1 && !gliding ? { x: e.offsetX, y: e.offsetY } : null
  }
  function drag(e: PointerEvent) {
    if (!pointers.has(e.pointerId) || !view) return
    if (!e.buttons) return cancel(e) // released where no pointerup reached us, e.g. in a context menu
    // Both grips hold the same fingers, so one that joins or leaves never moves the map.
    const a = grip()
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
    const b = grip()
    if (tap && Math.hypot(e.offsetX - tap.x, e.offsetY - tap.y) <= TAP_SLOP) return
    tap = null
    let next = panBy(cam, b.x - a.x, b.y - a.y, world)
    if (a.spread && b.spread) next = zoomAt(next, b.spread / a.spread, b, view)
    move(next)
    const dt = Math.max(1, e.timeStamp - lastMove)
    lastMove = e.timeStamp
    const w = Math.min(1, dt / 40) // smooths the speed over about 40 ms
    speed = pointers.size > 1 ? { x: 0, y: 0 }
      : { x: speed.x + ((b.x - a.x) / dt - speed.x) * w, y: speed.y + ((b.y - a.y) / dt - speed.y) * w }
  }
  function up(e: PointerEvent) {
    if (!pointers.delete(e.pointerId) || !view) return
    const flick = !pointers.size && e.timeStamp - lastMove < 50 && Math.hypot(speed.x, speed.y) > FLING_MIN
    if (flick && !reducedMotion()) flungAt = performance.now()
    else stop()
    request()
    if (!tap) return
    tap = null
    const id = tileAt(props.scene, { x: e.offsetX, y: e.offsetY }, cam, view)
    if (!id) return
    canvas.dataset.tapped = id
    props.onTapTile(id)
  }
  function cancel(e: PointerEvent) {
    pointers.delete(e.pointerId)
    tap = null
    stop()
  }
  function wheel(e: WheelEvent) {
    e.preventDefault() // also stops the browser zooming the page on a trackpad pinch, which arrives with ctrlKey
    if (!view || !e.deltaY) return
    const px = e.deltaY * [1, 16, 100][e.deltaMode]
    const by = e.ctrlKey ? Math.max(-50, Math.min(50, px)) * 0.01 : Math.max(-200, Math.min(200, px)) * 0.002
    stop()
    move(zoomAt(cam, Math.exp(-by), { x: e.offsetX, y: e.offsetY }, view))
  }
  function zoomBy(factor: number) {
    if (!view) return
    const { top, right, bottom, left } = props.insets
    stop()
    move(zoomAt(cam, factor, { x: (view.width + left - right) / 2, y: (view.height + top - bottom) / 2 }, view))
  }

  const off = new AbortController(), { signal } = off
  canvas.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', drag, { signal })
  canvas.addEventListener('pointerup', up, { signal })
  canvas.addEventListener('pointercancel', cancel, { signal })
  canvas.addEventListener('wheel', wheel, { passive: false, signal })
  const observer = new ResizeObserver(([e]) => resize(e.contentRect.width, e.contentRect.height))
  observer.observe(canvas)
  // Moving to a screen with another pixel density changes no size, so the observer stays silent.
  function watchDensity() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      request()
      watchDensity()
    }, { once: true, signal })
  }
  watchDensity()
  void loadLabelFont().then(request)

  return {
    update,
    zoomBy,
    destroy() {
      off.abort()
      observer.disconnect()
      cancelAnimationFrame(raf)
      view = null
    },
  }
}

export function MapView(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<ReturnType<typeof createMap> | null>(null)
  const latest = useRef(props)

  useLayoutEffect(() => {
    const m = map.current = createMap(canvas.current!, latest.current)
    return () => m.destroy()
  }, [])
  useEffect(() => {
    latest.current = props
    map.current!.update(props)
  }, [props])

  const { top, right, bottom } = props.insets
  return (
    <div className="map">
      <canvas ref={canvas} role="img" aria-label="แผนที่ประเทศไทย" />
      <div className="zoom" style={{ '--top': `${top}px`, '--right': `${right}px`, '--bottom': `${bottom}px` } as React.CSSProperties}>
        <button type="button" aria-label="ซูมเข้า" onClick={() => map.current!.zoomBy(BUTTON_ZOOM)}>
          <svg width="16" height="16" aria-hidden="true"><path d="M1 8H15M8 1V15" /></svg>
        </button>
        <button type="button" aria-label="ซูมออก" onClick={() => map.current!.zoomBy(1 / BUTTON_ZOOM)}>
          <svg width="16" height="16" aria-hidden="true"><path d="M1 8H15" /></svg>
        </button>
      </div>
    </div>
  )
}
