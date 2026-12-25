import { type FormEvent, useState } from 'react'
import type { Me } from '../data/account.ts'
import { Backup, type BackupProps } from './Backup.tsx'
import { Back } from './pieces.tsx'

type Props = {
  me: Me
  onDevice?: string // says that trips are still there
  backup: BackupProps
  onRename: (name: string) => Promise<string | null> // why the name stays
  onSignOut: () => void
}

export function Account({ me, onDevice, backup, onRename, onSignOut }: Props) {
  const [name, setName] = useState(me.name), [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ failure: string | null }>()
  async function save(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setSaid(undefined)
    setSaid({ failure: await onRename(name) })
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
        {onDevice && <p className="still">{onDevice}</p>}
        <Backup {...backup} />
        <button type="button" className="second" onClick={onSignOut}>ออกจากระบบ</button>
      </div>
    </div>
  )
}
