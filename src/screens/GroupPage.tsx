import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Book, Me } from '../data/account.ts'
import { linkOf } from '../data/account.ts'
import { cleanName } from '../data/clean.ts'
import { dayOf } from '../data/draft.ts'
import type { Group, Member } from '../data/groups.ts'
import { removeGroup } from '../data/photos.ts'
import { formatDates, visitedCount } from '../data/trips.ts'
import type { ColorId } from '../map/render.ts'
import { backTo, current, go, groupPath, leaveForMap } from '../nav.ts'
import { ask, dropGroup, quit, unreadableIn, useHere } from '../session.ts'
import { reload, state } from '../useTrips.ts'
import { Backup, type BackupProps } from './Backup.tsx'
import { chipColors } from './colors.ts'
import { Back, Face, Meeple, SmallSheet } from './pieces.tsx'

const COLOR_NAMES: [ColorId, string][] = [['friends', 'ชมพู'], ['family', 'เหลือง'], ['orange', 'ส้ม'], ['purple', 'ม่วง'], ['sky', 'ฟ้า']]
const NO_NAME = 'ตั้งชื่อกลุ่มก่อน'
const Failure = ({ children }: { children?: string | null }) => children ? <p className="error" role="alert">{children}</p> : null

/** One at a time. Gives false while another is under way. */
function useJob() {
  const [busy, setBusy] = useState(false), running = useRef(false)
  async function run(job: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    await job()
    running.current = false
    setBusy(false)
  }
  return { busy, run }
}

function NameAndColor({ name, color, busy, onName, onColor }: { name: string; color: ColorId; busy: boolean; onName: (name: string) => void; onColor: (color: ColorId) => void }) {
  const id = useId()
  return <>
    <div className="field">
      <label htmlFor={id}>ชื่อกลุ่ม</label>
      <input id={id} type="text" autoComplete="off" enterKeyHint="done" maxLength={40} readOnly={busy} value={name} onChange={e => onName(e.target.value)} />
    </div>
    <fieldset className="field">
      <legend>สีของกลุ่ม</legend>
      <div className="group-cards colors">
        {COLOR_NAMES.map(([c, title]) => (
          <label key={c} style={chipColors(c)}>
            <input type="radio" name="color" checked={c === color} disabled={busy} onChange={() => onColor(c)} />
            <Meeple color={c === color ? 'none' : c} size={24} />
            {title}
          </label>
        ))}
      </div>
    </fieldset>
  </>
}

/** Beside the names of the groups on the map. */
export const NewGroupChip = () => <button type="button" id="new-group" onClick={() => go('/g/new', '#new-group')}><span aria-hidden="true">+ </span>สร้างกลุ่ม</button>

type Fail = (key: string, text?: string, group?: string) => void
export function NewGroup({ say, fail }: { say: (text: string) => void; fail: Fail }) {
  const here = useHere()
  const [name, setName] = useState(''), [color, setColor] = useState<ColorId>('friends'), [failure, setFailure] = useState<string>(), { busy, run } = useJob()
  function make(e: FormEvent) {
    e.preventDefault()
    if (!cleanName(name)) return setFailure(NO_NAME)
    setFailure(undefined)
    void run(async () => {
      const made = await ask(code => code.createGroup(name, color), 'create', id => ({ id }))
      const key = `new ${cleanName(name)}`
      if (typeof made === 'string') return here.current ? setFailure(made) : fail(key, made, cleanName(name))
      fail(key)
      await reload()
      if (here.current) backTo(groupPath(made.id))
      else say(`สร้างกลุ่ม ${cleanName(name)} แล้ว`)
    })
  }
  return (
    <div className="screen list account group">
      <header><Back /><h1 tabIndex={-1}>สร้างกลุ่ม</h1></header>
      <div className="sheet">
        <form onSubmit={make}>
          <NameAndColor {...{ name, color, busy }} onName={setName} onColor={setColor} />
          <p className="muted">กลุ่มใหม่มีคุณคนเดียว ชวนคนอื่นด้วยลิงก์ได้ในหน้าถัดไป</p>
          <Failure>{failure}</Failure>
          <button className="primary" aria-disabled={busy}>{busy ? 'กำลังสร้าง…' : 'สร้างกลุ่ม'}</button>
        </form>
      </div>
    </div>
  )
}

