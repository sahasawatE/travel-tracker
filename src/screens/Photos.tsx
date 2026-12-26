import { type KeyboardEvent, type TouchEvent, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { REFUSALS } from '../data/account.ts'
import { loadFile, type Photo } from '../data/photos.ts'
import type { Trip } from '../data/trips.ts'
import { current, go, tripPath } from '../nav.ts'
import { ask } from '../session.ts'
import { choose, FORM, giveUp, isWhole, load, removeOne, roomIn, sendAgain, takeBack, useBatch, useBatches } from '../uploads.ts'
import { Asking } from './GroupPage.tsx'
import { Close, Notice } from './pieces.tsx'

const CHOOSE_AGAIN = 'รูปที่ยังไม่ได้อัปโหลดต้องเลือกใหม่หลังเข้าสู่ระบบ' // files do not survive the way to Google
const nameOf = (n: number, title: string) => `รูปที่ ${n} ของทริป ${title}`

function Choose({ of, label }: { of: string; label: string }) {
  const batch = useBatch(of), { preparing, left } = batch, input = useRef<HTMLInputElement>(null)
  return <>
    {preparing > 0 && <p role="status">กำลังเตรียมรูป เหลือ {preparing} รูป</p>}
    {left && <p className="error" role="alert">{left}</p>}
    {roomIn(batch) > 0 && <button type="button" className="second choose-photos" onClick={() => input.current!.click()}>{label}</button>}
    {/* An iPhone turns its HEIC into the first of these types: https://bugs.webkit.org/show_bug.cgi?id=292350 */}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e => {
      const files = [...e.target.files!]
      e.target.value = '' // else the same file could not be chosen again
      if (files.length) void choose(of, files)
    }} />
  </>
}

/** Beside the button that leaves to sign in again, in the form of a new trip. */
export function PhotoLoss() {
  const { items, preparing } = useBatch(FORM)
  return items.length + preparing > 0 ? <p className="error" role="alert">{CHOOSE_AGAIN}</p> : null
}

/** In the form of a new trip. */
export function PhotoField() {
  const { items } = useBatch(FORM), field = useRef<HTMLFieldSetElement>(null)
  function remove(id: string) {
    flushSync(() => takeBack(FORM, id))
    field.current!.querySelector<HTMLElement>('.choose-photos')!.focus() // the button that had it is gone
  }
  return (
    <fieldset ref={field} className="field photos">
      <legend>รูป</legend>
      <p className="muted">ทุกคนที่เห็นทริปนี้จะเห็นรูปด้วย</p>
      <ul>
        {items.map((item, n) => (
          <li key={item.id}>
            <img src={item.url} alt={`รูปที่ ${n + 1} ที่เลือกไว้`} />
            <button type="button" className="take-back" aria-label={`เอารูปที่ ${n + 1} ออก`} onClick={() => remove(item.id)}><span aria-hidden="true">×</span></button>
          </li>
        ))}
      </ul>
      <Choose of={FORM} label="เลือกรูป" />
    </fieldset>
  )
}

/** Loaded for as long as it shows. */
function Picture({ photo, size, alt }: { photo: Photo; size: 'large' | 'small'; alt: string }) {
  const [url, setUrl] = useState<string | null>() // null: it cannot be loaded
  useEffect(() => {
    let gone = false, made: string | undefined
    void ask(() => loadFile(photo, size), 'look', blob => ({ blob })).then(answer => {
      if (gone) return
      if (typeof answer !== 'string') made = URL.createObjectURL(answer.blob)
      setUrl(made ?? null)
    })
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- each reading of the list makes new objects of the same photos
  }, [photo.id, size])
  return url ? <img src={url} alt={alt} width={photo.width} height={photo.height} /> : <span className="no-picture">{url === null ? 'โหลดรูปไม่ได้' : 'กำลังโหลด'}<i className="aside"> {alt}</i></span>
}

