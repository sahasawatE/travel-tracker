import { useLayoutEffect, useRef } from 'react'
import { groupOf } from '../data/groups.ts'
import { formatDates, MAX_LAYERS, placeName, type Trip } from '../data/trips.ts'
import { TILES } from '../data/provinces.ts'
import type { MapHandle } from '../map/MapView.tsx'
import { OPEN_MS } from '../map/motion.ts'
import { HALF, tileHeight, TOY } from '../map/render.ts'
import { tripPath } from '../nav.ts'
import { Add, Back, Chevron, Faces, type Filter, Link, Meeple, SmallSheet, Stack } from './pieces.tsx'

const R = 78, LAYER = 26 // of the layers taken apart, from province() in design/source/c_b2.py

type Props = Pick<Filter, 'trips' | 'groups' | 'onShowAll'> & { tileId: string; shown: Trip[]; waiting?: string; onAdd: (tileId: string) => void; locate: MapHandle['locate'] }

/**
 * Lets the layers fly from their stack on the map, r wide at x, y, to their places in the list.
 * What flies are copies in the box sky: the list itself would cut them off, and has to scroll from the first frame.
 */
function separate(list: HTMLElement, sky: HTMLElement, { x, y, r }: { x: number; y: number; r: number }): () => void {
  const options = { duration: OPEN_MS, easing: 'cubic-bezier(.215, .61, .355, 1)' } // close to the way of the camera
  const rows = [...list.children], layers = Math.min(MAX_LAYERS, rows.length), box = sky.getBoundingClientRect()
  const top = { x: R + 1, y: HALF * R + 1 }, transformOrigin = `${top.x}px ${top.y}px` // centre of the top face inside the picture
  const moves = rows.flatMap((row, i) => {
    const stack = row.querySelector('.stack')!, end = stack.getBoundingClientRect(), copy = stack.cloneNode(true) as SVGElement
    copy.style.left = `${end.left - box.left}px`
    copy.style.top = `${end.top - box.top}px`
    sky.prepend(copy) // the newest lies on top
    const rise = (tileHeight(layers, r) / layers) * Math.max(1, layers - i)
    const start = `translate(${x - end.left - top.x}px, ${y - rise - end.top - top.y}px) scale(${r / R})`
    return [
      copy.animate([{ transform: start, transformOrigin }, { transform: 'none', transformOrigin }], options),
      stack.animate([{ opacity: 0 }, { opacity: 0 }], options),
      row.animate([{ backgroundSize: '2px 0%' }, { backgroundSize: '2px 100%' }], options),
      ...[...row.querySelectorAll('a, .meeple')].map(e => e.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], options)),
      ...['::before', '::after'].map(pseudoElement => row.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], { ...options, pseudoElement })),
    ]
  })
  const land = () => {
    list.removeEventListener('scroll', land)
    moves.forEach(m => m.cancel())
    sky.replaceChildren()
  }
  list.addEventListener('scroll', land) // the copies would not follow
  moves[0].onfinish = land
  return land
}

export function ProvinceSheet({ tileId, trips, groups, shown, waiting, onShowAll, onAdd, locate }: Props) {
  const list = useRef<HTMLOListElement>(null), sky = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const from = locate(tileId) // before the camera sets off
    if (!list.current || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    return separate(list.current, sky.current!, from)
  }, [locate, tileId])
  const here = shown.filter(t => t.tileId === tileId)
  const name = placeName(tileId)
  const add = <Add onAdd={() => onAdd(tileId)}>เพิ่มทริปที่{name}</Add>
  const hidden = trips.filter(t => t.tileId === tileId).length - here.length
  if (!here.length) {
    return (
      <SmallSheet title={name} text={hidden ? `มี ${hidden} ทริปที่ซ่อนอยู่ เพราะปิดกลุ่มไว้` : waiting ?? 'ยังไม่เคยไป'}>
        <div className="actions">
          {hidden > 0 && <button type="button" className="second" onClick={onShowAll}>แสดงทุกกลุ่ม</button>}
          {add}
        </div>
      </SmallSheet>
    )
  }
  const k = TOY.scale * R, landmark = TILES.find(t => t.id === tileId)!.landmark
  return (
    <div className="screen province">
      <header>
        <Back />
        <h1 tabIndex={-1}>{name}</h1>
        <p>{here.length} ทริป{hidden > 0 && <span>ซ่อนอีก {hidden} ทริป</span>}</p>
      </header>
      <div className="layers">
        <div className="free" />
        <ol ref={list}>
          {here.map((t, i) => {
            const { name, color } = groupOf(t, groups)
            return <li key={t.id}>
              <Stack layers={[color]} r={R} h={LAYER}>
                {i === 0 && <image href={`${import.meta.env.BASE_URL}landmarks/${landmark}.svg`} width={TOY.width * k} height={TOY.height * k} x={(-TOY.width / 2) * k} y={(TOY.foot - TOY.height) * k} />}
              </Stack>
              {i > 0 && <Meeple color="none" size={34} />}
              <Link to={tripPath(t.id)}>
                <strong>{t.title}</strong>
                <small>{formatDates(t.start, t.end)} · <span><bdi>{name}</bdi></span></small>
                <Faces people={t.people} />
                <Chevron />
              </Link>
            </li>
          })}
        </ol>
        <div className="sky" ref={sky} aria-hidden="true" />
      </div>
      <div className="bar">{add}</div>
    </div>
  )
}
