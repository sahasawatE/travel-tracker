import { useEffect, useState } from 'react'
import { accountPath } from '../nav.ts'
import { quitSignIn } from '../useTrips.ts'
import google from './google.svg?no-inline' // a file of its own: few people ever see it
import { Back, Stack } from './pieces.tsx'

// Google refuses to sign anyone in inside these.
const APP = /\bLine\//.test(navigator.userAgent) ? 'line' : /FBAN|FBAV|Instagram/.test(navigator.userAgent) ? 'other' : undefined

type Props = {
  expired: boolean // somebody is signed in, but has to say so again
  problem?: string // of the last try
  onSignIn: () => Promise<string | null> // why the browser does not leave for Google
  onSkip: () => void
  onSignOut: () => void
}

export function SignIn({ expired, problem, onSignIn, onSkip, onSignOut }: Props) {
  const [failure, setFailure] = useState(problem), [busy, setBusy] = useState(false), [copied, setCopied] = useState<boolean>()
  const url = location.origin + accountPath
  async function start() {
    if (busy) return
    setFailure(undefined)
    setBusy(true)
    setFailure(await onSignIn() ?? undefined)
    setBusy(false)
  }
  useEffect(() => quitSignIn, [])
  return (
    <div className="screen small sign-in">
      <Back />
      <div className="free" />
      <div className="sheet">
        <span className="logo"><Stack layers={['none']} r={12.5} h={6.5} /><Stack layers={['solo']} r={12.5} h={12} /><Stack layers={['friends']} r={12.5} h={18.5} /></span>
        <h1 tabIndex={-1}>Trip Tracker</h1>
        <p className="muted">{expired ? 'หมดเวลาเข้าสู่ระบบแล้ว เข้าสู่ระบบอีกครั้งเพื่อบันทึกและดูทริปล่าสุด' : 'ทุกทริปที่เคยไป อยู่บนแผนที่เดียวกัน'}</p>
        {APP === 'line' && <>
          <p>LINE เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้ เปิดหน้านี้ในเบราว์เซอร์ของเครื่องก่อน</p>
          <a className="primary" href={`${url}?openExternalBrowser=1`}>เปิดในเบราว์เซอร์</a>
        </>}
        {APP === 'other' && <>
          <p>แอปนี้เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้ คัดลอกลิงก์ไปเปิดใน Safari หรือ Chrome</p>
          <button type="button" className="primary" onClick={() => void Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => setCopied(true), () => setCopied(false))}>คัดลอกลิงก์</button>
          <p role="status">{copied ? 'คัดลอกแล้ว เปิด Safari หรือ Chrome แล้ววางลิงก์' : copied === false && `คัดลอกไม่ได้ พิมพ์ที่อยู่นี้ใน Safari หรือ Chrome: ${url}`}</p>
        </>}
        {failure && <p className="error" role="alert">{failure}</p>}
        {!APP && (
          <button type="button" className="google" aria-disabled={busy} onClick={start}>
            <img src={google} width="20" height="20" alt="" />
            {busy ? 'กำลังเปิดหน้าของ Google…' : 'เข้าสู่ระบบด้วย Google'}
          </button>
        )}
        {expired ? <button type="button" className="plain" onClick={onSignOut}>ออกจากระบบ</button>
          : <button type="button" className="plain" onClick={onSkip}>ใช้ต่อโดยไม่ล็อกอิน</button>}
      </div>
    </div>
  )
}
