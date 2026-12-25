import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type Kind, type Me, type Moved, othersIn, ownLike, placed, type Plan, type Refused, seenAsShown, type Seen, type Target, type Targets } from '../data/account.ts'
import type { Group } from '../data/groups.ts'
import { putAside, tidied } from '../data/move.ts'
import { formatDates, placeName, type Trip } from '../data/trips.ts'
import { leaveForMap, tripPath } from '../nav.ts'
import { ask, onTold } from '../session.ts'
import { retry } from '../useTrips.ts'
import { Back, Link, Meeple } from './pieces.tsx'

const NEW = 'new' // no id of a group
const MAX_NAMES = 8, PAIR_MS = 500 // PAIR_MS: a tap that soon is the second one of two
const BUSY = 'การย้ายที่เริ่มไว้ก่อนยังไม่จบ รอสักครู่แล้วกดอีกครั้ง'
const CHANGED = 'ทริปในเครื่องนี้เพิ่งเปลี่ยนไป ตรวจจำนวนแล้วกดอีกครั้ง'
const OTHERWISE = 'ยังไม่ได้ส่งทริป กลุ่ม คนที่จะเห็น หรือทริปในบัญชีเพิ่งเปลี่ยนไป ตรวจด้านบนแล้วกดอีกครั้ง'

/** One at a time, whatever tab or screen began it. undefined: another is under way. */
const alone = <T,>(job: () => Promise<T>): Promise<T | undefined> =>
  navigator.locks ? navigator.locks.request('trips.move', { ifAvailable: true }, lock => (lock ? job() : undefined)) : job() // none over plain http

function whoSees(group: Group | undefined, seen: Seen, me: Me) {
  if (group?.private) return 'เห็นเฉพาะคุณ'
  const others = othersIn(group, seen, me.id)
  if (!others.length) return 'ตอนนี้เห็นเฉพาะคุณ ใครเข้ากลุ่มทีหลังจะเห็นด้วย'
  return <>คนที่จะเห็น: คุณ{others.slice(0, MAX_NAMES).map(p => <span key={p.id}>, <bdi>{p.name}</bdi></span>)}{others.length > MAX_NAMES && ` และอีก ${others.length - MAX_NAMES} คน`} และใครที่เข้ากลุ่มทีหลัง</>
}
/** Its name; with who is in it and how many trips when another has that name too. */
function nameOf(id: string, seen: Seen & Partial<Plan>, me: Me): string {
  const group = seen.groups.find(g => g.id === id)
  if (!group) return 'กลุ่มอื่น'
  if (seen.groups.filter(g => g.name === group.name).length === 1) return group.name
  const others = othersIn(group, seen, me.id).map(p => p.name), more = others.length - 3
  const people = others.length ? ['คุณ', ...others.slice(0, 3)].join(', ') + (more > 0 ? ` และอีก ${more} คน` : '') : 'เฉพาะคุณ'
  return `${group.name} (${people}${seen.sizes ? `, ${seen.sizes.get(id) ?? 0} ทริป` : ''})`
}
const sum = (counts: Map<string, number>) => [...counts.values()].reduce((a, b) => a + b, 0)
const list = (counts: Map<string, number>, { groups, viewers }: Seen, me: Me) => [...counts].map(([id, n]) => `${nameOf(id, { groups, viewers }, me)} ${n} ทริป`).join(', ')

