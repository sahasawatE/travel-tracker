import { type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import './app.css'
import { type Draft, EMPTY, fromTrip, toTrip } from './data/draft.ts'
import { TILES } from './data/provinces.ts'
import { type Group, groupOf, LOCAL_GROUPS } from './data/groups.ts'
import { buildScene, contentOf, newestFirst, newId, placeName, type Trip } from './data/trips.ts'
import { type Insets, NO_INSETS, type Size } from './map/camera.ts'
import { type MapHandle, MapView } from './map/MapView.tsx'
import type { Drop } from './map/motion.ts'
import type { Scene } from './map/render.ts'
import { accountPath, addPath, backTo, cameFrom, current, editPath, editPlacePath, focusScreen, go, invitePath, isList, leaveForMap, tilePath, toBackup, tripPath, usePath } from './nav.ts'
import { ChoosePlace, TripForm } from './screens/AddTrip.tsx'
import type { BackupProps } from './screens/Backup.tsx'
import { Home } from './screens/Home.tsx'
import { Notice, SmallSheet } from './screens/pieces.tsx'
import { ProvinceSheet } from './screens/ProvinceSheet.tsx'
import { SignIn } from './screens/SignIn.tsx'
import { TripList } from './screens/TripList.tsx'
import { TripView } from './screens/TripView.tsx'
import { type Editing, type Join, keepTyped, NO_CODE, PROJECT, retry, type Sent, signIn, signOut, then, usePerson, useTrips } from './useTrips.ts'

const HIDDEN = 'ทริปนี้ซ่อนอยู่'
const NO_GROUP = 'เปิดทริปนี้ไม่ได้' // the trip is stored, but its group does not exist
const NONE: never[] = []
const missing = (path: string) => (path.startsWith('/t/') ? 'ไม่พบทริปนี้' : 'ไม่พบจังหวัดนี้')

/** Something in the form differs from the trip it began with. */
const changed = (e: Editing) => JSON.stringify(e.draft) !== JSON.stringify(fromTrip(e.seen))

const PAIR_MS = 500, PAIR_PX = 40 // two taps closer than this in time and place are a double one
/** Finds the second tap of a double one when the first has opened another screen, or opened or closed a dialog: it is not meant for what lies there now. */
function useSingleTaps(path: string) {
  type Press = { on: string; at: number; x: number; y: number }
  const presses = useRef<Press[]>([]) // the last two
  const shown = useRef(path) // not a dependency: a new isSecond would reach the map and redraw it
  useLayoutEffect(() => {
    shown.current = path
  }, [path])
  const now = () => `${shown.current} ${[...document.querySelectorAll('dialog[open]')].at(-1)?.className}` // the last: one may lie on another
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

/** Another person, or nobody, gets everything anew: no draft, no hidden group and no trip of the one before stays. */
export default function App({ groups = LOCAL_GROUPS }: { groups?: Group[] }) {
  const person = usePerson(), [first] = useState(person)
  return <Main key={person} local={groups} moved={person !== first} />
}

function Main({ local, moved }: { local: Group[]; moved: boolean }) {
  const data = useTrips(local), { source, groups, me, waiting, trouble, typed, code } = data
  const expired = trouble === 'signed-out'
  const at = usePath(), invited = PROJECT && at === invitePath
  const locked = PROJECT && (source === 'device' || trouble === 'uninvited') // nobody with an account: they may sign in or look at an invitation, and see nothing of what the device keeps
  const path = locked && !invited ? accountPath : at, stored = locked ? NONE : data.trips
  const outside = trouble === 'uninvited' && !invited && !data.joining && !data.followed
  useEffect(() => {
    if (outside) void signOut(code!.NOT_LISTED)
  }, [outside, code])
  const all = useMemo(() => new Set(groups.map(g => g.id)), [groups])
  const trips = useMemo(() => stored.filter(t => all.has(t.group)), [stored, all]) // what the screens show: each has a group with a name and a colour
  const [reminded, setReminded] = useState(false)
  const [draft, setDraft] = useState<Draft>(typed?.draft ?? EMPTY) // kept until it is saved, whatever screen comes in between
  const [edits, setEdits] = useState<Editing[]>(typed?.edits ?? []) // one for each trip, likewise kept until it is saved
  const [sent, setSent] = useState<Sent | undefined>(typed?.sent)
  const [saving, setSaving] = useState(false) // a new trip
  const refused = useRef({ why: '', until: 0 }) // since another trip is stored under its id
  const [late, setLate] = useState<{ title: string; text: string; path?: string }>() // the answer came after its screen was left. path: where to go on when nothing came of it
  const [failed, setFailed] = useState<{ key: string; group?: string; text: string }>() // on a group, after its page was left
  const [drop, setDrop] = useState<Drop>()
  const [said, setSaid] = useState({ text: '', n: 0 })
  const say = (text: string) => setSaid(({ n }) => ({ text, n: n + 1 }))
  /** key: of what was tried. Without a text: it has been done after all. */
  function fail(key: string, text?: string, group?: string) {
    if (!text) return setFailed(f => (f?.key === key ? undefined : f))
    setFailed({ key, group, text })
    say(text)
  }
  const [hidden, setHidden] = useState<string[]>([]) // not the ones shown: a group that comes new is on
  const visible = useMemo(() => new Set([...all].filter(id => !hidden.includes(id))), [all, hidden])
  const unhide = (id: string) => setHidden(ids => ids.filter(x => x !== id))
  useEffect(() => {
    const keep = () => {
      const worked = edits.filter(changed) // an untouched one would bring old content back
      const typed = JSON.stringify({ ...draft, tileId: undefined, group: undefined }) !== JSON.stringify(EMPTY) // chosen is not typed
      if (typed || worked.length) keepTyped({ draft, edits: worked, sent })
    }
    addEventListener('pagehide', keep)
    return () => removeEventListener('pagehide', keep)
  }, [draft, edits, sent])
  const root = useRef<HTMLElement>(null), { isSecond, handlers } = useSingleTaps(path)
  const shown = useMemo(() => newestFirst(trips, visible), [trips, visible])

  const isEdited = (t: Trip) => path === editPath(t.id) || path === editPlacePath(t.id)
  const kept = edits.find(e => isEdited(e.seen)) // also when the trip itself is gone by now
  const opened = kept ? undefined : trips.find(isEdited)
  const editing: Editing | undefined = kept ?? (opened && { seen: opened, draft: fromTrip(opened) })
  if (opened) setEdits(all => [...all, { seen: opened, draft: fromTrip(opened) }])
  // The form may have opened from a copy stored before the account was read again: untouched, it takes what has arrived since.
  const newer = kept && !changed(kept) ? trips.find(t => t.id === kept.seen.id) : undefined // none: deleted, and saving says so
  if (newer && JSON.stringify(newer) !== JSON.stringify(kept!.seen)) setEdits(all => all.map(e => (e.seen.id === newer.id ? { ...e, seen: newer, draft: fromTrip(newer) } : e)))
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
  const groupId = editing ? editing.draft.group : draft.group ?? trips.findLast(t => !me || t.createdBy === me.id)?.group ?? (groups.find(g => me && g.private) ?? groups[0])?.id // in an account never one that others see, unless this person used it last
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
  const onAccount = PROJECT && /^\/(account(\/move)?|g\/.+)$/.test(path), unready = (onAccount || invited) && (!code || !!data.arriving || onAccount && !!waiting)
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
    : trip ? (visible.has(trip.group) ? trip.title : HIDDEN) : tile ? placeName(tile) : stray ? NO_GROUP : lost && !waiting ? missing(path) : onAccount ? (locked || expired ? 'เข้าสู่ระบบ' : code?.titleOf(path, groups) ?? '') : invited ? 'คำชวนเข้ากลุ่ม' : ''
  useEffect(() => {
    document.title = name ? `${name} · Trip Tracker` : 'Trip Tracker'
  }, [name])

  const shows = `${path} ${stray} ${unready}` // a trip may lose its group while it is open
  const focused = useRef(moved ? '' : shows)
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

  const lateHere = late && (!late.path || late.path.startsWith(addPath())) // of a new trip
  const emptied = (d: Draft) => ({ ...EMPTY, tileId: d.tileId }) // the province was chosen since
  const isMine = (t: Trip & { createdBy?: string | null }) => !me || t.createdBy === me.id // only then it can go to another group
  function onAdd(tileId?: string) {
    if (tileId) choose(tileId)
    go(addPath(tileId), '.primary')
  }
  const stands = sent && stored.find(t => t.sourceId === sent.id)
  // Its form was left, and the draft is still this trip, for which another province may have been chosen since: it is not to be offered again.
  if (stands && !saving && path !== sent.path && contentOf({ ...stands, ...toTrip(draft, stands.tileId, draft.group ?? stands.group) }) === contentOf(stands)) {
    setSent(undefined)
    setLate({ title: stands.title, text: 'บันทึกแล้ว' })
    setDraft(emptied)
    code?.sendChosen(stands.id!)
  }
  const left = useRef(false) // the form, since saving was pressed
  useLayoutEffect(() => {
    left.current = true
  }, [path])
  /** One at a time, and the form takes nothing until the answer is there: so the draft is still the trip that was sent. */
  function onSave() {
    if (performance.now() < refused.current.until) return refused.current.why // a double tap: the person has not read it yet
    const id = sent && !sent.used ? sent.id : newId()
    const trip: Trip = { id, ...toTrip(draft, formTile!, group!.id) } // the form saves only with a group
    if (source === 'account') setSent({ id, path })
    left.current = false
    let used = false
    const answer = data.add(trip, () => { used = true })
    if (answer instanceof Promise) setSaving(true)
    if (lateHere) setLate(undefined)
    return then(answer, next => {
      const here = !left.current
      setSaving(false)
      if (typeof next === 'string') {
        if (used) {
          setSent({ id, path, used })
          refused.current = { why: next, until: performance.now() + PAIR_MS }
        }
        if (!here) setLate({ title: trip.title, text: next, path })
        return next
      }
      const land = () => {
        const on = new Set([...visible, trip.group])
        next.apply()
        unhide(trip.group)
        setSent(undefined)
        code?.sendChosen(next.trip.id)
        setLate(here ? undefined : { title: trip.title, text: 'บันทึกแล้ว' })
        setDraft(here ? EMPTY : emptied)
        say(`วางทริป ${trip.title} ที่${placeName(trip.tileId)}แล้ว`)
        if (here) setDrop({ id: trip.tileId, color: group!.color, from: buildScene(next.trips.filter(t => t.id !== next.trip.id), on, groups)[trip.tileId] })
      }
      if (here) leaveForMap(land, code?.hasChosen() ? tripPath(next.trip.id) : undefined) // there they show their progress
      else land()
      return null
    })
  }
  /** Goes on with what was written before, unless the trip has changed since. */
  function onEdit(id: string) {
    const now = data.refresh().find(t => t.id === id)
    if (!now) return toTitle(() => dropEdit(id)) // the screen says that it is missing
    const e = edits.find(e => e.seen.id === id)
    const left = !!e && contentOf(e.seen) === contentOf(now) && changed(e)
    setEdits([...edits.filter(other => other !== e), left ? { ...e, left } : { seen: now, draft: fromTrip(now) }])
    go(editPath(id), '#trip-menu')
  }
  const [restarts, setRestarts] = useState(0) // each one begins with a new form; a save must not, its form ignores a second press
  const onRestart = () => toTitle(() => {
    data.refresh()
    dropEdit(editedId!) // the form takes the stored one again
    setRestarts(n => n + 1)
  })
  function onUse() {
    if (!editing) return go(addPath(tile), '#use-place')
    changeEdit(e => ({ ...e, draft: { ...e.draft, tileId: tile } }))
    backTo(editPath(editing.seen.id))
  }
  function onSaveEdit({ seen, draft }: Editing) {
    const trip: Trip = { ...seen, ...toTrip(draft, draft.tileId!, group!.id, seen) }
    return then(data.edit(trip, seen), next => {
      const here = current() === path
      if (typeof next === 'string') {
        data.refresh()
        if (!here) setLate({ title: trip.title, text: next, path })
        return next
      }
      next.apply()
      unhide(trip.group)
      setLate(undefined)
      setEdits(all => all.filter(e => e.seen.id !== seen.id || (!here && JSON.stringify(e.draft) !== JSON.stringify(draft))))
      say(`บันทึกทริป ${trip.title} แล้ว`)
      if (here) backTo(tripPath(seen.id))
      return null
    })
  }
  function onDelete(seen: Trip) {
    return then(data.remove(seen), next => {
      const here = current() === path
      if (typeof next === 'string') {
        const now = data.refresh().find(t => t.id === seen.id)
        if (now) unhide(now.group) // else it would take the answer with it
        if (!here || !now) setLate({ title: seen.title, text: next, path })
        return next
      }
      const more = next.trips.some(t => t.tileId === seen.tileId && visible.has(t.group))
      const land = () => {
        next.apply()
        dropEdit(seen.id)
        say(`ลบทริป ${seen.title} แล้ว`)
      }
      if (here) leaveForMap(land, more ? tilePath(seen.tileId) : undefined)
      else land()
      return null
    })
  }
  const onClose = () => (editing ? backTo((choosing ? editPath : tripPath)(editing.seen.id)) : leaveForMap())
  const { onImport, onAddCopies } = data.backup
  const backup: BackupProps = {
    ...data.backup,
    onImport: onImport && (text => {
      const next = onImport(text)
      if (typeof next !== 'string' && next.added) setHidden([]) // what was added must show
      return next
    }),
    onAddCopies: onAddCopies && (copies => {
      const why = onAddCopies(copies)
      if (!why) setHidden([])
      return why
    }),
  }
  const toAccount = () => go(accountPath, '#account')
  const onSignIn = (join?: Join) => signIn(at === accountPath ? cameFrom() : at, { draft, edits, sent, join })
  const onSignOut = () => leaveForMap(signOut)
  const toSignIn = expired ? () => go(accountPath, '#sign-in') : undefined
  const lateText = late && <>ทริป <bdi>{late.title}</bdi> {late.text}</>
  function onLate() {
    setLate(undefined)
    go(late!.path!, '#account')
  }
  const filter = { trips, groups, visible, onToggle, onShowAll }
  const again = toSignIn ? <button type="button" id="sign-in" className="second" onClick={toSignIn}>เข้าสู่ระบบอีกครั้ง</button>
    : trouble && <button type="button" className="second" onClick={() => toTitle(retry)}>ลองใหม่</button>
  // the draft may be this trip with a correction that has been made there by now
  const note = lateHere ? lateText : sent?.used && stands && <>ทริป <bdi>{stands.title}</bdi> บันทึกแล้ว วางหมุดอีกครั้งเฉพาะถ้าเป็นคนละทริป</>

  let screen // stays empty on home
  if (onAccount && (locked || expired)) {
    screen = <SignIn expired={expired} problem={trouble === 'uninvited' ? code!.NOT_LISTED : data.problem} onSignOut={onSignOut} onSignIn={onSignIn} />
  } else if (unready || waiting && (lost || isList(path) || (data.arriving && path !== '/'))) screen = (
    <SmallSheet title={invited ? name : 'ทริปในบัญชี'} text={trouble && !code ? NO_CODE : !invited && waiting || (trouble ? 'โหลดหน้านี้ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : 'กำลังโหลด')}>
      {again}
      {onAccount && !data.arriving && <button type="button" className="second" onClick={onSignOut}>ออกจากระบบ</button>}
    </SmallSheet>
  )
  else if (onAccount && code) screen = <code.InAccount {...{ path, data, local, backup, say, fail, onSignOut }} />
  else if (invited && code) screen = <code.Invite signedIn={source === 'account' && !expired} say={say} fail={fail} name={me?.name} problem={data.problem} join={data.join} onSignIn={onSignIn} />
  else if (choosing) screen = <ChoosePlace {...{ trips, seen, waiting, onClose, onUse }} tileId={tile} state={tile ? tiles[tile] : undefined} onChoose={choose} />
  else if (formTile) {
    const onPlace = () => {
      choose(formTile)
      toPlace()
    }
    screen = editing
      ? <TripForm key={`${restarts} ${editedId}`} {...{ trips, seen, group, waiting, me, onClose, onPlace }} groups={isMine(editing.seen) ? groups : groups.filter(g => g.id === editing.seen.group)} onSignIn={toSignIn} tileId={formTile} draft={editing.draft} onSave={() => onSaveEdit(editing)}
          onRestart={editing.left ? onRestart : undefined} onChange={change => changeEdit(e => ({ ...e, draft: change(e.draft) }))} />
      : <TripForm {...{ trips, draft, groups, group, waiting, saving, onSave, me, onClose, onPlace }} note={note} lost={me && code && <code.PhotoLoss />} photos={me && code && <code.PhotoField />} onSignIn={toSignIn} tileId={formTile} onChange={change => setDraft(d => change({ ...d, group: groupId }))} /> // the group it shows is chosen from now on
  } else if (isList(path)) screen = <TripList {...filter} {...{ shown, backup }} />
  else if (trip && visible.has(trip.group)) {
    const mayChange = isMine(trip) || groupOf(trip, groups).owner === me!.id
    screen = <TripView key={trip.id} trip={trip} group={groupOf(trip, groups)} mayChange={mayChange} onEdit={() => onEdit(trip.id)} onDelete={() => onDelete(trip)}
      {...(me && code && { photos: <code.Photos trip={trip} mayChange={mayChange} onSignIn={toSignIn} />, along: <code.PhotoCount trip={trip.id} /> })} />
  }
  else if (trip) {
    screen = (
      <SmallSheet title={HIDDEN} text={<>อยู่ในกลุ่ม<bdi>{groupOf(trip, groups).name}</bdi>ที่ปิดไว้</>}>
        <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>
      </SmallSheet>
    )
  } else if (tile) screen = <ProvinceSheet key={tile} tileId={tile} trips={trips} groups={groups} shown={shown} waiting={waiting} onShowAll={onShowAll} onAdd={onAdd} locate={locate} />
  else if (stray) screen = <SmallSheet title={NO_GROUP} text="ทริปยังเก็บอยู่ในเครื่องนี้ แต่กลุ่มของทริปไม่มีแล้ว" />
  else if (lost) screen = <SmallSheet title={missing(path)} text={source === 'account' ? 'ทริปอาจถูกลบ หรือคุณไม่ได้อยู่ในกลุ่มของทริปนี้' : 'ลิงก์อาจไม่ถูกต้อง หรือไม่มีข้อมูลนี้ในเครื่อง'} />

  return (
    <main ref={root} {...handlers}>
      {screen}
      {!tile && (
        <Home {...filter} {...{ shown, tiles, waiting }} covered={!!screen} onAdd={() => onAdd()} takesFile={!!onImport} more={me && code && <code.NewGroupChip />} account={PROJECT ? { name: me?.name ?? '', onOpen: toAccount } : undefined}>
          {data.notice && <p className="notice">{data.notice}</p>}
          {stored.length > trips.length && <p className="notice">มี {stored.length - trips.length} ทริปที่ไม่แสดง เพราะกลุ่มของทริปไม่มีแล้ว ทริปยังเก็บอยู่ในเครื่องนี้</p>}
          {data.forgets && !reminded && (
            <Notice text="Safari อาจลบทริปในเครื่องนี้ ถ้าไม่ได้ใช้เว็บนี้เกิน 7 วัน" action="สำรองข้อมูล" id="open-backup" onAction={toBackup} onClose={() => toTitle(() => setReminded(true))} />
          )}
          {late && <Notice text={lateText} {...(late.path ? { action: 'เปิดดู', onAction: onLate } : { onClose: () => toTitle(() => setLate(undefined)) })} />}
          {failed && <Notice text={<>{failed.group && <>กลุ่ม <bdi>{failed.group}</bdi> </>}{failed.text}</>} onClose={() => toTitle(() => setFailed(undefined))} />}
          {trouble && source === 'account' ? !expired && <Notice text={waiting ?? `${code ? 'เชื่อมต่อไม่ได้' : NO_CODE} กำลังแสดงข้อมูลล่าสุดที่โหลดไว้`} action="ลองใหม่" onAction={() => toTitle(retry)} />
            : waiting && <p className="notice" role="status">{waiting}</p>}
          {source === 'account' && code && <code.Notices {...{ data, toSignIn, toTitle }} />}
        </Home>
      )}
      {data.shut && code && <code.Shut names={data.shut} toTitle={toTitle} />}
      <p className="aside" role="status"><span key={said.n}>{said.text}</span></p>
      <MapView ref={map} inert={locked} scene={scene} onTapTile={onTapTile} drop={drop} {...place} />
    </main>
  )
}
