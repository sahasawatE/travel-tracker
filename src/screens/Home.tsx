import type { MouseEvent } from 'react'
import { formatDates, placeAndDates, placeName, type Trip, visitedCount } from '../data/trips.ts'
import type { Scene } from '../map/render.ts'
import { go, tripPath } from '../nav.ts'
import { GROUPS } from './groups.ts'
import { Add, Faces, type Filter, Filtered, Groups, Link, Stack } from './pieces.tsx'

const RECENT = 5

type Props = Filter & { shown: Trip[]; tiles: Scene['tiles']; damaged: boolean; onAdd: (e: MouseEvent) => void; covered: boolean }

/** covered: another screen lies over it. It still takes its place, which says where the map belongs. */
export function Home({ shown, tiles, damaged, onAdd, covered, ...filter }: Props) {
  const { trips, visible } = filter
  const empty = !trips.length, all = visible.size === GROUPS.length
  const newest = shown[0] as Trip | undefined
  return (
    <div className="screen home" inert={covered}>
      <header>
        <span className="logo"><Stack layers={['none']} r={12.5} h={6.5} /><Stack layers={['solo']} r={12.5} h={12} /><Stack layers={['friends']} r={12.5} h={18.5} /></span>
        <h1 tabIndex={-1}>Trip Tracker</h1>
        <p role="status"><span className="wide">{shown.length} ทริป ใน </span>{visitedCount(trips, visible)} จาก 77 จังหวัด</p>
      </header>
      <Groups {...filter} />
      {damaged && <p className="notice">อ่านทริปบางรายการไม่ได้ ข้อมูลเดิมยังเก็บไว้ในเครื่องนี้</p>}
      <div className="free">
        {empty && <p className="hint">แตะจังหวัดแรกที่เคยไป</p>}
      </div>
      <div className="sheet">
        {empty ? (
          <div className="welcome">
            <h2>แผนที่นี้รอสีจากคุณ</h2>
            <p>หนึ่งทริปคือหนึ่งชั้น ไปซ้ำตัวต่อก็สูงขึ้น</p>
          </div>
        ) : all ? newest && (
          <Link to={tripPath(newest.id)} className="newest">
            <Stack layers={tiles[newest.tileId].layers} r={18} h={8} />
            <span className="words"><strong>{newest.title}</strong><small>{placeAndDates(newest)}</small></span>
            <Faces people={newest.people} />
            <span className="open">เปิดบันทึกทริป</span>
          </Link>
        ) : <Filtered {...filter} />}
        {!empty && <button type="button" id="open-list" className="second" onClick={() => go('/', '#open-list', true)}>ดูเป็นรายการ</button>}
        {newest && (
          <section className="recent">
            <h2>ทริปล่าสุด</h2>
            <ul>
              {shown.slice(0, RECENT).map(t => (
                <li key={t.id}>
                  <Link to={tripPath(t.id)}>
                    <Stack layers={tiles[t.tileId].layers} r={16} h={tiles[t.tileId].layers.length > 1 ? 8 : 10} />
                    <span className="words"><strong>{placeName(t.tileId)}</strong><small>{t.title} · {formatDates(t.start, t.end)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Add onAdd={onAdd}>{empty ? 'เพิ่มทริปแรก' : 'เพิ่มทริป'}</Add>
      </div>
      <p className="key" aria-hidden="true">
        <Stack layers={['none']} r={14} h={8} />ยังไม่เคยไป
        <Stack layers={['family']} r={14} h={16} />1 ชั้น = 1 ทริป
      </p>
    </div>
  )
}
