import { type FormEvent, useState } from 'react'
import type { Me } from '../data/account.ts'
import { ask, retry } from '../useTrips.ts'
import { Backup, type BackupProps } from './Backup.tsx'
import { Back } from './pieces.tsx'

type Props = {
  me: Me
  onDevice?: string // says that trips are still there
  onMove: () => void
  backup: BackupProps
  onSignOut: () => void
}

export function Account({ me, onDevice, onMove, backup, onSignOut }: Props) {
  const [name, setName] = useState(me.name), [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ failure: string | null }>()
  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setSaid(undefined)
    setSaid({ failure: await ask(code => code.rename(name), 'rename', () => {
      retry() // reads it back, for the button on the map
      return null
    }) })
    setBusy(false)
  }
  return (
    <div className="screen list account">
      <header>
        <Back />
        <h1 tabIndex={-1}>บัญชี</h1>
      </header>
      <div className="sheet">
        <form onSubmit={save}>
          <div className="field">
            <label htmlFor="name">ชื่อของคุณ</label>
            <input id="name" type="text" autoComplete="name" enterKeyHint="done" maxLength={40} readOnly={busy} value={name} onChange={e => setName(e.target.value)} />
          </div>
          <button className="second" aria-disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึกชื่อ'}</button>
        </form>
        <p role="status">{said && !said.failure && 'เปลี่ยนชื่อแล้ว'}</p>
        {said?.failure && <p className="error" role="alert">{said.failure}</p>}
        <p className="muted">คนในกลุ่มเดียวกันเห็นชื่อนี้</p>
        {onDevice && (
          <div className="still">
            <p>{onDevice}</p>
            <button type="button" id="move" className="primary" style={{ width: '100%', marginTop: 8 }} onClick={onMove}>ย้ายขึ้นบัญชี</button>
          </div>
        )}
        <Backup {...backup} />
        <p className="muted">ถ้าจะนำไฟล์เข้าบัญชี ให้ออกจากระบบ นำเข้าไฟล์ แล้วเข้าสู่ระบบและย้ายขึ้นบัญชี</p>
        <button type="button" className="second" onClick={onSignOut}>ออกจากระบบ</button>
      </div>
    </div>
  )
}
