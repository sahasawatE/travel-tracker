import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import { TILES } from '../data/provinces.ts'
import { type Camera, centerOn, clampCamera, fit, freeCenter, type Insets, MAX_ZOOM, NO_INSETS, panBy, type Rect, zoomAt } from './camera.ts'
import { type Point } from './geometry.ts'
import { drawMap, HALF, loadLabelFont, mapBounds, type Scene, tileAt, tileRise, type ToyId, type Toys, type View } from './render.ts'
import { loadSprites } from './sprites.ts'

type Props = {
  scene: Scene
  onTapTile: (id: string) => void
  insets: Insets // screen edges covered by other UI
  focus?: string // id of the open tile: it fills the area insets leave free. Without it the camera goes back to where it was
}

const TAP_SLOP = 8
const FOCUS_MS = 400
const FLING_MIN = 0.3, FLING_STOP = 0.05, FLING_DECAY_MS = 120 // speeds in px per ms
const BUTTON_ZOOM = 1.5

const sameInsets = (a: Insets, b: Insets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left

/** Owns the camera, the gestures and the draw loop of one canvas. React only hands it new props. */
function createMap(canvas: HTMLCanvasElement, initial: Props) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let props = initial
  let view: View | null = null // null until the canvas has a size
  let world: Rect
  let tiles: Point[]
  let cam: Camera
  let touched = false // false: still at the opening fit, so a layout change may refit
  let pad = NO_INSETS // what the whole map is fitted to: the insets while no tile is open
  let home: { cam: Camera; touched: boolean } | null = null // the view that opening a tile left
  const toys: Toys = new Map() // fills up while they load; until then the map shows bare tiles
  let frames = 0
  let raf = 0
  let focusMove: { from: Camera; start: number } | null = null // on the way to goal()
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
      const { from } = focusMove, to = goal()
      cam = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom: from.zoom * (to.zoom / from.zoom) ** k }
      if (t === 1) arrive()
      return t < 1
    }
    if (flungAt) {
      const dt = Math.max(0, Math.min(50, now - flungAt)), decay = Math.exp(-dt / FLING_DECAY_MS)
      const from = cam
      flungAt = now
      move(pan(speed.x * dt, speed.y * dt))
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
  // The limits of a move count from the middle of the free area: beside a wide panel the middle of the screen is no use.
  const inner = (c: Camera): Camera => ({ ...freeCenter(c, props.insets), zoom: c.zoom })
  const outer = (c: Camera) => centerOn(c, c.zoom, props.insets)
  const pan = (dx: number, dy: number) => outer(panBy(inner(cam), dx, dy, world))
  function move(next: Camera) {
    const { top, right, bottom, left } = props.insets
    const free = { width: view!.width - left - right, height: view!.height - top - bottom }
    cam = outer(clampCamera(inner(next), inner(cam), world, tiles, free))
    touched = true
    if (!props.focus) home = null // a new view of the user's own
    request()
  }
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  /** Where the camera belongs: at the open tile, else at the view the user left. */
  function goal(): Camera {
    const { focus, scene, insets } = props
    if (!focus) return home?.touched ? home.cam : fit(view!, world, pad)
    const { x, y } = tiles[TILES.findIndex(t => t.id === focus)], { r, width, height } = view!
    const rise = tileRise(scene, focus)
    const room = Math.min((width - insets.left - insets.right) / 2, (height - insets.top - insets.bottom) / (rise + HALF))
    const zoom = Math.max(1, Math.min(MAX_ZOOM, room / r)) // right after a rotation the old insets may leave no room at all
    return centerOn({ x, y: y - ((rise - HALF) / 2) * r }, zoom, insets)
  }
  function moveToGoal(animate: boolean) {
    stop()
    touched = true
    if (animate && !reducedMotion()) focusMove = { from: cam, start: 0 }
    else arrive()
  }
  function arrive() {
    cam = goal()
    focusMove = null
    if (props.focus) return
    touched = home?.touched ?? false
    home = null
  }

  // ---------- size
  /** Recomputes the fit. Returns how much the tile radius at zoom 1 changed. */
  function measure(width: number, height: number): number {
    const before = view?.r
    const r = fit({ width, height }, mapBounds(1), pad).zoom
    view = { width, height, r, pad }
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
    const middle = first ? null : freeCenter(cam, pad), left = home && freeCenter(home.cam, pad)
    if (props.focus) pad = NO_INSETS // what home will cover at this size is not known yet; update() hears it on the way back
    else if (first) pad = props.insets
    const k = measure(width, height)
    const at = (p: Point, zoom: number) => centerOn({ x: p.x * k, y: p.y * k }, zoom, pad)
    // shortcut: made for the size and screen the page opened with, load again here and in watchDensity if toys look soft after either grew
    if (first) void loadSprites(view!.r, density(), addToy)
    cam = middle && touched ? at(middle, cam.zoom) : fit(view!, world, pad)
    if (home && left) home.cam = at(left, home.cam.zoom)
    if (focusMove || props.focus) moveToGoal(false)
    // Draw now: waiting for the next frame would show the old picture stretched.
    cancelAnimationFrame(raf)
    frame(performance.now())
  }

  function update(next: Props) {
    const prev = props
    props = next
    if (!view) return
    // ??=: a tile opened while the camera is still on its way back must not make that halfway view the home.
    if (next.focus && !prev.focus) home ??= { cam, touched }
    if (!next.focus && prev.focus) home ??= { cam, touched: false } // the page opened with a tile
    if (!next.focus && !sameInsets(pad, next.insets)) {
      pad = next.insets
      const k = measure(view.width, view.height)
      // A panel grew or shrank: the picture stays where it is, only the units under it change.
      const same = (c: Camera): Camera => ({ x: c.x * k, y: c.y * k, zoom: c.zoom / k })
      if (focusMove) focusMove.from = same(focusMove.from)
      if (home) home.cam = same(home.cam)
      cam = touched ? same(cam) : fit(view, world, pad)
    }
    const lifted = next.scene.lifted !== prev.scene.lifted // it needs less room than the whole stack
    if (next.focus !== prev.focus || (next.focus && (lifted || !sameInsets(next.insets, prev.insets)))) moveToGoal(true)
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
    let next = pan(b.x - a.x, b.y - a.y)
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

/** Stays mounted on every screen. memo: state of other screens must not reach the draw loop. */
export const MapView = memo(function MapView(props: Props) {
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
      <canvas ref={canvas} aria-hidden="true" />{/* the list says the same in words */}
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
})