// The open photo is an entry of the browser history on the same address: the back button closes it.
function subscribe(listener: () => void) {
  addEventListener('popstate', listener)
  return () => removeEventListener('popstate', listener)
}
const opened = (): string | undefined => history.state?.photo
const changed = () => dispatchEvent(new PopStateEvent('popstate'))
function open(photo: string) {
  history.pushState({ depth: (history.state?.depth ?? 0) + 1, from: current(), photo }, '')
  changed()
}
function turnTo(photo: string) {
  history.replaceState({ ...history.state, photo }, '')
  changed()
}

const toTitle = () => {
  if (document.activeElement === document.body) document.querySelector<HTMLElement>('.trip h1')?.focus() // the button that had the focus is gone
}

/** On the screen of a trip. */
export function Photos({ trip, mayChange, onSignIn }: { trip: Trip; mayChange: boolean; onSignIn?: () => void }) { // onSignIn: the session has ended
  const { id, title } = trip, { there, trouble, items, preparing, done, failure } = useBatch(id)
  const shown = useSyncExternalStore(subscribe, opened), under = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    void load(id)
    const onFront = () => { if (document.visibilityState === 'visible') void load(id, true) } // photos of others may have arrived
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) onFront() }
    document.addEventListener('visibilitychange', onFront)
    addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onFront)
      removeEventListener('pageshow', onShow)
    }
  }, [id])
  const known = there?.filter(p => !items.some(i => i.id === p.id)) ?? [], whole = known.filter(p => p.uploaded), list = [...whole, ...known.filter(p => !p.uploaded)]
  const n = (photo: Photo) => list.indexOf(photo) + 1
  async function remove(photo: Photo) {
    const why = await removeOne(photo)
    if (!isWhole(photo)) {
      if (opened()) history.back()
      setTimeout(toTitle, 100) // once the viewer has gone
    }
    return why
  }
  function answer(job: (trip: string) => unknown) {
    void job(id)
    under.current!.focus()
  }
  if (!mayChange && !list.length && !trouble) return null
  const visited = whole.find(p => p.id === shown)
  return (
    <section className="photos">
      <h2 ref={under} tabIndex={-1}>รูป</h2>
      {trouble && <p className="retry">โหลดรูปไม่ได้ <button type="button" className="second" onClick={() => answer(load)}>ลองใหม่</button></p>}
      <ul>
        {list.map(p => (
          <li key={p.id}>
            {p.uploaded ? <button type="button" className="picture" onClick={() => open(p.id)}><Picture photo={p} size="small" alt={nameOf(n(p), title)} /></button>
              : <div className="no-picture">
                <span>ไฟล์ไม่ครบ</span>
                {mayChange && <Asking className="plain" label="เอาออก" name={`เอารูปที่ ${n(p)} ออก`} action="ลบ" onYes={() => remove(p)}
                  title={`เอารูปที่ ${n(p)} ออกใช่ไหม`} text="ไฟล์ของรูปนี้มีไม่ครบ อาจกำลังอัปโหลดอยู่ อัปโหลดไม่จบ หรือลบค้างไว้" />}
              </div>}
          </li>
        ))}
        {items.map(item => <li key={item.id} className="waiting"><img src={item.url} alt="รูปที่ยังไม่ได้อัปโหลด" /></li>)}
      </ul>
      <p role="status">{!failure && items.length > 0 && `อัปโหลดแล้ว ${done} จาก ${done + items.length + preparing} รูป`}</p>
      {!failure && items.length > 0 && <progress value={done} max={done + items.length + preparing} aria-hidden="true" />}
      {failure && <>
        <p className="error" role="alert">อัปโหลดไม่สำเร็จ {items.length} รูป ทริปบันทึกไว้แล้ว {onSignIn ? `${REFUSALS.photo['signed-out']} ${CHOOSE_AGAIN}` : failure}</p>
        <div className="actions">
          <button type="button" className="second" onClick={() => answer(giveUp)}>ไม่ใส่รูปที่เหลือ</button>
          {onSignIn ? <button type="button" id="sign-in" className="primary" onClick={onSignIn}>เข้าสู่ระบบอีกครั้ง</button>
            : <button type="button" className="primary" onClick={() => answer(sendAgain)}>ลองอีกครั้ง</button>}
        </div>
      </>}
      {mayChange && !failure && there && <Choose of={id} label="เพิ่มรูป" />}
      {visited && <Viewer title={title} photos={whole} photo={visited} n={n} onDelete={mayChange ? () => remove(visited) : undefined} />}
    </section>
  )
}

