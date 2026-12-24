import { formatDates, placeName, type Trip } from '../data/trips.ts'
import { TILES } from '../data/provinces.ts'
import { TOY } from '../map/render.ts'
import { tripPath } from '../nav.ts'
import { Add, Back, Chevron, Faces, type Filter, Link, Meeple, SmallSheet, Stack } from './pieces.tsx'

const R = 78, LAYER = 26 // of the layers taken apart, from province() in design/source/c_b2.py

type Props = Pick<Filter, 'trips' | 'onShowAll'> & { tileId: string; shown: Trip[]; onAdd: (tileId: string) => void }

export function ProvinceSheet({ tileId, trips, shown, onShowAll, onAdd }: Props) {
  const here = shown.filter(t => t.tileId === tileId)
  const name = placeName(tileId)
  const add = <Add onAdd={() => onAdd(tileId)}>เพิ่มทริปที่{name}</Add>
  const hidden = trips.filter(t => t.tileId === tileId).length - here.length
  if (!here.length) {
    return (
      <SmallSheet title={name} text={hidden ? `มี ${hidden} ทริปที่ซ่อนอยู่ เพราะปิดกลุ่มไว้` : 'ยังไม่เคยไป'}>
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
        <ol>
          {here.map((t, i) => (
            <li key={t.id}>
              <Stack layers={[t.group]} r={R} h={LAYER}>
                {i === 0 && <image href={`${import.meta.env.BASE_URL}landmarks/${landmark}.svg`} width={TOY.width * k} height={TOY.height * k} x={(-TOY.width / 2) * k} y={(TOY.foot - TOY.height) * k} />}
              </Stack>
              {i > 0 && <Meeple group="none" size={34} />}
              <Link to={tripPath(t.id)}>
                <strong>{t.title}</strong>
                <small>{formatDates(t.start, t.end)}</small>
                <Faces people={t.people} />
                <Chevron />
              </Link>
            </li>
          ))}
        </ol>
      </div>
      <div className="bar">{add}</div>
    </div>
  )
}