/** The group is not among those of this person: it is looked for once more before the page says so. */
export function NoGroup({ trouble }: { trouble: boolean }) {
  const [looked, setLooked] = useState(false)
  useEffect(() => {
    if (looked) return
    let here = true
    void reload().then(() => here && setLooked(true))
    return () => { here = false }
  }, [looked])
  useEffect(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.small h1')?.focus() // the page of the group has just gone
  }, [])
  const lost = looked && trouble
  return (
    <SmallSheet title={!looked || lost ? 'กลุ่ม' : 'เปิดกลุ่มนี้ไม่ได้'} text={!looked ? 'กำลังโหลด' : lost ? 'โหลดกลุ่มไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' : 'กลุ่มอาจถูกลบ หรือคุณไม่ได้อยู่ในกลุ่มนี้ ถ้าควรอยู่ ขอลิงก์ชวนจากเจ้าของกลุ่ม'}>
      {lost && <button type="button" className="second" onClick={() => setLooked(false)}>ลองใหม่</button>}
    </SmallSheet>
  )
}

/** A button that asks before it acts. */
export function Asking({ label, name, className = 'second', title, text, action, onYes }: { label: string; name?: string; className?: string; title: ReactNode; text: ReactNode; action: string; onYes: () => Promise<string | null> }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useId()
  const [failure, setFailure] = useState<string | null>(null), { busy, run } = useJob()
  function open() {
    flushSync(() => setFailure(null))
    dialog.current!.showModal() // the focus goes to the first button
  }
  const yes = () => run(async () => {
    setFailure(null)
    const why = await onYes()
    if (why) setFailure(why)
    else dialog.current?.close()
  })
  return <>
    <button type="button" className={className} aria-label={name} aria-haspopup="dialog" onClick={open}>{label}</button>
    <dialog ref={dialog} className="question" role="alertdialog" aria-labelledby={id} onCancel={e => busy && e.preventDefault()}>
      <div id={id}><strong>{title}</strong>{text}</div>
      <Failure>{failure}</Failure>
      <div className="actions">
        <button type="button" className="second" aria-disabled={busy} onClick={() => !busy && dialog.current!.close()}>ยกเลิก</button>
        <button type="button" className="primary danger" aria-disabled={busy} onClick={yes}>{busy ? 'รอสักครู่…' : action}</button>
      </div>
    </dialog>
  </>
}

/** Safari lets a page copy only within the press itself, so it gets the text as a promise. */
async function copy(text: Promise<string>) {
  if (typeof ClipboardItem === 'undefined') return navigator.clipboard.writeText(await text)
  await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })])
}
/** To be selected by hand where nothing else works. */
export const LinkBox = ({ link }: { link: string }) => <input className="link" type="text" readOnly aria-label="ลิงก์ชวน" value={link} onFocus={e => e.target.select()} />

