import { useEffect, useEffectEvent, useState } from 'react'
import { type Invitation, linkOf, NOT_LISTED } from '../data/account.ts'
import { dropInvitation, invitation, setArrived } from '../data/invitation.ts'
import { groupPath, leaveForMap } from '../nav.ts'
import { ask, own, useHere } from '../session.ts'
import { type Join, quitSignIn, reload, state } from '../useTrips.ts'
import { LinkBox } from './GroupPage.tsx'
import { inApp } from './inApp.ts'
import { Back, Logo } from './pieces.tsx'

const FRESH_MS = 10 * 60_000 // a press before the way to Google counts that long
let finished: Join | undefined // each press is finished once

type Props = {
  signedIn: boolean
  name?: string // of the person signed in
  problem?: string // of the last try to sign in
  join?: Join // pressed before that, by this person
  onSignIn: (join: Join) => Promise<string | null> // why the browser does not leave for Google
  say: (text: string) => void
  fail: (key: string, text?: string, group?: string) => void // told on the map too
}

/** signedIn: false as well for a session that has ended, which begins anew like a sign-in. */
export function Invite({ signedIn, name, problem, join, onSignIn, say, fail }: Props) {
  const here = useHere()
  const [token] = useState(invitation)
  const [isPressed] = useState(() => !!join && join !== finished && signedIn && join.token === token && Math.abs(Date.now() - join.at) < FRESH_MS)
  const [found, setFound] = useState<Invitation | string | null | undefined>(token ? undefined : null) // null: the link is not valid; string: why nothing is known
  const [busy, setBusy] = useState(isPressed), [failure, setFailure] = useState(problem), [copied, setCopied] = useState<boolean>()

  /** The map becomes the first entry, so that Back does not lead to an invitation that is done with. */
  function arriveIn(group: string) {
    fail(token!) // also of an earlier try whose answer was lost
    dropInvitation()
    leaveForMap(undefined, groupPath(group))
  }
  function dead() {
    dropInvitation()
    setFound(null)
  }
  const groupName = found && typeof found === 'object' ? found.group_name : undefined // not known when the join goes on by itself
  const joinNow = () => ask(code => code.join(token!), 'join', group => ({ group }))
  async function onAnswer(answer: Awaited<ReturnType<typeof joinNow>>) {
    if (typeof answer === 'string') {
      setFailure(answer)
      if (!here.current) fail(token!, answer, groupName)
    } else if (!answer.group) {
      dead()
      if (!here.current) fail(token!, 'เข้ากลุ่มไม่ได้ ลิงก์นี้ใช้ไม่ได้แล้ว')
    } else {
      own.delete(answer.group)
      await reload()
      setArrived(answer.group)
      if (here.current) return arriveIn(answer.group)
      fail(token!)
      dropInvitation()
      say(`เข้ากลุ่ม ${state.book?.groups.find(g => g.id === answer.group)?.name ?? ''} แล้ว`)
    }
    setBusy(false)
  }
  async function press() {
    if (busy) return
    setBusy(true)
    setFailure(undefined)
    if (signedIn) return onAnswer(await joinNow())
    setFailure(await onSignIn({ at: Date.now(), token: token! }) ?? undefined)
    setBusy(false)
  }

  const finish = useEffectEvent(joinNow), finishedWith = useEffectEvent(onAnswer)
  useEffect(() => {
    if (!isPressed || finished === join) return
    finished = join
    void finish().then(finishedWith)
  }, [isPressed, join])
  const took = useEffectEvent(arriveIn), end = useEffectEvent(dead)
  useEffect(() => {
    if (busy || found !== undefined) return
    let here = true
    void ask(code => code.lookAt(token!), 'look', found => found).then(now => {
      if (!here) return
      if (now === null) end()
      else if (typeof now === 'object' && 'member' in now) took(now.member)
      else setFound(now)
    })
    return () => { here = false }
  }, [busy, found, token])
  useEffect(() => quitSignIn, [])

  const known = found && typeof found === 'object' ? found : undefined, link = linkOf(token ?? '')
  const title = known ? <><bdi>{known.inviter}</bdi>ชวนคุณเข้ากลุ่ม<bdi>{known.group_name}</bdi></> : found === null ? 'ลิงก์นี้ใช้ไม่ได้' : 'คำชวนเข้ากลุ่ม'
  const later = () => {
    dropInvitation()
    leaveForMap()
  }
  return (
    <div className="screen small sign-in invitation">
      <Back />
      <div className="free" />
      <div className="sheet">
        <Logo />
        <h1 tabIndex={-1}>{title}</h1>
        {found === undefined && <p role="status">{busy ? 'กำลังเข้าร่วมกลุ่ม' : 'กำลังเปิดคำชวน'}</p>}
        {typeof found === 'string' && <>
          <p className="error" role="alert">{found}</p>
          <button type="button" className="second" onClick={() => setFound(undefined)}>ลองใหม่</button>
        </>}
        {found === null && <>
          <p>ลิงก์อาจหมดอายุ ถูกยกเลิก หรือคัดลอกมาไม่ครบ ขอลิงก์ใหม่จากคนที่ชวน</p>
          <button type="button" className="primary" onClick={later}>ไปที่แผนที่</button>
        </>}
        {known && <>
          <p className="muted">สมาชิก {known.member_count} คน</p>
          <p>เข้าแล้วจะเห็นทุกทริปของกลุ่ม รวมทริปเก่า และเพิ่มทริปได้ ทุกคนในกลุ่มจะเห็นชื่อของคุณ และทริปที่คุณเพิ่มในกลุ่มนี้</p>
        </>}
        {known && !signedIn && inApp && <>
          <p>{inApp === 'line' ? 'LINE เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้ เปิดคำชวนนี้ในเบราว์เซอร์ของเครื่องก่อน' : 'แอปนี้เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้ คัดลอกลิงก์ไปเปิดใน Safari หรือ Chrome'}</p>
          {inApp === 'line' ? <a className="primary" href={link}>เปิดในเบราว์เซอร์</a> : <>
            <LinkBox link={link} />
            <button type="button" className="primary" onClick={() => void Promise.resolve().then(() => navigator.clipboard.writeText(link)).then(() => setCopied(true), () => setCopied(false))}>คัดลอกลิงก์</button>
            <p role="status">{copied ? 'คัดลอกแล้ว เปิด Safari หรือ Chrome แล้ววางลิงก์' : copied === false && 'คัดลอกไม่ได้ แตะลิงก์ด้านบนค้างไว้แล้วคัดลอกเอง'}</p>
          </>}
        </>}
        {failure && <p className="error" role="alert">{failure}</p>}
        {failure === NOT_LISTED && <p>คำชวนนี้ยังอยู่ เมื่อเจ้าของแอปเพิ่มอีเมลแล้ว กดเข้าร่วมกลุ่มอีกครั้ง หรือเปิดลิงก์เดิมอีกครั้งก่อนลิงก์หมดอายุ</p>}
        {(known || found === undefined && failure) && (signedIn || !inApp) && <>
          <button type="button" className="primary" aria-disabled={busy} onClick={press}>{busy ? 'รอสักครู่…' : 'เข้าร่วมกลุ่ม'}</button>
          <p className="muted">{signedIn ? name && <>เข้าร่วมในชื่อ <bdi>{name}</bdi></> : 'ต้องเข้าสู่ระบบด้วย Google ก่อน ถ้ายังไม่มีบัญชี ขอให้เจ้าของแอปเพิ่มอีเมลของคุณ'}</p>
        </>}
        {found !== null && !(busy && signedIn) && <button type="button" className="plain" onClick={later}>ไว้ทีหลัง</button>}
      </div>
    </div>
  )
}
