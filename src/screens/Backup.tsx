import { useLayoutEffect, useRef, useState } from 'react'
import { backupFile, type Contents, type Imported } from '../data/backup.ts'
import type { Trip } from '../data/trips.ts'

const MAX_BYTES = 10 * 1024 * 1024
const UNCHANGED = 'ทริปในเครื่องนี้ไม่เปลี่ยนแปลง'

/** false: the user closed the share sheet. */
async function saveFile(file: File): Promise<boolean> {
  // The sheet leads to Files on an iPhone. Over plain http there is none, and Chrome's takes no JSON.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false
    }
  }
  const link = document.createElement('a'), url = URL.createObjectURL(file)
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // at once would be too early for Safari
  return true
}

export type BackupProps = {
  demo: boolean
  read: () => Contents | null
  onSaved: (trips: Trip[]) => void
  onImport: (text: string) => Imported | string // why nothing was changed
}

export function Backup({ demo, read, onSaved, onImport }: BackupProps) {
  const [said, setSaid] = useState<{ text: string; failed?: boolean }>()
  const section = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (said) section.current!.scrollIntoView({ block: 'nearest' }) // below a list that may just have grown
  }, [said])
  const input = useRef<HTMLInputElement>(null), busy = useRef(false)
  const fail = (text: string) => setSaid({ text, failed: true })

  async function download() {
    if (busy.current) return // a second share sheet would be refused, and a file downloaded beside the first
    const contents = read()
    if (!contents) return fail('ดาวน์โหลดไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้')
    if (!contents.trips.length && !contents.unreadable.length) return fail('ยังไม่มีทริปให้ดาวน์โหลด')
    const file = backupFile(contents)
    busy.current = true
    const saved = await saveFile(file)
    busy.current = false
    if (!saved) return setSaid({ text: 'ยังไม่ได้บันทึกไฟล์' })
    onSaved(contents.trips)
    setSaid({ text: `สำรองแล้ว ${contents.trips.length} ทริป` })
  }

  async function pick() {
    const file = input.current!.files?.[0]
    if (!file) return
    let result: Imported | string
    if (file.size > MAX_BYTES) result = 'ไฟล์ใหญ่เกิน 10 MB'
    else {
      try {
        result = onImport(await file.text())
      } catch {
        result = 'อ่านไฟล์นี้ไม่ได้'
      }
    }
    if (input.current) input.current.value = '' // else the same file could not be chosen again
    if (typeof result === 'string') return fail(`${result} ${UNCHANGED}`)
    const { added, skipped, unread } = result
    setSaid({ text: `เพิ่ม ${added} ทริป ข้าม ${skipped} ทริปที่มีอยู่แล้ว${unread ? ` อ่านไม่ได้ ${unread} รายการ เก็บข้อมูลเดิมไว้ในเครื่องนี้แล้ว` : ''}` })
  }

  return (
    <section ref={section} className="backup" aria-labelledby="backup">
      <h2 id="backup" tabIndex={-1}>สำรองข้อมูล</h2>
      <p className="muted">ทริปอยู่ในเครื่องนี้เท่านั้น ดาวน์โหลดไว้กันหาย</p>
      <div className="actions">
        <button type="button" className="second" onClick={download}>ดาวน์โหลดทริป</button>
        <button type="button" className="second" disabled={demo} onClick={() => input.current!.click()}>นำเข้าจากไฟล์</button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={pick} />
      </div>
      {demo && <p className="muted">นำเข้าไม่ได้ขณะดูทริปตัวอย่าง</p>}
      <p role="status">{!said?.failed && said?.text}</p>
      {said?.failed && <p className="error" role="alert">{said.text}</p>}
    </section>
  )
}