/** members: the links end when somebody is removed. */
function Links({ group, members }: { group: string; members?: number }) {
  const [count, setCount] = useState<number>(), [link, setLink] = useState<string>() // link: made, but not given to anybody
  const [said, setSaid] = useState(''), [failure, setFailure] = useState<string>(), { busy, run } = useJob()
  const before = useRef(members)
  const look = async () => {
    const found = await ask(code => code.countInvites(group), 'look', n => ({ n }))
    setCount(typeof found === 'string' ? undefined : found.n)
    return found
  }
  useEffect(() => {
    if (members! < before.current!) setLink(undefined)
    before.current = members
    let here = true
    void ask(code => code.countInvites(group), 'look', n => ({ n })).then(found => here && setCount(typeof found === 'string' ? undefined : found.n))
    return () => { here = false }
  }, [group, members])

  const give = (how: 'copy' | 'share') => run(async () => {
    setFailure(undefined)
    setSaid('')
    let why: string | undefined
    const wanted = link ? Promise.resolve(link) : ask(code => code.createInvite(group), 'invite', token => ({ token })).then(made => {
      if (typeof made !== 'string') return linkOf(made.token)
      why = made
      throw new Error('no link')
    })
    let given = false, cancelled = false
    try {
      if (how === 'copy') await copy(wanted)
      else await navigator.share({ url: await wanted })
      given = true
    } catch (e) {
      cancelled = (e as DOMException).name === 'AbortError'
    }
    const made = await wanted.catch(() => undefined)
    if (!made) setFailure(why)
    else {
      setLink(given ? undefined : made)
      if (given) setSaid(how === 'copy' ? 'คัดลอกลิงก์แล้ว วางส่งให้คนที่จะชวนได้เลย' : 'แชร์ลิงก์แล้ว')
      else if (cancelled) setSaid('ยังไม่ได้ส่งลิงก์')
      else setFailure(how === 'copy' ? 'คัดลอกไม่ได้ แตะลิงก์ด้านล่างค้างไว้แล้วคัดลอกเอง' : 'แชร์ไม่ได้ กดแชร์ลิงก์อีกครั้ง หรือคัดลอกลิงก์ด้านล่าง')
    }
    await look()
  })
  const revoke = () => run(async () => {
    setFailure(undefined)
    setSaid('')
    const why = await ask(code => code.revokeInvites(group), 'invite', () => null)
    if (why) setFailure(why)
    else {
      setLink(undefined)
      setSaid('ยกเลิกลิงก์ทั้งหมดแล้ว')
    }
    await look()
  })
  return (
    <section className="invite">
      <h2>ชวนเพื่อน</h2>
      <p>ใครมีลิงก์ เข้ากลุ่มได้ภายใน 7 วัน แล้วจะเห็นทุกทริปของกลุ่ม รวมทริปเก่า และเพิ่มทริปได้</p>
      <p className="muted">ลิงก์จากกลุ่มของเจ้าของแอปใช้สมัครได้ด้วย ลิงก์จากกลุ่มของคนอื่นใช้ได้เฉพาะคนที่มีบัญชีแล้ว</p>
      <div className="actions">
        <button type="button" className="second" aria-disabled={busy} onClick={() => give('copy')}>คัดลอกลิงก์</button>
        {'share' in navigator && <button type="button" className="primary" aria-disabled={busy} onClick={() => give('share')}>แชร์ลิงก์</button>}
      </div>
      <p role="status">{said}</p>
      <Failure>{failure}</Failure>
      {link && <LinkBox link={link} />}
      <div className="links">
        <p>{count === undefined ? 'ยังไม่รู้จำนวนลิงก์ที่ยังใช้ได้' : count ? `ลิงก์ที่ยังใช้ได้ ${count} ลิงก์` : 'ไม่มีลิงก์ที่ยังใช้ได้'}</p>
        {count !== 0 && <button type="button" className="plain" aria-disabled={busy} onClick={revoke}>ยกเลิกลิงก์ทั้งหมด</button>}
      </div>
    </section>
  )
}

function Looks({ group, fail }: { group: Group; fail: Fail }) {
  const here = useHere()
  const [name, setName] = useState(group.name), [color, setColor] = useState(group.color)
  const [said, setSaid] = useState<{ failure: string | null }>(), { busy, run } = useJob()
  function save(e: FormEvent) {
    e.preventDefault()
    if (!cleanName(name)) return setSaid({ failure: NO_NAME })
    setSaid(undefined)
    void run(async () => {
      const failure = await ask(code => code.changeGroup(group.id, name, color), 'group', () => null)
      if (!failure) {
        fail(group.id)
        await reload()
      } else if (!here.current) fail(group.id, failure, group.name)
      setSaid({ failure })
    })
  }
  return (
    <form onSubmit={save}>
      <h2>ชื่อและสี</h2>
      <NameAndColor {...{ name, color, busy }} onName={setName} onColor={setColor} />
      <p role="status">{said && !said.failure && 'บันทึกแล้ว'}</p>
      <Failure>{said?.failure}</Failure>
      <button className="second" aria-disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
    </form>
  )
}

