import { type ReactNode, useLayoutEffect, useRef } from 'react'
import type { Group } from '../data/groups.ts'
import type { Trip } from '../data/trips.ts'
import { hexCorners } from '../map/geometry.ts'
import { type ColorId, COLORS, HALF, MEEPLE, SIDES } from '../map/render.ts'
import { back, go, href } from '../nav.ts'
import { chipColors } from './colors.ts'

/** A small stack like those on the map. children stand on its top face, whose centre is 0,0. */
export function Stack({ layers, r, h, children }: { layers: (ColorId | 'none')[]; r: number; h: number; children?: ReactNode }) {
  const at = (y: number, size = r) => hexCorners({ x: 0, y }, size)
  const points = (...p: { x: number; y: number }[]) => p.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const top = COLORS[layers.at(-1)!], height = 2 * HALF * r + h * layers.length + 2
  return (
    <svg className="stack" width={2 * r + 2} height={height} viewBox={`${-r - 1} ${-HALF * r - 1} ${2 * r + 2} ${height}`} aria-hidden="true">
      {[...layers].reverse().map((g, n) => {
        const a = at(h * n), b = at(h * (n + 1))
        return SIDES.map(([i, j], side) => (
          <polygon key={`${n}${side}`} points={points(a[i], a[j], b[j], b[i])} fill={COLORS[g].sides[side]} stroke={n ? COLORS[g].groove : COLORS[g].sides[side]} strokeWidth={n ? 1.2 : 0.6} />
        ))
      })}
      <polygon points={points(...at(0))} fill={top.rim} />
      <polygon points={points(...at(r * 0.015, r * 0.9))} fill={top.top} />
      {children}
    </svg>
  )
}

export function Meeple({ color, size }: { color: ColorId | 'none'; size: number }) {
  const { top, sides } = COLORS[color]
  return (
    <svg className="meeple" width={1.2 * size} height={1.2 * size} viewBox="-.55 -1.05 1.2 1.2" aria-hidden="true">
      <path d={MEEPLE} transform="translate(.1 0)" fill={sides[2]} />
      <path d={MEEPLE} fill={top} />
    </svg>
  )
}

export const Logo = () => <span className="logo"><Stack layers={['none']} r={12.5} h={6.5} /><Stack layers={['solo']} r={12.5} h={12} /><Stack layers={['friends']} r={12.5} h={18.5} /></span>

const TINTS = ['#ffd9e6', '#fff0c4', '#cff6e8', '#d9e2ff']
/** The same person has the same colour everywhere. */
const tint = (name: string) => TINTS[[...name].reduce((hash, c) => (hash * 36 + c.codePointAt(0)!) % 101, 0) % TINTS.length]
/** The first letter that says something: Thai writes some vowels before the consonant. */
const initial = (name: string) => name.match(/[^\sเแโใไ]/u)?.[0] ?? '?'
export const Face = ({ name }: { name: string }) => <span className="face" style={{ background: tint(name) }} aria-hidden="true">{initial(name)}</span>

const MAX_FACES = 4
/** Who came along, in the space of a card. */
export function Faces({ people }: { people: string[] }) {
  if (!people.length) return null
  const shown = people.length > MAX_FACES ? people.slice(0, MAX_FACES - 1) : people
  return (
    <span className="faces" role="img" aria-label={`ไปกับ ${people.join(', ')}`}>
      {shown.map((name, i) => <Face key={i} name={name} />)}
      {shown.length < people.length && <span className="face rest" aria-hidden="true">+{people.length - shown.length}</span>}
    </span>
  )
}

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const url = href(to)
  return (
    <a href={url} className={className} onClick={e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return // a new tab or window
      e.preventDefault()
      go(to, `a[href=${JSON.stringify(url)}]`)
    }}>{children}</a>
  )
}

