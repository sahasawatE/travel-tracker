import { type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './app.css'
import { type Draft, EMPTY, toTrip } from './data/draft.ts'
import { TILES } from './data/provinces.ts'
import { importTrips, lastDownloaded, noteDownload, readAll } from './data/backup.ts'
import { SAMPLE } from './data/sample.ts'
import { addTrip, buildScene, loadTrips, newestFirst, newId, placeName, type Trip } from './data/trips.ts'
import { type Insets, NO_INSETS, type Size } from './map/camera.ts'
import { type MapHandle, MapView } from './map/MapView.tsx'
import type { Drop } from './map/motion.ts'
import type { GroupId, Scene } from './map/render.ts'
import { addPath, choosePlace, focusScreen, go, isList, leaveForMap, tilePath, tripPath, usePath } from './nav.ts'
import { ChoosePlace, TripForm } from './screens/AddTrip.tsx'
import type { BackupProps } from './screens/Backup.tsx'
import { GROUPS, NAMES } from './screens/groups.ts'
import { Home } from './screens/Home.tsx'
import { SmallSheet } from './screens/pieces.tsx'
import { ProvinceSheet } from './screens/ProvinceSheet.tsx'
import { TripList } from './screens/TripList.tsx'
import { TripView } from './screens/TripView.tsx'

const ALL = new Set(GROUPS)
const HIDDEN = 'ทริปนี้ซ่อนอยู่'
const missing = (path: string) => (path.startsWith('/t/') ? 'ไม่พบทริปนี้' : 'ไม่พบจังหวัดนี้')

const DEMO = new URLSearchParams(location.search).has('demo')
// Safari deletes what a page stored after 7 days of use without a tap on that page, but not of an app on the home screen: webkit.org/tracking-prevention
const FORGETS = /^((?!chrom|crios|fxios|edgios|android).)*safari/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

/** Even reading the property throws where storage is blocked. */
function inStorage<T>(job: (s: Storage) => T, blocked: T): T {
  try {
    return job(window.localStorage)
  } catch {
    return blocked
  }
}
/** Asks the browser not to clear the trips when it needs room. Whatever it answers, they are saved. */
const askToKeep = () => void navigator.storage?.persist?.().catch(() => {}) // no storage over plain http

function load(): ReturnType<typeof loadTrips> {
  if (DEMO) return { trips: SAMPLE, damaged: false }
  return inStorage(loadTrips, { trips: [], damaged: false, blocked: true })
}

const FAILURES = {
  full: 'บันทึกไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'บันทึกไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
}
const REFUSALS = {
  broken: 'อ่านไฟล์นี้ไม่ได้ ไฟล์อาจเสียหาย',
  foreign: 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของ Trip Tracker',
  newer: 'ไฟล์นี้มาจาก Trip Tracker รุ่นใหม่กว่า โหลดหน้านี้ใหม่แล้วลองอีกครั้ง',
  full: 'นำเข้าไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'นำเข้าไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
}
/** The trips with one more, as stored now, or why it could not be stored. */
function store(trip: Trip, shown: Trip[]): ReturnType<typeof addTrip> {
  if (DEMO) return { trips: [...shown, trip], damaged: false }
  return inStorage(s => addTrip(s, trip), 'unreadable')
}

const PAIR_MS = 500, PAIR_PX = 40 // two taps closer than this in time and place are a double one
/** Finds the second tap of a double one when the first has opened another screen: it is not meant for what lies there now. */
function useSingleTaps(path: string) {
  type Press = { path: string; at: number; x: number; y: number }
  const presses = useRef<Press[]>([]) // the last two
  const now = useRef(path) // not a dependency: a new isSecond would reach the map and redraw it
  useLayoutEffect(() => {
    now.current = path
  }, [path])
  const isSecond = useCallback((clicks = 1) => { // clicks: as the browser counts them
    const [first, second] = presses.current
    if (!second || first.path === now.current) return false
    if (clicks === 1 && second.at - first.at > PAIR_MS || Math.hypot(second.x - first.x, second.y - first.y) > PAIR_PX) return false
    second.path = first.path // a third one is not meant either
    return true
  }, [])
  const handlers = {
    onPointerDownCapture({ timeStamp: at, clientX: x, clientY: y }: PointerEvent) {
      presses.current = [...presses.current.slice(-1), { path, at, x, y }]
    },
    onClickCapture(e: MouseEvent) {
      if (!e.detail || !isSecond(e.detail)) return // detail 0: a key
      e.preventDefault()
      e.stopPropagation()
    },
  }
  return { isSecond, handlers }
}

export default function App() {
  const [{ trips, damaged, blocked }, setStored] = useState(load)
  // one at a time: the demo reads no storage, and a blocked one holds nothing that could be damaged
  const notice = DEMO ? 'นี่คือทริปตัวอย่าง ทริปที่เพิ่มจะไม่ถูกเก็บไว้'
    : blocked ? 'เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้ ทริปที่เพิ่มจะบันทึกไม่ได้'
      : damaged ? 'อ่านทริปบางรายการไม่ได้ ข้อมูลเดิมยังเก็บไว้ในเครื่องนี้' : undefined
  const [downloaded, setDownloaded] = useState(() => (DEMO ? undefined : inStorage(lastDownloaded, undefined)))
  const [reminded, setReminded] = useState(false)
  const remind = FORGETS && !notice && !reminded && trips.length > 0 && trips.at(-1)!.id !== downloaded
  const [draft, setDraft] = useState<Draft>(EMPTY) // kept until it is saved, whatever screen comes in between
  const [added, setAdded] = useState<{ drop: Drop; title: string }>()
  const [visible, setVisible] = useState<Set<GroupId>>(ALL)
  const path = usePath()
  const root = useRef<HTMLElement>(null), { isSecond, handlers } = useSingleTaps(path)
  const shown = useMemo(() => newestFirst(trips, visible), [trips, visible])
  const landed = added?.drop.id
  const tiles = useMemo(() => buildScene(trips, visible, landed), [trips, visible, landed])

  const trip = useMemo(() => trips.find(t => tripPath(t.id) === path), [trips, path])
  const choosing = path === addPath()
  const formTile = TILES.find(t => addPath(t.id) === path)?.id
  const adding = choosing || !!formTile
  const tile = choosing ? draft.tileId : trip?.tileId ?? formTile ?? TILES.find(t => tilePath(t.id) === path)?.id
  const lifted = !trip && !adding && !!tile && tile in tiles
  const group = draft.group ?? trips.at(-1)?.group ?? 'friends'

  // Size, insets and focus reach the map together: apart, it would start a move to the wrong place.
  const [place, setPlace] = useState<{ size?: Size; insets: Insets; focus?: string; most?: number }>({ insets: NO_INSETS, focus: tile })
  const label = tile && place.most ? placeName(tile) : undefined // where the map shows only this tile, the screen names it
  const scene = useMemo<Scene>(() => ({
    tiles, selected: tile ?? null, lifted, names: choosing,
    pick: adding && tile ? { id: tile, group, layer: !choosing, label } : undefined,
  }), [tiles, tile, lifted, choosing, adding, group, label])
  const lost = !tile && !choosing && /^\/([pt]|add)\//.test(path)
  useLayoutEffect(() => {
    const map = root.current!.querySelector('.map')!, free = root.current!.querySelector(tile ? '.free' : '.home .free')!
    const measure = () => {
      const { width, height } = map.getBoundingClientRect(), { top, right, bottom, left } = free.getBoundingClientRect()
      if (!width || !height) return // hidden: the map keeps its place for when it comes back
      const next = { size: { width, height }, insets: { top, right: width - right, bottom: height - bottom, left }, focus: tile,
        most: tile ? parseFloat(getComputedStyle(free).getPropertyValue('--most')) || undefined : undefined }
      setPlace(p => (JSON.stringify(p) === JSON.stringify(next) ? p : next))
    }
    measure()
    const observer = new ResizeObserver(() => flushSync(measure)) // before the browser paints the canvas stretched
    observer.observe(map)
    observer.observe(free)
    return () => observer.disconnect()
  }, [path, tile, visible])

  const name = adding ? 'เพิ่มทริป' : isList(path) ? 'รายการ'
    : trip ? (visible.has(trip.group) ? trip.title : HIDDEN) : tile ? placeName(tile) : lost ? missing(path) : ''
  useEffect(() => {
    document.title = name ? `${name} · Trip Tracker` : 'Trip Tracker'
  }, [name])

  const focused = useRef(path)
  useEffect(() => {
    if (focused.current === path) return // the first screen takes no focus
    focused.current = path
    focusScreen(root.current!)
  }, [path])

  const map = useRef<MapHandle>(null)
  const locate = useCallback<MapHandle['locate']>(id => map.current?.locate(id) ?? null, [])
  const choose = useCallback((tileId: string) => setDraft(d => ({ ...d, tileId })), [])
  const onTapTile = useCallback((id: string) => {
    if (isSecond()) return
    if (adding) {
      if (id === formTile) return
      choose(id)
      if (formTile) choosePlace() // not taken over at once: a slip of the finger would send the trip to the wrong province
      return
    }
    const here = shown.filter(t => t.tileId === id)
    go(here.length === 1 ? tripPath(here[0].id) : tilePath(id))
  }, [shown, adding, formTile, choose, isSecond])
  const onToggle = (g: GroupId) => setVisible(v => new Set(GROUPS.filter(x => v.has(x) !== (x === g))))
  const onShowAll = () => {
    flushSync(() => setVisible(ALL))
    root.current!.querySelector('h1')!.focus() // the button that had it is gone
  }

  function onAdd(tileId?: string) {
    if (tileId) choose(tileId)
    go(addPath(tileId), '.primary')
  }
  function onSave(): string | null {
    const trip: Trip = { id: newId(), ...toTrip(draft, formTile!, group) }
    const next = store(trip, trips)
    if (typeof next === 'string') return FAILURES[next]
    if (!DEMO) askToKeep()
    leaveForMap(() => {
      const on = new Set([...visible, trip.group])
      setStored({ ...next, damaged: damaged || next.damaged })
      setVisible(on)
      setDraft(EMPTY)
      setAdded({ title: trip.title, drop: { id: trip.tileId, group: trip.group, from: buildScene(next.trips.filter(t => t.id !== trip.id), on)[trip.tileId] } })
    })
    return null
  }
  const onClose = () => leaveForMap()
  const backup: BackupProps = {
    demo: DEMO,
    read: () => (DEMO ? { trips, unreadable: [] } : inStorage(readAll, null)),
    onSaved(saved) {
      if (DEMO) return
      inStorage(s => noteDownload(s, saved), undefined)
      setDownloaded(saved.at(-1)?.id)
      const now = load() // the file may hold trips added in another tab
      if (!now.blocked) setStored({ ...now, damaged: damaged || now.damaged })
    },
    onImport(text) {
      const next = inStorage(s => importTrips(s, text), 'unreadable')
      if (typeof next === 'string') return REFUSALS[next]
      setStored({ trips: next.trips, damaged: damaged || next.damaged })
      if (next.added) {
        askToKeep()
        setVisible(ALL) // what was added must show
      }
      return next
    },
  }
  function onReminded() {
    flushSync(() => setReminded(true))
    root.current!.querySelector('h1')!.focus() // the button that had it is gone
  }
  const filter = { trips, visible, onToggle, onShowAll }

  let screen // stays empty on home
  if (choosing) screen = <ChoosePlace {...{ trips, onClose }} tileId={tile} state={tile ? tiles[tile] : undefined} onChoose={choose} onUse={() => go(addPath(tile), '#use-place')} />
  else if (formTile) {
    screen = <TripForm {...{ trips, draft, group, onSave, onClose }} tileId={formTile} onChange={setDraft} onPlace={() => {
      choose(formTile)
      choosePlace()
    }} />
  } else if (isList(path)) screen = <TripList {...filter} {...{ shown, backup }} />
  else if (trip && visible.has(trip.group)) screen = <TripView key={trip.id} trip={trip} />
  else if (trip) {
    screen = (
      <SmallSheet title={HIDDEN} text={`อยู่ในกลุ่ม${NAMES[trip.group]}ที่ปิดไว้`}>
        <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>
      </SmallSheet>
    )
  } else if (tile) screen = <ProvinceSheet key={tile} tileId={tile} trips={trips} shown={shown} onShowAll={onShowAll} onAdd={onAdd} locate={locate} />
  else if (lost) screen = <SmallSheet title={missing(path)} text="ลิงก์อาจไม่ถูกต้อง หรือไม่มีข้อมูลนี้ในเครื่อง" />

  return (
    <main ref={root} {...handlers}>
      {screen}
      {!tile && <Home {...filter} shown={shown} tiles={tiles} notice={notice} reminder={remind ? { onClose: onReminded } : undefined} onAdd={() => onAdd()} covered={!!screen} />}
      <p className="aside" role="status">{added && `วางทริป ${added.title} ที่${placeName(added.drop.id)}แล้ว`}</p>
      <MapView ref={map} scene={scene} onTapTile={onTapTile} drop={added?.drop} {...place} />
    </main>
  )
}