/** When the button that had the focus is gone. */
const toTitle = () => {
  if (document.activeElement === document.body) document.querySelector<HTMLElement>('.group h1')?.focus()
}

/** A copy that was kept before the members were read. */
function NoMembers() {
  const [failure, setFailure] = useState<string>(), { busy, run } = useJob()
  const retry = () => run(async () => {
    setFailure(undefined)
    await reload()
    if (state.trouble) setFailure('ยังเชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่')
    else toTitle()
  })
  return <>
    <p>ต้องต่ออินเทอร์เน็ตเพื่อดูรายชื่อสมาชิก</p>
    <Failure>{failure}</Failure>
    <button type="button" className="second" aria-disabled={busy} onClick={retry}>{busy ? 'รอสักครู่…' : 'ลองใหม่'}</button>
  </>
}

/** trips: the ids of all of them, also of those this version cannot show. */
function Deletion({ group, trips, members, onDelete }: { group: Group; trips: string[]; members: Member[]; onDelete: (people: string[]) => Promise<string | null> }) {
  const people = members.map(m => m.id), shown = [...trips, ...people].sort().join()
  const [typed, setTyped] = useState({ text: '', of: shown }), [failure, setFailure] = useState<string>(), { busy, run } = useJob(), id = useId()
  const other = typed.of !== shown // the numbers have changed since the name was typed: it does not count for the new ones
  const text = other ? '' : typed.text
  function remove(e: FormEvent) {
    e.preventDefault()
    if (cleanName(text) !== group.name) return
    setFailure(undefined)
    void run(async () => {
      const why = await onDelete(people)
      if (why) setFailure(why)
    })
  }
  return (
    <details className="danger-zone">
      <summary>ลบกลุ่มนี้</summary>
      <form onSubmit={remove}>
        <p>ลบกลุ่ม <bdi>{group.name}</bdi> พร้อม {trips.length} ทริปในกลุ่มและรูปทั้งหมด {people.length > 1 ? `สมาชิกทั้ง ${people.length} คนจะไม่เห็นทริปเหล่านี้อีก` : 'กลุ่มนี้มีคุณ 1 คน'} ลบแล้วเรียกคืนไม่ได้</p>
        <div className="field">
          <label htmlFor={id}>พิมพ์ชื่อกลุ่ม <bdi>{group.name}</bdi> เพื่อยืนยัน</label>
          <input id={id} type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} readOnly={busy} value={text} onChange={e => {
            setTyped({ text: e.target.value, of: shown })
            setFailure(undefined)
          }} />
        </div>
        <Failure>{failure ?? (other && typed.text ? 'ยังไม่ได้ลบ ทริปหรือสมาชิกเพิ่งเปลี่ยนไป ดูจำนวนใหม่ แล้วพิมพ์ชื่อกลุ่มอีกครั้ง' : null)}</Failure>
        <button className="primary danger" disabled={cleanName(text) !== group.name} aria-disabled={busy}>{busy ? 'กำลังลบ…' : 'ลบกลุ่ม'}</button>
      </form>
    </details>
  )
}

type Props = {
  me: Me
  group: Group
  book: Book
  joined?: ReactNode // what to say to somebody who has just come by an invitation
  backup: BackupProps
  say: (text: string) => void
  fail: Fail
}