const SAFE = 'ย้ายเข้าบัญชีไม่ได้ ทริปยังอยู่ในเครื่องนี้ครบ'
/** What to do about each, in the order they are listed. A full group is told above them. */
const ADVICE: Record<Exclude<Kind, 'full'>, (home: string) => string> = {
  edit: () => 'ถ้าจะแก้ ให้ออกจากระบบ แก้ทริปในเครื่องนี้ แล้วเข้าสู่ระบบและย้ายอีกครั้ง',
  differs: () => 'ถ้าฉบับในบัญชีถูกแล้ว ไม่ต้องทำอะไร ถ้าฉบับในเครื่องนี้ถูกกว่า เปิดทริปในบัญชี แก้ให้ตรงกัน แล้วย้ายอีกครั้ง',
  theirs: home => `คนอื่นในกลุ่มเพิ่มทริปนี้ไว้ ถ้าจะเก็บฉบับในเครื่องนี้ด้วย กด เลือกกลุ่มอีกครั้ง แล้วเลือก ${home}`,
  target: () => 'กด เลือกกลุ่มอีกครั้ง แล้วเลือกกลุ่มอื่น ถ้ายังไม่ได้ ทริปยังอยู่ในเครื่องนี้ครบ',
  again: () => 'ย้ายอีกครั้งได้ ทริปจะไม่ซ้ำ',
  left: () => SAFE,
  stuck: () => SAFE,
}
/** The fields in which the trip of the device is not as in the account, with what the device has: that is not to be seen while signed in. */
const differences = (t: Trip, there: Trip) => ([
  ['ชื่อ', x => x.title], ['จังหวัด', x => placeName(x.tileId)], ['วันที่', x => formatDates(x.start, x.end)],
  ['คนไปด้วย', x => x.people.join(', ')], ['จุดแวะ', x => x.stops.join(', ')], ['บันทึก', x => x.note],
] as [string, (x: Trip) => string][]).filter(([, of]) => of(tidied(t)) !== of(tidied(there))).map(([field, of]) => <small key={field} style={{ whiteSpace: 'pre-wrap' }}>{field}ในเครื่องนี้: {of(t) || 'ไม่มี'}</small>)

function Item({ trip: t, seen, me }: { trip: Refused; seen: Seen; me: Me }) {
  const why = t.kind === 'target' ? 'กลุ่มที่เลือกไม่รับทริปนี้' : t.kind === 'left' ? 'อยู่ในบัญชีแล้ว ในกลุ่มที่คุณออกมาแล้ว' : 'ไม่เห็นทริปนี้ในบัญชีหลังย้าย'
  return (
    <li className="words" style={{ padding: '10px 0' }}>
      <strong><bdi>{t.title || 'ไม่มีชื่อ'}</bdi></strong>
      <small>{placeName(t.tileId)} · {t.there ? `อยู่ในกลุ่ม ${nameOf(t.there.group, seen, me)} แล้ว แต่รายละเอียดไม่ตรงกัน` : t.why ?? why}</small>
      {t.there && <>
        {differences(t, t.there)}
        <span style={{ marginTop: 8 }}><Link to={tripPath(t.there.id)} className="second">เปิดทริปในบัญชี</Link></span>
      </>}
    </li>
  )
}

type Props = {
  me: Me
  local: Group[]
  trips: Trip[] // of the device
  recount: () => Trip[] // as they are stored now; they come as trips too
}

