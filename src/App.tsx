import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './app.css'
import { TILES } from './data/provinces.ts'
import { SAMPLE } from './data/sample.ts'
import { buildScene, loadTrips, newestFirst } from './data/trips.ts'
import { type Insets, NO_INSETS, type Size } from './map/camera.ts'
import { MapView } from './map/MapView.tsx'
import type { GroupId, Scene } from './map/render.ts'
import { focusScreen, go, isList, tilePath, tripPath, usePath } from './nav.ts'
import { GROUPS, NAMES } from './screens/groups.ts'
import { Home } from './screens/Home.tsx'
import { SmallSheet } from './screens/pieces.tsx'
import { ProvinceSheet } from './screens/ProvinceSheet.tsx'
import { TripList } from './screens/TripList.tsx'
import { TripView } from './screens/TripView.tsx'

const ALL = new Set(GROUPS)

function load(): ReturnType<typeof loadTrips> {
  if (new URLSearchParams(location.search).has('demo')) return { trips: SAMPLE, damaged: false }
  try {
    return loadTrips(window.localStorage)
  } catch {
    return { trips: [], damaged: false } // even reading the property throws where storage is blocked
  }
}

/** Every "add trip" button ends here. Task 7 opens the form. */
function onAdd(_tileId?: string) {}

export default function App() {
  const [{ trips, damaged }] = useState(load)
  const [visible, setVisible] = useState<Set<GroupId>>(ALL)
  const path = usePath()
  const root = useRef<HTMLElement>(null)
  const shown = useMemo(() => newestFirst(trips, visible), [trips, visible])
  const tiles = useMemo(() => buildScene(trips, visible), [trips, visible])

  const trip = useMemo(() => trips.find(t => tripPath(t.id) === path), [trips, path])
  const tile = trip?.tileId ?? TILES.find(t => tilePath(t.id) === path)?.id
  const lifted = !trip && !!tile && tile in tiles
  const scene = useMemo<Scene>(() => ({ tiles, selected: tile ?? null, lifted }), [tiles, tile, lifted])

  // Size, insets and focus reach the map together: apart, it would start a move to the wrong place.
  const [place, setPlace] = useState<{ size?: Size; insets: Insets; focus?: string }>({ insets: NO_INSETS, focus: tile })
  const lost = !tile && /^\/[pt]\//.test(path)
  useLayoutEffect(() => {
    const map = root.current!.querySelector('.map')!, free = root.current!.querySelector(tile ? '.free' : '.home .free')!
    const measure = () => {
      const { width, height } = map.getBoundingClientRect(), { top, right, bottom, left } = free.getBoundingClientRect()
      if (!width || !height) return // hidden: the map keeps its place for when it comes back
      const next = { size: { width, height }, insets: { top, right: width - right, bottom: height - bottom, left }, focus: tile }
      setPlace(p => (JSON.stringify(p) === JSON.stringify(next) ? p : next))
    }
    measure()
    const observer = new ResizeObserver(() => flushSync(measure)) // before the browser paints the canvas stretched
    observer.observe(map)
    observer.observe(free)
    return () => observer.disconnect()
  }, [path, tile, visible])

  const focused = useRef(path)
  useEffect(() => {
    if (focused.current === path) return // the first screen takes no focus
    focused.current = path
    focusScreen(root.current!)
  }, [path])

  const onTapTile = useCallback((id: string) => {
    const here = shown.filter(t => t.tileId === id)
    go(here.length === 1 ? tripPath(here[0].id) : tilePath(id))
  }, [shown])
  const onToggle = (g: GroupId) => setVisible(v => new Set(GROUPS.filter(x => v.has(x) !== (x === g))))
  const onShowAll = () => {
    flushSync(() => setVisible(ALL))
    root.current!.querySelector('h1')!.focus() // the button that had it is gone
  }
  const filter = { trips, visible, onToggle, onShowAll }

  let screen // stays empty on home
  if (isList(path)) screen = <TripList {...filter} shown={shown} />
  else if (trip && visible.has(trip.group)) screen = <TripView key={trip.id} trip={trip} />
  else if (trip) {
    screen = (
      <SmallSheet title="ทริปนี้ซ่อนอยู่" text={`อยู่ในกลุ่ม${NAMES[trip.group]}ที่ปิดไว้`}>
        <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>
      </SmallSheet>
    )
  } else if (tile) screen = <ProvinceSheet key={tile} tileId={tile} trips={trips} shown={shown} onShowAll={onShowAll} onAdd={onAdd} />
  else if (lost) screen = <SmallSheet title={path.startsWith('/t/') ? 'ไม่พบทริปนี้' : 'ไม่พบจังหวัดนี้'} text="ลิงก์อาจไม่ถูกต้อง หรือไม่มีข้อมูลนี้ในเครื่อง" />

  return (
    <main ref={root}>
      {screen}
      {!tile && <Home {...filter} shown={shown} tiles={tiles} damaged={damaged} onAdd={onAdd} covered={!!screen} />}
      <MapView scene={scene} onTapTile={onTapTile} {...place} />
    </main>
  )
}
