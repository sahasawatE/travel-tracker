import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './app.css'
import { TILES } from './data/provinces.ts'
import { SAMPLE } from './data/sample.ts'
import { buildScene, loadTrips, newestFirst } from './data/trips.ts'
import { type Insets, NO_INSETS } from './map/camera.ts'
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

  // Focus and insets reach the map together: apart, it would start a move to the wrong place.
  const [place, setPlace] = useState<{ insets: Insets; focus?: string }>({ insets: NO_INSETS, focus: tile })
  const homeInsets = useRef<Insets>(null)
  const lost = !tile && /^\/[pt]\//.test(path)
  useLayoutEffect(() => {
    if (lost || isList(path)) { // the map as it is on home
      setPlace(p => (p.focus ? { insets: homeInsets.current ?? p.insets } : p))
      return
    }
    const free = root.current!.querySelector('.free')!
    const measure = () => {
      const { top, right, bottom, left } = free.getBoundingClientRect()
      const insets = { top, right: innerWidth - right, bottom: innerHeight - bottom, left }
      if (!tile) homeInsets.current = insets
      setPlace(p => (p.focus === tile && Object.entries(insets).every(([k, v]) => p.insets[k as keyof Insets] === v) ? p : { insets, focus: tile }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(free)
    return () => observer.disconnect()
  }, [path, tile, lost, visible])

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

  let screen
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
  else screen = <Home {...filter} shown={shown} tiles={tiles} damaged={damaged} onAdd={onAdd} />

  return (
    <main ref={root}>
      {screen}
      <MapView scene={scene} onTapTile={onTapTile} {...place} />
    </main>
  )
}
