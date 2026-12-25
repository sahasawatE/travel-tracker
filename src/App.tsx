import { type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './app.css'
import { type Draft, EMPTY, fromTrip, toTrip } from './data/draft.ts'
import { TILES } from './data/provinces.ts'
import { type Group, groupOf, LOCAL_GROUPS } from './data/groups.ts'
import { digest, importTrips, lastDownloaded, noteDownload, readAll } from './data/backup.ts'
import { SAMPLE } from './data/sample.ts'
import { addCopies, addTrip, buildScene, contentOf, loadTrips, newestFirst, newId, placeName, removeTrip, type Trip, updateTrip } from './data/trips.ts'
import { type Insets, NO_INSETS, type Size } from './map/camera.ts'
import { type MapHandle, MapView } from './map/MapView.tsx'
import type { Drop } from './map/motion.ts'
import type { Scene } from './map/render.ts'
import { addPath, backTo, editPath, editPlacePath, focusScreen, go, isList, leaveForMap, tilePath, tripPath, usePath } from './nav.ts'
import { ChoosePlace, TripForm } from './screens/AddTrip.tsx'
import type { BackupProps } from './screens/Backup.tsx'
import { Home } from './screens/Home.tsx'
import { SmallSheet } from './screens/pieces.tsx'
import { ProvinceSheet } from './screens/ProvinceSheet.tsx'
import { TripList } from './screens/TripList.tsx'
import { TripView } from './screens/TripView.tsx'

const HIDDEN = 'ทริปนี้ซ่อนอยู่'
const NO_GROUP = 'เปิดทริปนี้ไม่ได้' // the trip is stored, but its group does not exist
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
  changed: 'บันทึกไม่ได้ ทริปนี้ถูกแก้ไขจากแท็บอื่นแล้ว คัดลอกสิ่งที่พิมพ์ไว้ แล้วย้อนกลับไปแก้ไขจากฉบับล่าสุด',
  gone: 'บันทึกไม่ได้ ทริปนี้ถูกลบจากแท็บอื่นแล้ว สิ่งที่พิมพ์ไว้ยังอยู่ในหน้านี้',
}
const NOT_DELETED = {
  full: 'ลบไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'ลบไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
  changed: 'ยังไม่ได้ลบ ทริปนี้ถูกแก้ไขจากแท็บอื่นแล้ว ดูฉบับล่าสุดก่อน',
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
function edit(trip: Trip, seen: Trip, shown: Trip[]): ReturnType<typeof updateTrip> {
  if (DEMO) return { trips: shown.map(t => (t.id === seen.id ? trip : t)), damaged: false }
  return inStorage(s => updateTrip(s, trip, seen), 'unreadable')
}
function remove(seen: Trip, shown: Trip[]): ReturnType<typeof removeTrip> {
  if (DEMO) return { trips: shown.filter(t => t.id !== seen.id), damaged: false }
  return inStorage(s => removeTrip(s, seen), 'unreadable')
}

/** seen: the trip as it was when its form opened. picked: the province looked at in the step that changes it. left: its form was left without saving, and opened again. */
type Editing = { seen: Trip; draft: Draft; picked?: string; left?: boolean }

const PAIR_MS = 500, PAIR_PX = 40 // two taps closer than this in time and place are a double one
/** Finds the second tap of a double one when the first has opened another screen, or opened or closed a dialog: it is not meant for what lies there now. */
function useSingleTaps(path: string) {
  type Press = { on: string; at: number; x: number; y: number }
  const presses = useRef<Press[]>([]) // the last two
  const shown = useRef(path) // not a dependency: a new isSecond would reach the map and redraw it
  useLayoutEffect(() => {
    shown.current = path
  }, [path])
  const now = () => `${shown.current} ${document.querySelector('dialog[open]')?.className}`
  const isSecond = useCallback((clicks = 1) => { // clicks: as the browser counts them
    const [first, second] = presses.current
    if (!second || first.on === now()) return false
    if (clicks === 1 && second.at - first.at > PAIR_MS || Math.hypot(second.x - first.x, second.y - first.y) > PAIR_PX) return false
    second.on = first.on // a third one is not meant either
    return true
  }, [])
  const handlers = {
    onPointerDownCapture({ timeStamp: at, clientX: x, clientY: y }: PointerEvent) {
      presses.current = [...presses.current.slice(-1), { on: now(), at, x, y }]
    },
    onClickCapture(e: MouseEvent) {
      if (!e.detail || !isSecond(e.detail)) return // detail 0: a key
      e.preventDefault()
      e.stopPropagation()
    },
  }
  return { isSecond, handlers }
}

export default function App({ groups = LOCAL_GROUPS }: { groups?: Group[] }) {
  const [{ trips: stored, damaged, blocked }, setStored] = useState(load)
  const all = useMemo(() => new Set(groups.map(g => g.id)), [groups])
  const trips = useMemo(() => stored.filter(t => all.has(t.group)), [stored, all]) // what the screens show: each has a group with a name and a colour
  // one at a time: the demo reads no storage, and a blocked one holds nothing that could be damaged
  const notice = DEMO ? 'นี่คือทริปตัวอย่าง ทริปที่เพิ่มจะไม่ถูกเก็บไว้'
    : blocked ? 'เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้ ทริปที่เพิ่มจะบันทึกไม่ได้'
      : damaged ? 'อ่านทริปบางรายการไม่ได้ ข้อมูลเดิมยังเก็บไว้ในเครื่องนี้' : undefined
  const [downloaded, setDownloaded] = useState(() => (DEMO ? undefined : inStorage(s => lastDownloaded(s, stored), undefined)))
  const [reminded, setReminded] = useState(false)
  const backedUp = useMemo(() => digest(stored) === downloaded, [stored, downloaded])
  const remind = FORGETS && !notice && !reminded && stored.length > 0 && !backedUp
  const [draft, setDraft] = useState<Draft>(EMPTY) // kept until it is saved, whatever screen comes in between
  const [edits, setEdits] = useState<Editing[]>([]) // one for each trip, likewise kept until it is saved
  const [drop, setDrop] = useState<Drop>()
  const [said, setSaid] = useState({ text: '', n: 0 })
  const say = (text: string) => setSaid(({ n }) => ({ text, n: n + 1 }))
  const [hidden, setHidden] = useState<string[]>([]) // not the ones shown: a group that comes new is on
  const visible = useMemo(() => new Set([...all].filter(id => !hidden.includes(id))), [all, hidden])
  const unhide = (id: string) => setHidden(ids => ids.filter(x => x !== id))
  const path = usePath()
  const root = useRef<HTMLElement>(null), { isSecond, handlers } = useSingleTaps(path)
  const shown = useMemo(() => newestFirst(trips, visible), [trips, visible])

  const isEdited = (t: Trip) => path === editPath(t.id) || path === editPlacePath(t.id)
  const kept = edits.find(e => isEdited(e.seen)) // also when the trip itself is gone by now
  const opened = kept ? undefined : trips.find(isEdited)
  const editing: Editing | undefined = kept ?? (opened && { seen: opened, draft: fromTrip(opened) })
  if (opened) setEdits(all => [...all, { seen: opened, draft: fromTrip(opened) }])
  const seen = editing?.seen, editedId = seen?.id
  const landed = drop?.id
  // the form shows the edited trip as a layer above the others
  const tiles = useMemo(() => buildScene(trips.filter(t => t.id !== editedId), visible, groups, landed), [trips, editedId, visible, groups, landed])

  const trip = useMemo(() => trips.find(t => tripPath(t.id) === path), [trips, path])
  const choosing = path === addPath() || (!!editing && path === editPlacePath(editing.seen.id))
  const formTile = choosing ? undefined : editing ? editing.draft.tileId : TILES.find(t => addPath(t.id) === path)?.id
  const adding = choosing || !!formTile
  const tile = choosing ? (editing ? editing.picked ?? editing.draft.tileId : draft.tileId) : trip?.tileId ?? formTile ?? TILES.find(t => tilePath(t.id) === path)?.id
  const lifted = !trip && !adding && !!tile && tile in tiles
  const groupId = editing ? editing.draft.group : draft.group ?? trips.at(-1)?.group ?? groups[0]?.id
  const group = groups.find(g => g.id === groupId) // none when the chosen one is gone: another might show the trip to others

  // Size, insets and focus reach the map together: apart, it would start a move to the wrong place.
  const [place, setPlace] = useState<{ size?: Size; insets: Insets; focus?: string; most?: number }>({ insets: NO_INSETS, focus: tile })
  const label = tile && place.most ? placeName(tile) : undefined // where the map shows only this tile, the screen names it
  const scene = useMemo<Scene>(() => ({
    tiles, selected: tile ?? null, lifted, names: choosing,
    pick: adding && tile ? { id: tile, color: group?.color ?? 'none', layer: !choosing, label } : undefined,
  }), [tiles, tile, lifted, choosing, adding, group?.color, label])
  const stray = !editing && stored.some(t => !all.has(t.group) && (isEdited(t) || path === tripPath(t.id)))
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

  const name = editing ? 'แก้ไขทริป' : adding ? 'เพิ่มทริป' : isList(path) ? 'รายการ'
    : trip ? (visible.has(trip.group) ? trip.title : HIDDEN) : tile ? placeName(tile) : stray ? NO_GROUP : lost ? missing(path) : ''
  useEffect(() => {
    document.title = name ? `${name} · Trip Tracker` : 'Trip Tracker'
  }, [name])

  const shows = `${path} ${stray}` // a trip may lose its group while it is open
  const focused = useRef(shows)
  useEffect(() => {
    if (focused.current === shows) return // the first screen takes no focus
    focused.current = shows
    focusScreen(root.current!)
  }, [shows])

  const map = useRef<MapHandle>(null)
  const locate = useCallback<MapHandle['locate']>(id => map.current?.locate(id) ?? null, [])
  const changeEdit = useCallback((change: (e: Editing) => Editing) => setEdits(all => all.map(e => (e.seen.id === editedId ? change(e) : e))), [editedId])
  const dropEdit = (id: string) => setEdits(all => all.filter(e => e.seen.id !== id))
  const choose = useCallback((tileId: string) => {
    if (editedId) changeEdit(e => ({ ...e, picked: tileId }))
    else setDraft(d => ({ ...d, tileId }))
  }, [editedId, changeEdit])
  const toPlace = useCallback(() => (editedId ? go(editPlacePath(editedId), '.place button') : backTo(addPath())), [editedId])
  const onTapTile = useCallback((id: string) => {
    if (isSecond()) return
    if (adding) {
      if (id === formTile) return
      choose(id)
      if (formTile) toPlace() // not taken over at once: a slip of the finger would send the trip to the wrong province
      return
    }
    const here = shown.filter(t => t.tileId === id)
    go(here.length === 1 ? tripPath(here[0].id) : tilePath(id))
  }, [shown, adding, formTile, choose, toPlace, isSecond])
  const onToggle = (id: string) => setHidden(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
  /** For a change that takes away the button that has the focus. */
  function toTitle(change: () => void) {
    flushSync(change)
    root.current!.querySelector('h1')!.focus()
  }
  const onShowAll = () => toTitle(() => setHidden([]))

  function onAdd(tileId?: string) {
    if (tileId) choose(tileId)
    go(addPath(tileId), '.primary')
  }
  function onSave(): string | null {
    const trip: Trip = { id: newId(), ...toTrip(draft, formTile!, group!.id) } // the form saves only with a group
    const next = store(trip, stored)
    if (typeof next === 'string') return FAILURES[next]
    if (!DEMO) askToKeep()
    leaveForMap(() => {
      const on = new Set([...visible, trip.group])
      setStored({ ...next, damaged: damaged || next.damaged })
      unhide(trip.group)
      setDraft(EMPTY)
      say(`วางทริป ${trip.title} ที่${placeName(trip.tileId)}แล้ว`)
      setDrop({ id: trip.tileId, color: group!.color, from: buildScene(next.trips.filter(t => t.id !== trip.id), on, groups)[trip.tileId] })
    })
    return null
  }
  /** Takes over what other tabs have stored since. */
  function refresh(): Trip[] {
    const now = DEMO ? undefined : load()
    if (!now || now.blocked) return stored
    setStored({ ...now, damaged: damaged || now.damaged })
    return now.trips
  }
  /** Goes on with what was written before, unless the trip has changed since. */
  function onEdit(id: string) {
    const now = refresh().find(t => t.id === id)
    if (!now) return toTitle(() => dropEdit(id)) // the screen says that it is missing
    const e = edits.find(e => e.seen.id === id)
    const left = !!e && contentOf(e.seen) === contentOf(now) && JSON.stringify(e.draft) !== JSON.stringify(fromTrip(e.seen))
    setEdits([...edits.filter(other => other !== e), left ? { ...e, left } : { seen: now, draft: fromTrip(now) }])
    go(editPath(id), '#trip-menu')
  }
  const [restarts, setRestarts] = useState(0) // each one begins with a new form; a save must not, its form ignores a second press
  const onRestart = () => toTitle(() => {
    refresh()
    dropEdit(editedId!) // the form takes the stored one again
    setRestarts(n => n + 1)
  })
  function onUse() {
    if (!editing) return go(addPath(tile), '#use-place')
    changeEdit(e => ({ ...e, draft: { ...e.draft, tileId: tile } }))
    backTo(editPath(editing.seen.id))
  }
  function onSaveEdit({ seen, draft }: Editing): string | null {
    const trip: Trip = { ...seen, ...toTrip(draft, draft.tileId!, group!.id, seen) }
    const next = edit(trip, seen, stored)
    if (typeof next === 'string') {
      if (next === 'changed' || next === 'gone') refresh()
      return FAILURES[next]
    }
    setStored({ ...next, damaged: damaged || next.damaged })
    unhide(trip.group)
    dropEdit(seen.id)
    say(`บันทึกทริป ${trip.title} แล้ว`)
    backTo(tripPath(seen.id))
    return null
  }
  function onDelete(seen: Trip): string | null {
    const next = remove(seen, stored)
    if (typeof next === 'string') {
      const now = next === 'changed' && refresh().find(t => t.id === seen.id)
      if (now) unhide(now.group) // else it would take the answer with it
      return NOT_DELETED[next]
    }
    const more = next.trips.some(t => t.tileId === seen.tileId && visible.has(t.group))
    leaveForMap(() => {
      setStored({ ...next, damaged: damaged || next.damaged })
      dropEdit(seen.id)
      say(`ลบทริป ${seen.title} แล้ว`)
    }, more ? tilePath(seen.tileId) : undefined)
    return null
  }
  const onClose = () => (editing ? backTo((choosing ? editPath : tripPath)(editing.seen.id)) : leaveForMap())
  const backup: BackupProps = {
    demo: DEMO,
    read: () => (DEMO ? { trips: stored, unreadable: [] } : inStorage(readAll, null)),
    onSaved(saved) {
      if (DEMO) return
      inStorage(s => noteDownload(s, saved), undefined)
      setDownloaded(digest(saved))
      refresh() // the file may hold trips added in another tab
    },
    onImport(text) {
      const next = inStorage(s => importTrips(s, text), 'unreadable')
      if (typeof next === 'string') return REFUSALS[next]
      setStored({ trips: next.trips, damaged: damaged || next.damaged })
      if (next.added) {
        askToKeep()
        setHidden([]) // what was added must show
      }
      return next
    },
    onAddCopies(copies) {
      const next = inStorage(s => addCopies(s, copies), 'unreadable')
      if (typeof next === 'string') return REFUSALS[next]
      setStored({ ...next, damaged: damaged || next.damaged })
      setHidden([])
      return null
    },
  }
  const onReminded = () => toTitle(() => setReminded(true))
  const filter = { trips, groups, visible, onToggle, onShowAll }

  let screen // stays empty on home
  if (choosing) screen = <ChoosePlace {...{ trips, seen, onClose, onUse }} tileId={tile} state={tile ? tiles[tile] : undefined} onChoose={choose} />
  else if (formTile) {
    const onPlace = () => {
      choose(formTile)
      toPlace()
    }
    screen = editing
      ? <TripForm key={`${restarts} ${editedId}`} {...{ trips, seen, groups, group, onClose, onPlace }} tileId={formTile} draft={editing.draft} onSave={() => onSaveEdit(editing)}
          onRestart={editing.left ? onRestart : undefined} onChange={change => changeEdit(e => ({ ...e, draft: change(e.draft) }))} />
      : <TripForm {...{ trips, draft, groups, group, onSave, onClose, onPlace }} tileId={formTile} onChange={change => setDraft(d => change({ ...d, group: groupId }))} /> // the group it shows is chosen from now on
  } else if (isList(path)) screen = <TripList {...filter} {...{ shown, backup }} />
  else if (trip && visible.has(trip.group)) screen = <TripView key={trip.id} trip={trip} group={groupOf(trip, groups)} onEdit={() => onEdit(trip.id)} onDelete={() => onDelete(trip)} />
  else if (trip) {
    screen = (
      <SmallSheet title={HIDDEN} text={`อยู่ในกลุ่ม${groupOf(trip, groups).name}ที่ปิดไว้`}>
        <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>
      </SmallSheet>
    )
  } else if (tile) screen = <ProvinceSheet key={tile} tileId={tile} trips={trips} groups={groups} shown={shown} onShowAll={onShowAll} onAdd={onAdd} locate={locate} />
  else if (stray) screen = <SmallSheet title={NO_GROUP} text="ทริปยังเก็บอยู่ในเครื่องนี้ แต่กลุ่มของทริปไม่มีแล้ว" />
  else if (lost) screen = <SmallSheet title={missing(path)} text="ลิงก์อาจไม่ถูกต้อง หรือไม่มีข้อมูลนี้ในเครื่อง" />

  return (
    <main ref={root} {...handlers}>
      {screen}
      {!tile && <Home {...filter} shown={shown} tiles={tiles} notice={notice} unknown={stored.length - trips.length} reminder={remind ? { onClose: onReminded } : undefined} onAdd={() => onAdd()} covered={!!screen} />}
      <p className="aside" role="status"><span key={said.n}>{said.text}</span></p>
      <MapView ref={map} scene={scene} onTapTile={onTapTile} drop={drop} {...place} />
    </main>
  )
}
