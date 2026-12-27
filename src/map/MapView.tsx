import { memo, type Ref, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { TILES } from '../data/provinces.ts'
import { type Camera, centerOn, clampCamera, fit, freeCenter, type Insets, MAX_ZOOM, NO_INSETS, panBy, type Rect, type Size, worldOrigin, zoomAt } from './camera.ts'
import { type Point } from './geometry.ts'
import { createStage, type Drop, OPEN_MS, settle } from './motion.ts'
import { drawMap, HALF, loadLabelFont, mapBounds, type Scene, tileAt, tileRise, type ToyId, type Toys, type View } from './render.ts'
import { loadSprites } from './sprites.ts'

/** Read by e2e tests. Plain properties, not attributes: they change in every frame. */
type MapCanvas = HTMLCanvasElement & { frames?: number; resting?: boolean }

type Props = {
  scene: Scene
  onTapTile: (id: string) => void
  size?: Size // of the canvas. It comes with the insets measured at that size: one without the other would lose the user's place
  insets: Insets // screen edges covered by other UI
  focus?: string // id of the open tile: it fills the area insets leave free. Without it the camera goes back to where it was
  most?: number // px the radius of the open tile may have, to show it among its neighbours
  inert?: boolean // out of reach: nobody is signed in
  drop?: Drop // a trip was added: a new object lets it land, on a map without focus
  ref?: Ref<MapHandle>
}
export type MapHandle = {
  /** Where the ground centre of a tile is on screen now, and its radius. null: there is no picture yet. */
  locate: (id: string) => (Point & { r: number }) | null
}

const TAP_SLOP = 8
const DROP_R = 54 // px a tile measures while a trip lands on it, as in screen 14
const FLING_MIN = 0.3, FLING_STOP = 0.05, FLING_DECAY_MS = 120 // speeds in px per ms
const BUTTON_ZOOM = 1.5

const sameSize = (a: Size, b: Size) => a.width === b.width && a.height === b.height
const sameInsets = (a: Insets, b: Insets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left

/** Owns the camera, the gestures and the draw loop of one canvas. React only hands it new props. */
function createMap(canvas: MapCanvas, initial: Props) {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let props = initial
  let view: View | null = null // null until the canvas has a size
  let world: Rect
  let tiles: Point[]
  let cam: Camera
  let touched = false // false: still at the opening fit, so a layout change may refit
  let home: { cam: Camera; view: View; touched: boolean } | null = null // what opening a tile left
  let show: string | null = null // where a trip was added: the camera belongs there until the user moves it
  const stage = createStage()
  const toys: Toys = new Map() // fills up while they load; until then the map shows bare tiles
  let frames = 0
  let written = '' // the camera attribute
  let raf = 0
  let focusMove: { from: Camera; start: number } | null = null // on the way to goal()
  let speed = { x: 0, y: 0 } // of the finger, px per ms
  let flungAt = 0 // time of the last inertia step, 0 when the map is not gliding

  const density = () => Math.min(devicePixelRatio, 2)

  // ---------- drawing
  function frame(now: number) {
    raf = 0
    if (!view) return
    const moving = step(now), acting = stage.step(now, reducedMotion(), !!focusMove)
    const dpr = density()
    const width = Math.round(view.width * dpr), height = Math.round(view.height * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const more = drawMap(ctx, props.scene, cam, view, stage.acts, toys)
    canvas.frames = ++frames
    if (moving || acting || more) request()
    canvas.resting = !raf
    if (moving) return
    const at = JSON.stringify({ ...cam, r: view.r }) // where the map rests, for e2e tests
    if (at !== written) canvas.dataset.camera = written = at
  }
  function request() {
    canvas.resting = false
    raf ||= requestAnimationFrame(frame)
  }

  // ---------- camera moves that take time
  function step(now: number): boolean {
    if (focusMove) {
      focusMove.start ||= now
      const t = settle(false, now - focusMove.start, OPEN_MS) / OPEN_MS, k = 1 - (1 - t) ** 3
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
  /** Ends a glide. A move to goal() goes on: only a drag or a zoom takes over from that. */
  function halt() {
    speed = { x: 0, y: 0 }
    flungAt = 0
  }
  function stop() {
    halt()
    focusMove = null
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
    if (!props.focus) home = show = null // a new view of the user's own
    request()
  }
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  /** Where the camera belongs: at the open tile, else at the view the user left. */
  function goal(): Camera {
    const { scene, insets } = props, focus = props.focus ?? show
    if (!focus) return home?.touched ? carry(home.cam, home.view) : fit(view!, world, view!.pad)
    const { x, y } = tiles[TILES.findIndex(t => t.id === focus)], { r, width, height } = view!
    const rise = tileRise(scene, focus)
    const room = Math.min((width - insets.left - insets.right) / 2, (height - insets.top - insets.bottom) / (rise + HALF))
    const most = props.focus ? props.most ?? Infinity : DROP_R
    const zoom = Math.max(1, Math.min(MAX_ZOOM, room / r, most / r)) // a tiny window may leave no room at all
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
    touched = show ? true : home?.touched ?? false
    home = show = null
  }

  // ---------- size
  /** Fits the whole map anew, which sets the units of cam. */
  function measure(size: Size, pad: Insets) {
    const r = fit(size, mapBounds(1), pad).zoom
    view = { ...size, r, pad }
    world = mapBounds(r)
    tiles = TILES.map(t => ({ x: t.pos.x * r, y: t.pos.y * r }))
  }
  /** Camera c of an earlier view in the units of the present one. */
  function carry(c: Camera, from: View): Camera {
    const k = view!.r / from.r
    // Same screen, only a panel grew or shrank: the picture stays where it is.
    if (sameSize(from, view!)) return { x: c.x * k, y: c.y * k, zoom: c.zoom / k }
    // Another screen: the same place in the middle of the free area, as large against the whole map as before.
    const { x, y } = freeCenter(c, from.pad)
    return centerOn({ x: x * k, y: y * k }, c.zoom, view!.pad)
  }
  function addToy(id: ToyId, toy: ImageBitmap) {
    toys.set(id, toy)
    request()
  }

  function update(next: Props) {
    const prev = props, before = view
    props = next
    const { size, insets, focus, drop } = next
    const fall = drop !== prev.drop ? drop : undefined
    if (next.scene.tiles !== prev.scene.tiles) stage.change(prev.scene.tiles, next.scene.tiles, fall)
    if (fall) show = fall.id
    if (!size) return
    const resized = !before || !sameSize(before, size)
    if (focus && focus !== prev.focus) {
      show = null
      stage.end()
    }
    if (before) {
      // ??=: a tile opened while the camera is still on its way back must not make that halfway view the home.
      if (focus && !prev.focus) home ??= { cam, view: before, touched }
      if (!focus && prev.focus) home ??= { cam, view: before, touched: false } // the page opened with a tile
    }
    if (resized || (!focus && !sameInsets(before.pad, insets))) {
      measure(size, focus ? NO_INSETS : insets) // what home covers is not known while a tile is open
      if (before && focusMove) focusMove.from = carry(focusMove.from, before)
      cam = before && touched ? carry(cam, before) : fit(view!, world, view!.pad)
    }
    // shortcut: made for the size and screen the page opened with, load again here and in watchDensity if toys look soft after either grew
    if (!before) void loadSprites(view!.r, density(), addToy)
    const lifted = next.scene.lifted !== prev.scene.lifted // it needs less room than the whole stack
    const moved = focus !== prev.focus || (!focus && fall) || (focus && (lifted || next.most !== prev.most || !sameInsets(insets, prev.insets)))
    if (moved || (resized && (focus || focusMove))) moveToGoal(!resized)
    if (!resized) return request()
    // Draw now: waiting for the next frame would show the old picture stretched.
    cancelAnimationFrame(raf)
    frame(performance.now())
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
    halt()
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
    focusMove = null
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
    else halt()
    request()
    if (!tap) return
    tap = null
    const id = tileAt(props.scene, { x: e.offsetX, y: e.offsetY }, cam, view, stage.acts)
    if (!id) return
    canvas.dataset.tapped = id
    props.onTapTile(id)
  }
  function cancel(e: PointerEvent) {
    pointers.delete(e.pointerId)
    tap = null
    halt()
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
  // Moving to a screen with another pixel density changes no size, so no update comes.
  function watchDensity() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      request()
      watchDensity()
    }, { once: true, signal })
  }
  watchDensity()
  void loadLabelFont().then(request)
  update(initial)

  return {
    update,
    zoomBy,
    locate(id: string) {
      if (!view) return null
      const o = worldOrigin(cam, view), { pos } = TILES.find(t => t.id === id)!, r = view.r * cam.zoom
      return { x: o.x + pos.x * r, y: o.y + pos.y * r, r }
    },
    destroy() {
      off.abort()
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

  useImperativeHandle(props.ref, () => ({ locate: id => map.current?.locate(id) ?? null }), [])

  const { top, right, bottom } = props.insets
  return (
    <div className="map" inert={props.inert}>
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
