import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { backupFile, type Contents, type Imported, MAX_BYTES } from '../data/backup.ts'
import type { Trip } from '../data/trips.ts'

const UNCHANGED = 'ทริปในเครื่องนี้ไม่เปลี่ยนแปลง'

/** started: a link does not tell whether the browser saved the file. */
async function saveFile(file: File): Promise<'saved' | 'cancelled' | 'started'> {
  // The sheet leads to Files on an iPhone. Over plain http there is none, and Chrome's takes no JSON.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'saved'
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled'
    }
  }
  const link = document.createElement('a'), url = URL.createObjectURL(file)
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // at once would be too early for Safari
  return 'started'
}

export type BackupProps = {
  demo: boolean
  read: () => Contents | null
  onSaved: (trips: Trip[]) => void
  // none in an account, which takes no file
  onImport?: (text: string) => Imported | string // why nothing was changed
  onAddCopies?: (copies: Trip[]) => string | null // likewise
}

export function Backup({ demo, read, onSaved, onImport, onAddCopies }: BackupProps) {
  const [said, setSaid] = useState<{ text: string; failed?: boolean; started?: Trip[]; differing?: Trip[] }>() // started: the trips in a file that may have arrived; differing: those of a file that are stored with other content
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
    if (saved === 'cancelled') setSaid({ text: 'ยังไม่ได้บันทึกไฟล์' })
    else if (saved === 'saved') done(contents.trips)
    else setSaid({ text: `เริ่มดาวน์โหลด ${contents.trips.length} ทริปแล้ว ตรวจว่ามีไฟล์ในเครื่อง`, started: contents.trips })
  }
  function done(trips: Trip[]) {
    onSaved(trips)
    setSaid({ text: `สำรองแล้ว ${trips.length} ทริป` })
  }
  /** For an answer that takes away the button that has the focus. */
  function toTitle(answer: () => void) {
    flushSync(answer)
    section.current!.querySelector('h2')!.focus()
  }
  function addThem(differing: Trip[]) {
    const why = onAddCopies!(differing)
    if (why) setSaid({ text: `${why} ${UNCHANGED}`, failed: true, differing })
    else toTitle(() => setSaid({ text: `เพิ่มฉบับในไฟล์แยกไว้แล้ว ${differing.length} ทริป` }))
  }

  async function pick() {
    const file = input.current!.files?.[0]
    if (!file) return
    let result: Imported | string
    if (file.size > MAX_BYTES) result = `ไฟล์ใหญ่เกิน ${MAX_BYTES / 1024 ** 2} MB`
    else {
      try {
        result = onImport!(await file.text())
      } catch {
        result = 'อ่านไฟล์นี้ไม่ได้'
      }
    }
    if (input.current) input.current.value = '' // else the same file could not be chosen again
    if (typeof result === 'string') return fail(`${result} ${UNCHANGED}`)
    const { added, skipped, differing, unread } = result, n = differing.length
    setSaid({ differing, text: `เพิ่ม ${added} ทริป ข้าม ${skipped} ทริปที่มีอยู่แล้ว${n ? ` ${n} ทริปในไฟล์ต่างจากในเครื่องนี้ ยังไม่ได้เพิ่ม` : ''}${unread ? ` อ่านไม่ได้ ${unread} รายการ เก็บข้อมูลเดิมไว้ในเครื่องนี้แล้ว` : ''}` })
  }

  return (
    <section ref={section} className="backup" aria-labelledby="backup">
      <h2 id="backup" tabIndex={-1}>สำรองข้อมูล</h2>
      <p className="muted">{onImport ? 'ทริปอยู่ในเครื่องนี้เท่านั้น ดาวน์โหลดไว้กันหาย' : 'ไฟล์มีทุกทริปที่เห็นในบัญชีนี้ นำเข้าได้ในเครื่องที่ไม่ได้เข้าสู่ระบบ'}</p>
      <div className="actions">
        <button type="button" className="second" onClick={download}>ดาวน์โหลดทริป</button>
        {onImport && <button type="button" className="second" disabled={demo} onClick={() => input.current!.click()}>นำเข้าจากไฟล์</button>}
        {onImport && <input ref={input} type="file" accept=".json,application/json" hidden onChange={pick} />}
      </div>
      {onImport && <p className="muted">{demo ? 'นำเข้าไม่ได้ขณะดูทริปตัวอย่าง' : 'การนำเข้าเพิ่มทริปที่ไม่มีในเครื่องนี้ รวมทริปที่ลบไปแล้ว'}</p>}
      <p role="status">{!said?.failed && said?.text}</p>
      {said?.started && !demo && <button type="button" className="second follow-up" onClick={() => toTitle(() => done(said.started!))}>ได้ไฟล์แล้ว</button>}
      {said?.failed && <p className="error" role="alert">{said.text}</p>}
      {!!said?.differing?.length && <button type="button" className="second follow-up" onClick={() => addThem(said.differing!)}>เพิ่มฉบับในไฟล์แยกไว้</button>}
    </section>
  )
}
