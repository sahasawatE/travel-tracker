import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { check, datesOf, dayOf, type Draft, type Errors, findTiles, FIRST_DAY, knownPeople, withEnd, withName, withStart } from '../data/draft.ts'
import type { Me } from '../data/account.ts'
import type { Group } from '../data/groups.ts'
import { formatDates, isDate, MAX_LAYERS, placeName, type Trip } from '../data/trips.ts'
import type { TileState } from '../map/render.ts'
import { then } from '../useTrips.ts'
import { chipColors } from './colors.ts'
import { Back, Close, Face, Meeple, Stack } from './pieces.tsx'

const MAX = { title: 80, name: 40, stop: 60, note: 1000 }
const RECENT_NAMES = 8 // more would make the form screens long

type Common = { trips: Trip[]; seen?: Trip; waiting?: string; onClose: () => void } // seen: the trip that is being edited, not added. waiting: why the trips are not known yet

const Step = ({ n, seen }: { n: number; seen?: Trip }) => <p className="step">{seen ? 'แก้ไขทริป' : `${n} จาก 2`}</p>
/** The trips a province has beside the edited one. */
const others = (trips: Trip[], tileId?: string, seen?: Trip) => trips.filter(t => t.tileId === tileId && t.id !== seen?.id).length

/** Step 1: which province. A tap on the map chooses too. */
export function ChoosePlace({ tileId, trips, seen, waiting, state, onChoose, onUse, onClose }: Common & { tileId?: string; state?: TileState; onChoose: (tileId: string) => void; onUse: () => void }) {
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const screen = useKeyboard()
  const found = findTiles(query)
  const visits = others(trips, tileId, seen)
  const choose = (id: string) => {
    setQuery('')
    input.current!.blur() // the keyboard hides the button that comes next
    onChoose(id)
  }
  return (
    <div className="screen add choose" ref={screen}>
      <header>
        <Back />
        <h1 tabIndex={-1}>ไปจังหวัดไหนมา</h1>
        <Step n={1} seen={seen} />
        <Close onClick={onClose} />
      </header>
      <form role="search" className="search" onSubmit={e => {
        e.preventDefault()
        if (found.length) choose(found[0].id)
      }}>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M13 13 18 18M14 8A6 6 0 1 1 2 8 6 6 0 0 1 14 8Z" /></svg>
        <input ref={input} type="search" aria-label="ค้นหาจังหวัด" placeholder="ค้นหาจังหวัด" autoComplete="off" enterKeyHint="search" maxLength={40} value={query} onChange={e => setQuery(e.target.value)} />
        {query.trim() && (
          <div className="found">
            <p role="status">{found.length ? `พบ ${found.length} จังหวัด` : <>ไม่พบจังหวัดที่ชื่อ “<bdi>{query.trim()}</bdi>”</>}</p>
            {found.length > 0 && (
              <ul>
                {found.map(t => <li key={t.id}><button type="button" onClick={() => choose(t.id)}>{t.name}</button></li>)}
              </ul>
            )}
          </div>
        )}
      </form>
      <div className="free" />
      <div className="sheet">
        <div className="what" role="status">
          <Stack layers={state?.layers.slice(-1) ?? ['none']} r={22} h={14} />
          <div>
            <h2>{tileId ? placeName(tileId) : 'ยังไม่ได้เลือกจังหวัด'}</h2>
            <p>
              {!tileId ? 'แตะบนแผนที่ หรือพิมพ์ค้นหา'
                : waiting ? waiting
                : !visits ? 'ยังไม่เคยไป ทริปนี้จะเป็นชั้นแรก'
                  : visits < MAX_LAYERS ? `เคยไปแล้ว ${visits} ทริป ทริปนี้จะเป็นชั้นที่ ${visits + 1}` : `เคยไปแล้ว ${visits} ทริป`}
            </p>
          </div>
        </div>
        <button type="button" id="use-place" className="primary" disabled={!tileId} onClick={onUse}>ใช้จังหวัดนี้</button>
      </div>
    </div>
  )
}

type FormProps = Common & {
  tileId: string
  draft: Draft
  groups: Group[]
  group?: Group // none: the chosen one does not exist any more
  onChange: (change: (draft: Draft) => Draft) => void
  onPlace: () => void
  onSave: () => string | null | Promise<string | null> // why it was not saved
  onSignIn?: () => void // nothing can be saved before
  saving?: boolean // it was pressed before the form was left and opened again
  note?: ReactNode // what became of it
  photos?: ReactNode
  lost?: ReactNode // what of them the way to sign in again takes along
  me?: Me // not to be offered as company
  onRestart?: () => void // the draft was left here earlier; back to the trip as it is stored
}

