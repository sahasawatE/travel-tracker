import { type MouseEvent, type ReactNode, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Group } from '../data/groups.ts'
import { placeAndDates, type Trip } from '../data/trips.ts'
import { back, groupPath } from '../nav.ts'
import { then } from '../useTrips.ts'
import { chipColors } from './colors.ts'
import { Back, Close, Face, Link, Meeple, Stack, WholeMap } from './pieces.tsx'

type Props = { trip: Trip; group: Group; mayChange: boolean; onEdit: () => void; onDelete: () => string | null | Promise<string | null>; photos?: ReactNode; along?: ReactNode } // onDelete: why it was not deleted. along: what is deleted with it

export function TripView({ trip, group, mayChange, onEdit, onDelete, photos, along }: Props) {
  const { title, note, stops, people } = trip
  return (
    <div className="screen trip">
      <Back />
      <WholeMap />
      <div className="free" />
      <article className="sheet">
        {mayChange && <Menu {...{ title, onEdit, onDelete, along }} />}
        <Close onClick={back} />
        <h1 tabIndex={-1}>{title}</h1>
        <p className="muted">{placeAndDates(trip)}</p>
        <p className="badge" style={chipColors(group.color)}><Meeple color={group.color} size={20} />{group.owner ? <Link to={groupPath(group.id)}>{group.name}</Link> : group.name}</p>
        {note && <p className="note">{note}</p>}
        {stops.length > 0 && (
          <section>
            <h2>จุดที่แวะ</h2>
            <ol className="stops">
              {stops.map((name, i) => (
                <li key={i}>
                  <span className="number" aria-hidden="true"><Stack layers={[group.color]} r={20} h={12} /><b>{i + 1}</b></span>
                  <span>{name}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {people.length > 0 && (
          <section>
            <h2>ไปด้วยกัน</h2>
            <ul className="people">{people.map((name, i) => <li key={i}><Face name={name} /><span>{name}</span></li>)}</ul>
          </section>
        )}
        {photos}
      </article>
    </div>
  )
}

/** What can be done with a trip. Modal dialogs, so that a tap beside one closes it and does not reach the map. */
function Menu({ title, onEdit, onDelete, along }: Pick<Props, 'onEdit' | 'onDelete' | 'along'> & { title: string }) {
  const menu = useRef<HTMLDialogElement>(null), question = useRef<HTMLDialogElement>(null), cancel = useRef<HTMLButtonElement>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const deleted = useRef(false)
  function ask() {
    menu.current!.close()
    flushSync(() => setFailure(null))
    question.current!.showModal() // the focus goes to the first button
  }
  function remove() {
    if (deleted.current) return // the second tap of two
    deleted.current = true
    const answer = onDelete()
    if (answer instanceof Promise) setBusy(true)
    void then(answer, why => {
      setBusy(false)
      if (!why) return
      deleted.current = false
      cancel.current?.focus() // the other button goes off
      setFailure(why)
    })
  }
  const onBeside = (e: MouseEvent) => e.target === e.currentTarget && menu.current!.close()
  return (
    <>
      <button type="button" id="trip-menu" className="more" aria-label="ตัวเลือกของทริป" aria-haspopup="dialog" onClick={() => menu.current!.showModal()}>
        <svg width="20" height="6" viewBox="0 0 20 6" aria-hidden="true"><path d="M3 3h0M10 3h0M17 3h0" /></svg>
      </button>
      <dialog ref={menu} className="menu" aria-label="ตัวเลือกของทริป" onClick={onBeside}>
        <button type="button" onClick={onEdit}>แก้ไข</button>
        <button type="button" className="delete" onClick={ask}>ลบทริป</button>
        <button type="button" onClick={() => menu.current!.close()}>ปิด</button>
      </dialog>
      <dialog ref={question} className="question" role="alertdialog" aria-labelledby="question" onCancel={e => busy && e.preventDefault()}>
        <p id="question"><strong>ลบทริป "<bdi>{title}</bdi>" ใช่ไหม</strong> {along}ลบแล้วเรียกคืนไม่ได้</p>
        {failure && <p className="error" role="alert">{failure}</p>}
        <div className="actions">
          <button ref={cancel} type="button" className="second" aria-disabled={busy} onClick={() => !busy && question.current!.close()}>ยกเลิก</button>
          <button type="button" className="primary danger" disabled={!!failure} aria-disabled={busy} onClick={remove}>{busy ? 'กำลังลบ…' : 'ลบ'}</button>
        </div>
      </dialog>
    </>
  )
}