const SWIPE = 50 // px to the side
function Viewer({ title, photos, photo, n, onDelete }: { title: string; photos: Photo[]; photo: Photo; n: (photo: Photo) => number; onDelete?: () => Promise<string | null> }) {
  const dialog = useRef<HTMLDialogElement>(null), from = useRef<{ x: number; y: number }>(undefined)
  useLayoutEffect(() => {
    const it = dialog.current!
    it.showModal()
    return () => {
      it.close() // gives the focus back, unless what had it is gone
      setTimeout(toTitle, 100)
    }
  }, [])
  const at = photos.indexOf(photo), before = photos[at - 1], after = photos[at + 1]
  const move = (to?: Photo) => to && turnTo(to.id)
  function onKeyDown(e: KeyboardEvent) {
    if ((e.target as Element).closest('.question')) return
    if (e.key === 'ArrowLeft') move(before)
    if (e.key === 'ArrowRight') move(after)
  }
  const onTouchStart = ({ touches }: TouchEvent) => { from.current = touches.length > 1 || (visualViewport?.scale ?? 1) > 1.01 ? undefined : { x: touches[0].clientX, y: touches[0].clientY } } // two fingers zoom, and one then moves the picture
  function onTouchEnd({ changedTouches }: TouchEvent) {
    if (!from.current) return
    const { clientX, clientY } = changedTouches[0]
    const x = clientX - from.current.x, y = clientY - from.current.y
    from.current = undefined
    if (Math.abs(x) >= SWIPE && Math.abs(x) > 2 * Math.abs(y)) move(x < 0 ? after : before)
  }
  const close = () => history.back()
  return (
    <dialog ref={dialog} className="viewer" aria-label={`รูปของทริป ${title}`} {...{ onKeyDown, onTouchStart, onTouchEnd }} onCancel={e => {
      if (e.target !== e.currentTarget) return
      e.preventDefault()
      close()
    }} onClose={e => e.target === e.currentTarget && opened() && close()}>
      <header>
        <p aria-live="polite">{at + 1} จาก {photos.length}</p>
        <Close onClick={close} />
      </header>
      <Picture key={photo.id} photo={photo} size="large" alt={nameOf(n(photo), title)} />
      <footer>
        <button type="button" aria-label="รูปก่อนหน้า" aria-disabled={!before} onClick={() => move(before)}><span aria-hidden="true">‹</span></button>
        {onDelete && <Asking className="delete-photo" label="ลบรูปนี้" action="ลบ" onYes={onDelete} title="ลบรูปนี้ใช่ไหม" text="ลบแล้วเรียกคืนไม่ได้" />}
        <button type="button" aria-label="รูปถัดไป" aria-disabled={!after} onClick={() => move(after)}><span aria-hidden="true">›</span></button>
      </footer>
    </dialog>
  )
}

/** In the question before a trip is deleted. */
export function PhotoCount({ trip }: { trip: string }) {
  const { there = [] } = useBatch(trip)
  return there.length ? `รวมรูป ${there.length} รูป ` : null
}

/** On the map: photos go up while their trip is not open, too. */
export function UploadNotices({ trips }: { trips: Trip[] }) {
  const batches = useBatches()
  return trips.filter(t => batches[t.id]?.items.length).map(t => batches[t.id].failure
    ? <Notice key={t.id} text={<>รูปของทริป <bdi>{t.title}</bdi> อัปโหลดไม่สำเร็จ {batches[t.id].items.length} รูป</>} action="เปิดดู" id="failed-photos" onAction={() => go(tripPath(t.id), '#failed-photos')} />
    : <p key={t.id} className="notice" role="status">กำลังอัปโหลดรูปของทริป <bdi>{t.title}</bdi></p>)
}