/** Step 2: everything else. */
export function TripForm({ tileId, trips, seen, waiting, draft, groups, group, onChange, onPlace, onSave, onSignIn, saving = false, note, photos, lost, me, onRestart, onClose }: FormProps) {
  const [tried, setTried] = useState(false) // from then on errors come and go while typing
  const [failure, setFailure] = useState<string | null>(null)
  const [waits, setWaits] = useState(false), busy = waits || saving
  const saved = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const screen = useKeyboard()
  const id = useId(), today = dayOf()
  const errors: Errors = tried ? check(draft, today, seen) : {}
  const name = placeName(tileId), nth = others(trips, tileId, seen) + 1
  const set = (part: Partial<Draft>) => onChange(d => ({ ...d, ...part }))
  const { start, end } = draft, { start: from, end: to } = datesOf(draft, seen)

  const cards = useRef<HTMLFieldSetElement>(null)

  function save(e: FormEvent) {
    e.preventDefault()
    if (saved.current || saving) return // the second tap of two
    setTried(true)
    const [first] = Object.keys(check(draft, dayOf(), seen))
    if (first) {
      setFailure(null)
      return form.current!.querySelector<HTMLElement>(`[name=${first}]`)!.focus()
    }
    if (!group) {
      setFailure(null)
      return (cards.current!.querySelector('input') ?? cards.current!).focus()
    }
    saved.current = true
    const answer = onSave()
    if (answer instanceof Promise) {
      setWaits(true)
      setFailure(null)
    }
    void then(answer, why => {
      setWaits(false)
      if (!why) return
      saved.current = false
      setFailure(why)
    })
  }
  /** Return on a phone keyboard means "done with this field", never "save a half filled form". */
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
  }
  const field = (key: keyof Errors) => ({ name: key, id: id + key, 'aria-invalid': !!errors[key], 'aria-describedby': errors[key] && `${id}${key}-error`, required: true })
  const error = (key: keyof Errors) => errors[key] && <p className="error" id={`${id}${key}-error`}>{errors[key]}</p>

  return (
    <div className={`screen add form ${seen ? 'edit' : ''}`} ref={screen}>
      <header>
        <Back />
        <h1 tabIndex={-1}><span>{seen ? 'แก้ไขทริป' : 'เพิ่มทริป'}<i>ที่</i></span><b>{name}</b></h1>
        <Step n={2} seen={seen} />
        <Close onClick={onClose} />
      </header>
      <div className="free" />
      <form ref={form} className="sheet" noValidate onSubmit={save} onKeyDown={onKeyDown}>
        <div className="fields" inert={busy}>
          {note && <div className="unsaved"><p role="status">{note}</p></div>}
          {onRestart && (
            <div className="unsaved">
              <p>มีการแก้ไขที่ยังไม่ได้บันทึก</p>
              <button type="button" onClick={onRestart}>เริ่มจากฉบับที่บันทึกไว้</button>
            </div>
          )}
          <div className="place">
            <Stack layers={[group?.color ?? 'none']} r={15} h={10} />
            <p><strong>{name}</strong><small>{waiting ?? (nth > MAX_LAYERS ? `ทริปที่ ${nth}` : `ชั้นที่ ${nth}`) + ' ของจังหวัดนี้'}</small></p>
            <button type="button" onClick={onPlace}>เปลี่ยน</button>
          </div>

          <div className="field">
            <label htmlFor={`${id}title`}>ชื่อทริป</label>
            <input {...field('title')} type="text" autoComplete="off" enterKeyHint="done" maxLength={MAX.title} value={draft.title} onChange={e => set({ title: e.target.value })} />
            {error('title')}
          </div>

          <div className="dates">
            <div className="field">
              <label htmlFor={`${id}start`}>วันไป</label>
              <input {...field('start')} type="date" min={FIRST_DAY} max={today} value={start} onChange={({ target: { value } }) => onChange(d => withStart(d, value))} onBlur={() => from !== start && onChange(d => withStart(d, from))} />
              {error('start')}
            </div>
            <div className="field">
              <label htmlFor={`${id}end`}>วันกลับ</label>
              <input {...field('end')} type="date" min={from || FIRST_DAY} max="9999-12-31" value={end} onChange={({ target: { value } }) => onChange(d => withEnd(d, value))} onBlur={() => to !== end && onChange(d => withEnd(d, to))} />
              {error('end')}
            </div>
            {isDate(from) && isDate(to) && from <= to && <p className="chosen" role="status">{formatDates(from, to)}</p>}
          </div>

          <fieldset ref={cards} className="field" tabIndex={-1} aria-describedby={group ? undefined : `${id}group-error`}>
            <legend>กลุ่ม</legend>
            {!group && <p className={waiting ? 'muted' : 'error'} role="alert" id={`${id}group-error`}>{groups.length ? 'กลุ่มที่เลือกไว้ไม่มีแล้ว เลือกกลุ่มใหม่' : waiting ?? 'ยังไม่มีกลุ่มให้เลือก'}</p>}
            <div className="group-cards">
              {groups.map(g => (
                <label key={g.id} style={chipColors(g.color)}>
                  <input type="radio" name="group" checked={g === group} onChange={() => set({ group: g.id })} />
                  <Meeple color={g === group ? 'none' : g.color} size={24} />
                  {g.name}
                  {g.private && <svg className="lock" width="13" height="15" viewBox="0 0 16 18" aria-hidden="true"><path d="M4 8V5.5A4 4 0 0 1 12 5.5V8" /><rect x="1.5" y="8" width="13" height="9.5" rx="2.5" /></svg>}
                </label>
              ))}
            </div>
          </fieldset>

          <Names title="ไปกับใคร" one="คน" hint="พิมพ์ชื่อคนที่ไปด้วย" limit={MAX.name} known={knownPeople(trips, group?.members?.filter(m => m.id !== me?.id).map(m => m.name))} chosen={draft.people} text={draft.person}
            onChange={(people, person) => set({ people, person })}>{n => <Face name={n} />}</Names>
          <Names title="จุดแวะ" one="จุดแวะ" hint="พิมพ์ชื่อที่เที่ยวหรือร้าน" limit={MAX.stop} known={[]} chosen={draft.stops} text={draft.stop}
            onChange={(stops, stop) => set({ stops, stop })} />

          <div className="field">
            <label htmlFor={`${id}note`}>บันทึก</label>
            <textarea id={`${id}note`} rows={2} maxLength={MAX.note} value={draft.note} onChange={e => set({ note: e.target.value })} />
          </div>
          {photos}
        </div>
        <div className="save">
          {failure && <p className="error" role="alert">{failure}</p>}
          {onSignIn && lost}
          {onSignIn && <button type="button" id="sign-in" className="second" onClick={onSignIn}>เข้าสู่ระบบอีกครั้ง</button>}
          <button className="primary" aria-disabled={busy}>{busy ? 'กำลังบันทึก…' : seen ? 'บันทึกการแก้ไข' : 'วางหมุด'}</button>
        </div>
      </form>
    </div>
  )
}

