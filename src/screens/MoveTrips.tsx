import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type Me, type Moved, ownLike, type Plan } from '../data/account.ts'
import type { Group } from '../data/groups.ts'
import { putAside } from '../data/move.ts'
import { placeName, type Trip } from '../data/trips.ts'
import { leaveForMap } from '../nav.ts'
import { ask, onTold, retry } from '../useTrips.ts'
import { Back, Meeple } from './pieces.tsx'

const NEW = 'new' // no id of a group
const MAX_NAMES = 8
const BUSY = 'การย้ายที่เริ่มไว้ก่อนยังไม่จบ รอสักครู่แล้วกดอีกครั้ง'
const CHANGED = 'ทริปในเครื่องนี้เพิ่งเปลี่ยนไป ตรวจจำนวนแล้วกดอีกครั้ง'

/** One at a time, whatever tab or screen began it. undefined: another is under way. */
const alone = <T,>(job: () => Promise<T>): Promise<T | undefined> =>
  navigator.locks ? navigator.locks.request('trips.move', { ifAvailable: true }, lock => (lock ? job() : undefined)) : job() // none over plain http

function whoSees(group: Group | undefined, { viewers }: Plan, me: Me) {
  if (!group) return 'ตอนนี้เห็นเฉพาะคุณ ใครเข้ากลุ่มทีหลังจะเห็นด้วย'
  const others = (viewers.get(group.id) ?? []).filter(p => p.id !== me.id)
  if (group.private) return 'เห็นเฉพาะคุณ'
  if (!others.length) return 'ตอนนี้เห็นเฉพาะคุณ ใครเข้ากลุ่มทีหลังจะเห็นด้วย'
  return <>คนที่จะเห็น: คุณ{others.slice(0, MAX_NAMES).map(p => <span key={p.id}>, <bdi>{p.name}</bdi></span>)}{others.length > MAX_NAMES && ` และอีก ${others.length - MAX_NAMES} คน`}</>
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
  const id = useId(), sheet = useRef<HTMLDivElement>(null), running = useRef<AbortController>(undefined)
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
  function target(group: Group): string | undefined {
    if (group.private) return options.find(g => g.private)?.id
    const choice = chosen[group.id]
    return choice && options.some(g => g.id === choice) ? choice : ownLike(group, options, me.id)?.id ?? NEW
  }
  /** For a change that takes away the button that has the focus. */
  function toTitle(change: () => void) {
    flushSync(change)
    sheet.current!.querySelector('h2')?.focus()
  }

  async function move() {
    if (busy) return
    setFailure(undefined)
    if (JSON.stringify(recount()) !== JSON.stringify(trips)) return setFailure(CHANGED) // what the person read is not what would move
    const { signal } = running.current = new AbortController()
    setDone(0)
    const answer = await ask(code => alone(async () => {
      const to: Record<string, string> = {}
      for (const { group } of parts) {
        const id = target(group)!
        to[group.id] = id === NEW ? await code.groupFor(group) : id
      }
      return code.moveTrips(trips, to, { signal, onStep: setDone })
    }), 'move', moved => {
      if (!moved) return BUSY
      const failed = new Set(moved.failed.map(t => t.id)), kept = !putAside(localStorage, trips.filter(t => !failed.has(t.id)), me.id)
      const left = recount().length
      onTold() // what is left has just been said, and stays on the account screen
      retry() // the map shows them now
      return { ...moved, kept, more: kept ? 0 : left - failed.size }
    })
    if (typeof answer === 'string') {
      setFailure(answer)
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
    const { moved, already, failed, more, kept } = result, full = failed.filter(t => t.full).length, bad = failed.filter(t => !t.full)
    content = (
      <div className="fields result">
        <h2 tabIndex={-1}>ย้ายขึ้นบัญชีแล้ว {moved} ทริป</h2>
        {!!already && <p>อยู่ในบัญชีก่อนแล้ว {already} ทริป ยังอยู่ในกลุ่มเดิม</p>}
        {kept && <p className="error">พื้นที่ในเครื่องเต็ม ทริปที่ย้ายแล้วจึงยังแสดงในเครื่องนี้ด้วย ย้ายอีกครั้งได้ ทริปจะไม่ซ้ำ</p>}
        {!!full && <p className="error">กลุ่มที่เลือกมีครบ 1,000 ทริปแล้ว อีก {full} ทริปยังอยู่ในเครื่องนี้</p>}
        {more > 0 && <p>มี {more} ทริปในเครื่องนี้ที่เพิ่มหรือแก้ไขระหว่างย้าย</p>}
        {bad.length > 0 && <>
          <p className="error">ยังย้ายไม่ได้ {bad.length} ทริป ยังอยู่ในเครื่องนี้</p>
          <ul>
            {bad.map(t => (
              <li key={t.id} className="words" style={{ padding: '10px 0' }}>
                <strong><bdi>{t.title || 'ไม่มีชื่อ'}</bdi></strong>
                <small>{placeName(t.tileId)} · {t.why}</small>
              </li>
            ))}
          </ul>
          <p className="muted">ถ้าจะแก้ ให้ออกจากระบบ แก้ทริปในเครื่องนี้ แล้วเข้าสู่ระบบและย้ายอีกครั้ง</p>
        </>}
        <button type="button" className="primary" onClick={() => leaveForMap()}>ดูแผนที่</button>
        {(kept || !!full || more > 0) && <button type="button" className="second" onClick={onAgain}>ย้ายที่เหลือ</button>}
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
          const to = target(group), there = options.find(g => g.id === to)
          return (
            <li key={group.id} className="field" style={{ padding: '6px 0 14px' }}>
              <div className="what" style={{ margin: 0 }}><Meeple color={group.color} size={26} /><p><strong>{group.name}</strong> {count} ทริป</p></div>
              {group.private ? <p>ไปที่กลุ่ม <bdi>{there?.name}</bdi> ในบัญชี</p> : (
                <select aria-label={`กลุ่มปลายทางของ ${group.name}`} aria-describedby={id + group.id} disabled={busy} value={to} onChange={e => setChosen({ ...chosen, [group.id]: e.target.value })}>
                  {!ownLike(group, options, me.id) && <option value={NEW}>สร้างกลุ่มใหม่ {group.name}</option>}
                  {options.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              )}
              <p className="muted" id={id + group.id} aria-live="polite">{whoSees(there, known, me)}</p>
            </li>
          )
        })}
      </ul>
      <p className="muted">ทริปในเครื่องยังอยู่ครบจนกว่าจะตรวจแล้วว่าขึ้นบัญชี</p>
      {busy && <p><progress aria-label="ย้ายทริป" style={{ width: '100%', accentColor: 'var(--sea)' }} max={trips.length} value={done} />{done} จาก {trips.length} ทริป</p>}
      {failure && <p className="error" role="alert">{failure}</p>}
      <button type="button" className="primary" aria-disabled={busy} onClick={move}>{busy ? 'กำลังย้าย…' : `ย้าย ${trips.length} ทริป`}</button>
    </div>
  }
  return (
    <div className="screen list account move">
      <header>
        <Back />
        <h1 tabIndex={-1}>ย้ายทริปขึ้นบัญชี</h1>
      </header>
      <div className="sheet" ref={sheet}>{content}</div>
    </div>
  )
}
