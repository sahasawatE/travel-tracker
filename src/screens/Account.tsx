import { type FormEvent, useState } from 'react'
import type { Me } from '../data/account.ts'
import type { Group } from '../data/groups.ts'
import type { Trip } from '../data/trips.ts'
import { groupPath } from '../nav.ts'
import { ask } from '../session.ts'
import { FORM, useBatches } from '../uploads.ts'
import { retry } from '../useTrips.ts'
import { Backup, type BackupProps } from './Backup.tsx'
import { Back, Chevron, Link, Meeple } from './pieces.tsx'

type Props = {
  me: Me
  groups: Group[]
  trips: Trip[]
  onDevice?: string // says that trips are still there
  onMove: () => void
  backup: BackupProps
  onSignOut: () => void
}

export function Account({ me, groups, trips, onDevice, onMove, backup, onSignOut }: Props) {
  const [name, setName] = useState(me.name), [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ failure: string | null }>()
  const unsent = Object.entries(useBatches()).filter(([key]) => key === FORM || trips.some(t => t.id === key)) // a trip that is gone takes none
    .reduce((n, [, b]) => n + b.items.length + b.preparing, 0) // only in memory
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
        <section className="your-groups">
          <h2>กลุ่มของคุณ</h2>
          <ul>
            {groups.map(g => <li key={g.id}><Link to={groupPath(g.id)}><Meeple color={g.color} size={28} /><strong><bdi>{g.name}</bdi></strong><Chevron /></Link></li>)}
          </ul>
        </section>
        <Backup {...backup} />
        <p className="muted">ทริปที่นำเข้าจะอยู่ในเครื่องนี้ก่อน ถ้าจะเก็บในบัญชี กด ย้ายขึ้นบัญชี ในหน้านี้</p>
        {unsent > 0 && <p id="unsent" className="muted">ยังมีรูปที่ยังไม่ได้อัปโหลด {unsent} รูป ถ้าออกจากระบบตอนนี้ รูปเหล่านี้จะไม่ถูกส่ง</p>}
        <button type="button" className="second" aria-describedby={unsent ? 'unsent' : undefined} onClick={onSignOut}>ออกจากระบบ</button>
      </div>
    </div>
  )
}