const Arrow = () => <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2 2 10l8 8" /></svg>
export const Back = () => <button type="button" className="back" aria-label="ย้อนกลับ" onClick={back}><Arrow /></button>
const Cross = () => <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m2 2 14 14M16 2 2 16" /></svg>
export const Close = ({ onClick }: { onClick: () => void }) => <button type="button" className="close" aria-label="ปิด" onClick={onClick}><Cross /></button>
export const Notice = ({ text, action, id, onAction, onClose }: { text: ReactNode; action?: string; id?: string; onAction?: () => void; onClose?: () => void }) => (
  <div className="notice reminder">
    <p>{text}</p>
    {action && <button type="button" id={id} className="action" onClick={onAction}>{action}</button>}
    {onClose && <Close onClick={onClose} />}
  </div>
)
export const WholeMap = () => <Link to="/" className="whole-map"><Arrow />แผนที่ทั้งหมด</Link>
export const Chevron = () => <svg className="chevron" width="11" height="18" viewBox="0 0 11 18" aria-hidden="true"><path d="m2 2 7 7-7 7" /></svg>

export function Add({ children, onAdd }: { children: ReactNode; onAdd: () => void }) {
  return (
    <button type="button" className="primary" onClick={onAdd}>
      <svg width="16" height="16" aria-hidden="true"><path d="M1 8H15M8 1V15" /></svg>
      <span>{children}</span>
    </button>
  )
}

// ---------- the group filter
export type Filter = { trips: Trip[]; groups: Group[]; visible: Set<string>; onToggle: (id: string) => void; onShowAll: () => void }

export function Groups({ trips, groups, visible, onToggle, children }: Filter & { children?: ReactNode }) {
  const chips = useRef<HTMLDivElement>(null)
  // crowded: the names do not fit side by side, each next to its box; then they may wrap. fading: even so some are out of view.
  useLayoutEffect(() => {
    const row = chips.current!
    const fit = () => {
      const { scrollLeft, scrollTop } = row
      const tooLong = () => row.scrollWidth > row.clientWidth + 1 || row.scrollHeight > row.clientHeight + 1
      row.classList.remove('crowded', 'fading')
      row.classList.toggle('crowded', tooLong() || [...row.querySelectorAll('label')].some(e => e.querySelector('span')!.offsetTop >= e.querySelector('input')!.offsetTop + e.querySelector('input')!.offsetHeight))
      row.classList.toggle('fading', tooLong())
      row.scrollTo(scrollLeft, scrollTop)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(row.closest('.screen')!) // not the row, which changes its own height here
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [groups, trips, visible]) // names are bold while they are on
  return (
    <fieldset className="groups">
      <legend>กลุ่มบนแผนที่</legend>
      <div className="chips" ref={chips}>
        {groups.map(g => (
          <label key={g.id} style={chipColors(g.color)} onFocus={e => {
            // not for a press: the chip would slip away from under the finger
            if (e.target.matches(':focus-visible')) e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          }}>
            <input type="checkbox" checked={visible.has(g.id)} onChange={() => onToggle(g.id)} />
            <Meeple color={g.color} size={28} />
            <span>{g.name}</span>
            <b>{trips.filter(t => t.group === g.id).length}<i> ทริป</i></b>
          </label>
        ))}
        {children}
      </div>
    </fieldset>
  )
}

/** Says what the filter leaves; only of use while a group is off. */
export function Filtered({ trips, groups, visible, onShowAll }: Filter) {
  const on = groups.filter(g => visible.has(g.id)), count = trips.filter(t => visible.has(t.group)).length
  return (
    <div className="filtered">
      {on.length === 1 && <Meeple color={on[0].color} size={34} />}
      <p>
        <strong>{on.length ? <>{on.length === 1 ? <bdi>{on[0].name}</bdi> : `${on.length} กลุ่ม`} {count} ทริป</> : 'ยังไม่ได้เลือกกลุ่ม'}</strong>
        <span>{on.length ? `ซ่อนอีก ${groups.length - on.length} กลุ่มไว้อยู่` : 'ทุกกลุ่มถูกซ่อนไว้'}</span>
      </p>
      <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>
    </div>
  )
}

/** A screen with little to say: a small sheet above the map. */
export function SmallSheet({ title, text, children }: { title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className="screen small">
      <Back />
      <div className="free" />
      <div className="sheet">
        <div className="what">
          <Stack layers={['none']} r={22} h={10} />
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p>{text}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