type NamesProps = {
  title: string
  one: string // what the box adds
  hint: string
  limit: number
  known: string[]
  chosen: string[]
  text: string // typed, not added yet
  onChange: (chosen: string[], text: string) => void
  children?: (name: string) => ReactNode
}

/** Names to switch on and off, and a box for new ones. */
function Names({ title, one, hint, limit, known, chosen, text, onChange, children }: NamesProps) {
  const [all, setAll] = useState(false)
  const box = useRef<HTMLFieldSetElement>(null)
  const add = () => onChange(withName(chosen, text), '')
  const names = [...new Set([...known.filter((n, i) => all || i < RECENT_NAMES || chosen.includes(n)), ...chosen])]
  const hidden = known.some(n => !names.includes(n))
  function showAll() {
    const first = known.find(n => !names.includes(n))!
    flushSync(() => setAll(true))
    box.current!.querySelectorAll('input')[known.indexOf(first)].focus() // the button that had it is gone
  }
  return (
    <fieldset ref={box} className="field names">
      <legend>{title}</legend>
      {names.map(n => (
        <label key={n}>
          <input type="checkbox" checked={chosen.includes(n)} onChange={e => onChange(e.target.checked ? [...chosen, n] : chosen.filter(c => c !== n), text)} />
          {children?.(n)}
          <span>{n}</span>
        </label>
      ))}
      {hidden && <button type="button" className="all" onClick={showAll}>ดูทั้งหมด</button>}
      <div className="new">
        <input type="text" aria-label={hint} placeholder={hint} autoComplete="off" enterKeyHint="done" maxLength={limit} value={text}
          onChange={e => onChange(chosen, e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add()
          }} />
        <button type="button" aria-label={`เพิ่ม${one}`} onClick={add}><svg width="16" height="16" aria-hidden="true"><path d="M1 8H15M8 1V15" /></svg></button>
      </div>
    </fieldset>
  )
}

/**
 * Fits a screen into what an on-screen keyboard leaves free: it covers the page without telling the layout.
 * The screen gets --seen-top and --seen-height of that area, the class typing while a keyboard is up, and short when that leaves little.
 */
function useKeyboard() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const view = window.visualViewport, screen = ref.current!
    if (!view) return
    let height = 0
    const fit = () => {
      if (Math.abs(view.scale - 1) > 0.01) return // the page is zoomed: that is not a keyboard
      const typing = innerHeight - view.height > 120 // less is a browser bar
      screen.style.setProperty('--seen-top', `${view.offsetTop}px`)
      screen.style.setProperty('--seen-height', `${view.height}px`)
      screen.classList.toggle('typing', typing)
      screen.classList.toggle('short', typing && view.height < 360)
      if (typing && height !== view.height && screen.contains(document.activeElement)) document.activeElement!.scrollIntoView({ block: 'nearest' })
      height = view.height
    }
    fit()
    view.addEventListener('resize', fit)
    view.addEventListener('scroll', fit)
    return () => {
      view.removeEventListener('resize', fit)
      view.removeEventListener('scroll', fit)
    }
  }, [])
  return ref
}