export function GroupPage({ me, group, book, joined, backup, say, fail }: Props) {
  const { id, members } = group, mine = group.owner === me.id
  const trips = book.trips.filter(t => t.group === id), all = [...trips.map(t => t.id), ...unreadableIn(book, id)]
  const by = (person: string) => trips.filter(t => t.createdBy === person).length
  useEffect(() => void reload(), []) // who is in it may have changed since
  const isHere = () => current() === groupPath(id), here = useHere() // here: this very page, which alone can show a failure
  const end = async (job: Parameters<typeof quit>[1], text: string) => {
    const why = await quit(id, job, () => {
      if (isHere()) leaveForMap(() => dropGroup(id))
      else dropGroup(id)
      fail(id) // also when only the answer was lost, and that has been told by now
      say(text)
    })
    if (why && !here.current) fail(id, why, group.name)
    return why
  }
  const remove = async (m: Member) => {
    const why = await ask(code => code.removeMember(id, m.id), 'group', () => null)
    if (!why) {
      fail(id)
      await reload()
      say(`เอา ${m.name} ออกจากกลุ่มแล้ว`)
      toTitle() // the button has gone with the member
    } else if (!here.current) fail(id, why, group.name)
    return why
  }
  const leave = () => end(code => code.removeMember(id, me.id), `ออกจากกลุ่ม ${group.name} แล้ว`)
  const written = by(me.id)
  return (
    <div className="screen list account group">
      <header>
        <Back />
        <div>
          <h1 tabIndex={-1}><bdi>{group.name}</bdi></h1>
          <p>{all.length} ทริป ใน {visitedCount(trips, new Set([id]))} จังหวัด</p>
        </div>
        <Meeple color={group.color} size={34} />
      </header>
      <div className="sheet">
        {joined}
        {group.private && <p>กลุ่มส่วนตัว เห็นเฉพาะคุณ ชวนใครเข้ามาไม่ได้</p>}
        <section>
          <h2>สมาชิก{members && ` ${members.length} คน`}</h2>
          {!members && <NoMembers />}
          <ul className="members">
            {members?.map(m => (
              <li key={m.id}>
                <Face name={m.name} />
                <span className="words">
                  <strong><bdi>{m.name}</bdi>{m.id === me.id && ' (คุณ)'}</strong>
                  <small>เข้ากลุ่ม {formatDates(...[dayOf(new Date(m.joined)), dayOf(new Date(m.joined))] as [string, string])}</small>
                </span>
                {m.id === group.owner ? <b className="owner">เจ้าของ</b> : mine && (
                  <Asking className="plain" label="เอาออก" name={`เอา ${m.name} ออกจากกลุ่ม`} action="เอาออก" onYes={() => remove(m)}
                    title={<>เอา <bdi>{m.name}</bdi> ออกจากกลุ่มใช่ไหม</>}
                    text={<>
                      <bdi>{m.name}</bdi> จะไม่เห็นทริปของกลุ่มนี้อีก
                      {by(m.id) > 0 && <> {by(m.id)} ทริปที่<bdi>{m.name}</bdi>เพิ่มไว้จะยังอยู่ในกลุ่ม</>} ลิงก์ชวนทั้งหมดของกลุ่มจะใช้ไม่ได้ด้วย
                    </>} />
                )}
              </li>
            ))}
          </ul>
        </section>
        {mine && !group.private && <>
          <Links group={id} members={members?.length} />
          <Looks group={group} fail={fail} />
          {members && <Deletion group={group} trips={all} members={members} onDelete={people => end(() => removeGroup(id, all, people), `ลบกลุ่ม ${group.name} แล้ว`)} />}
        </>}
        {!mine && (
          <section className="leave">
            <h2>ออกจากกลุ่ม</h2>
            <p>{written ? `${written} ทริปที่คุณเพิ่มไว้จะอยู่กับกลุ่มต่อ คุณจะไม่เห็นอีก ถ้าจะเก็บไว้ ดาวน์โหลดก่อนออก` : 'คุณจะไม่เห็นทริปของกลุ่มนี้อีก'}</p>
            {written > 0 && <Backup {...backup} />}
            <Asking label="ออกจากกลุ่ม" action="ออกจากกลุ่ม" onYes={leave}
              title={<>ออกจากกลุ่ม <bdi>{group.name}</bdi> ใช่ไหม</>}
              text={<>{written > 0 && `${written} ทริปที่คุณเพิ่มไว้จะอยู่กับกลุ่มต่อ `}คุณจะไม่เห็น แก้ หรือลบไม่ได้อีก ถ้าจะกลับมา ต้องใช้ลิงก์ชวน แล้วจะเห็นทริปเหล่านี้อีกครั้ง</>} />
          </section>
        )}
      </div>
    </div>
  )
}