export function MoveTrips({ me, local, trips, recount }: Props) {
  const [plan, setPlan] = useState<Plan | string>() // string: why there is none
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [done, setDone] = useState<number>() // while it runs
  const [failure, setFailure] = useState<string>()
  const [result, setResult] = useState<Moved & { more: number; kept: boolean }>() // more: trips added or edited meanwhile; kept: the storage was full
  const hint = useId(), sheet = useRef<HTMLDivElement>(null), running = useRef<AbortController>(undefined), unread = useRef(0) // until when the new state cannot have been read
  const busy = done !== undefined

  const onOpen = useEffectEvent(recount)
  useEffect(() => {
    onOpen() // another tab may have changed them
    return () => running.current?.abort()
  }, [])
  useEffect(() => {
    if (plan) return
    let here = true
    void ask(code => code.loadPlan(), 'look', found => found).then(found => here && setPlan(found))
    return () => { here = false }
  }, [plan])

  const known = typeof plan === 'object' ? plan : undefined
  const parts = local.map(group => ({ group, count: trips.filter(t => t.group === group.id).length })).filter(p => p.count)
  const options = known?.groups ?? []
  /** The account group for one of the device: as chosen, else one of the same kind, else a new one. */
  function target(group: Group): Target {
    if (group.private) return options.find(g => g.private)?.id ?? ''
    const choice = chosen[group.id]
    return choice && options.some(g => g.id === choice) ? choice : ownLike(group, options, me.id)?.id ?? group
  }
  const to: Targets = Object.fromEntries(parts.map(({ group }) => [group.id, target(group)]))
  /** For a change that takes away the button that has the focus. */
  function toTitle(change: () => void) {
    flushSync(change)
    sheet.current!.querySelector('h2')?.focus()
  }

  /** After a move that stopped: what has gone already. Not taken when somebody else would see trips by now, as that must not change unnoticed. */
  async function lookAgain() {
    const found = await ask(code => code.loadPlan(), 'look', plan => plan)
    if (typeof found === 'string' || running.current) return
    setPlan(shown => typeof shown === 'object' && seenAsShown({ ...to, ...Object.fromEntries(shown.groups.map(g => [g.id, g.id])) }, shown, found, me.id) ? found : shown)
  }
  async function move() {
    if (busy || !known || performance.now() < unread.current) return
    setFailure(undefined)
    if (JSON.stringify(recount()) !== JSON.stringify(trips)) return setFailure(CHANGED) // what the person read is not what would move
    const { signal } = running.current = new AbortController()
    setDone(0)
    const answer = await ask(code => alone(() => code.moveTrips(trips, to, known, { signal, onStep: setDone })), 'move', moved => {
      if (!moved) return BUSY
      if ('rows' in moved) return moved
      const failed = new Set(moved.failed.map(t => t.id)), kept = !putAside(localStorage, trips.filter(t => !failed.has(t.id)), me.id)
      const left = recount().length
      onTold() // what is left has just been said, and stays on the account screen
      retry() // the map shows them now
      return { ...moved, kept, more: kept ? 0 : left - failed.size }
    })
    running.current = undefined
    if (typeof answer === 'string') {
      setFailure(answer)
      setDone(undefined)
      void lookAgain()
    } else if ('rows' in answer) {
      unread.current = performance.now() + PAIR_MS
      setPlan(answer)
      setFailure(OTHERWISE)
      setDone(undefined)
    } else toTitle(() => {
      setResult(answer)
      setDone(undefined)
    })
  }
  const onAgain = () => toTitle(() => {
    setResult(undefined)
    setPlan(undefined)
  })

  let content
  if (result) {
    const { moved, already, failed, seen: { groups, viewers }, more, kept } = result, seen = { groups, viewers }, full = failed.filter(t => t.kind === 'full').length, bad = failed.length - full
    const home = groups.find(g => g.private)!.id
    const elsewhere = failed.some(t => ['theirs', 'target', 'full'].includes(t.kind) && !local.find(g => g.id === t.group)?.private) // another group helps, and can be chosen
    content = (
      <div className="fields result">
        <h2 tabIndex={-1}>ย้ายขึ้นบัญชีแล้ว {moved} ทริป</h2>
        {already.size > 0 && <p>อยู่ในบัญชีก่อนแล้ว {sum(already)} ทริป และยังอยู่ที่เดิม: {list(already, seen, me)}</p>}
        {kept && <p className="error">พื้นที่ในเครื่องเต็ม ทริปที่ย้ายแล้วจึงยังแสดงในเครื่องนี้ด้วย ย้ายอีกครั้งได้ ทริปจะไม่ซ้ำ</p>}
        {groups.map(g => ({ ...g, left: failed.filter(t => t.into === g.id).length })).filter(g => g.left).map(g => (
          <p key={g.id} className="error">กลุ่ม {nameOf(g.id, seen, me)} มีครบ 1,000 ทริปแล้ว อีก {g.left} ทริปยังอยู่ในเครื่องนี้{g.private && ' เปิดแผนที่แล้วลบทริปในกลุ่มนี้ หรือแก้ไขให้ไปอยู่กลุ่มอื่น แล้วย้ายอีกครั้ง'}</p>
        ))}
        {more > 0 && <p>มี {more} ทริปในเครื่องนี้ที่เพิ่มหรือแก้ไขระหว่างย้าย</p>}
        {bad > 0 && <p className="error">ยังย้ายไม่ได้ {bad} ทริป ยังอยู่ในเครื่องนี้</p>}
        {(Object.keys(ADVICE) as (keyof typeof ADVICE)[]).map(kind => {
          const those = failed.filter(t => t.kind === kind)
          return those.length > 0 && (
            <div key={kind}>
              <ul>{those.map(t => <Item key={t.id} trip={t} seen={seen} me={me} />)}</ul>
              <p className="muted">{ADVICE[kind](nameOf(home, seen, me))}</p>
            </div>
          )
        })}
        <button type="button" className="primary" onClick={() => leaveForMap()}>ดูแผนที่</button>
        {(elsewhere || kept || full > 0 || more > 0 || failed.some(t => t.kind === 'again')) && <button type="button" className="second" onClick={onAgain}>{elsewhere ? 'เลือกกลุ่มอีกครั้ง' : 'ย้ายที่เหลือ'}</button>}
      </div>
    )
  } else if (!trips.length) content = <p>ไม่มีทริปในเครื่องนี้ที่ต้องย้าย</p>
  else if (typeof plan === 'string') {
    content = <>
      <p className="error" role="alert">{plan}</p>
      <button type="button" className="second" onClick={() => toTitle(() => setPlan(undefined))}>ลองใหม่</button>
    </>
  } else if (!known) content = <p role="status">กำลังโหลดกลุ่มในบัญชี</p>
  else {
    content = <div className="fields">
      <h2 tabIndex={-1}>เลือกกลุ่มในบัญชี</h2>
      <ul>
        {parts.map(({ group, count }) => {
          const id = to[group.id], there = options.find(g => g.id === id), held = placed(trips.filter(t => t.group === group.id), to, known, me.id)
          return (
            <li key={group.id} className="field" style={{ padding: '6px 0 14px' }}>
              <div className="what" style={{ margin: 0 }}><Meeple color={group.color} size={26} /><p><strong>{group.name}</strong> {count} ทริป</p></div>
              {group.private ? <p>ไปที่กลุ่ม <bdi>{there?.name}</bdi> ในบัญชี</p> : (
                <select aria-label={`กลุ่มปลายทางของ ${group.name}`} aria-describedby={hint + group.id} disabled={busy} value={there?.id ?? NEW} onChange={e => setChosen({ ...chosen, [group.id]: e.target.value })}>
                  {!ownLike(group, options, me.id) && <option value={NEW}>สร้างกลุ่มใหม่ {group.name}</option>}
                  {options.map(g => <option key={g.id} value={g.id}>{nameOf(g.id, known, me)}</option>)}
                </select>
              )}
              <p className="muted" id={hint + group.id} aria-live="polite">{whoSees(there, known, me)}</p>
              {held.size > 0 && <p>{sum(held)} ทริปอยู่ในบัญชีแล้ว และจะอยู่ที่เดิม: {list(held, known, me)}</p>}
            </li>
          )
        })}
      </ul>
      <p className="muted">{busy ? 'เปิดหน้านี้ไว้จนกว่าจะย้ายเสร็จ ถ้าปิดก่อน เปิดหน้านี้แล้วย้ายต่อได้' : 'ทริปในเครื่องยังอยู่ครบจนกว่าจะตรวจแล้วว่าขึ้นบัญชี'}</p>
      {busy && <p><progress aria-label="ย้ายทริป" style={{ width: '100%', accentColor: 'var(--sea)' }} max={trips.length} value={done} />{done} จาก {trips.length} ทริป</p>}
      {failure && <p className="error" role="alert">{failure}</p>}
      <button type="button" className="primary" aria-disabled={busy} onClick={move}>{busy ? 'กำลังย้าย…' : `ย้าย ${trips.length} ทริป`}</button>
    </div>
  }
  const quarter = busy ? Math.floor(done / trips.length * 4) * 25 : 0
  return (
    <div className="screen list account move">
      <header>
        <Back />
        <h1 tabIndex={-1}>ย้ายทริปขึ้นบัญชี</h1>
      </header>
      <p className="aside" role="status">{busy && (quarter ? `ย้ายแล้ว ${quarter}%` : 'เริ่มย้ายแล้ว')}</p>
      <div className="sheet" ref={sheet}>{content}</div>
    </div>
  )
}
