import { placeAndDates, type Trip } from '../data/trips.ts'
import { back } from '../nav.ts'
import { NAMES } from './groups.ts'
import { Back, Face, Meeple, Stack, WholeMap } from './pieces.tsx'

export function TripView({ trip }: { trip: Trip }) {
  const { title, group, note, stops, people } = trip
  return (
    <div className="screen trip">
      <Back />
      <WholeMap />
      <div className="free" />
      <article className="sheet">
        <button type="button" className="close" aria-label="ปิด" onClick={back}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="m2 2 14 14M16 2 2 16" /></svg>
        </button>
        <h1 tabIndex={-1}>{title}</h1>
        <p className="muted">{placeAndDates(trip)}</p>
        <p className={`badge ${group}`}><Meeple group={group} size={20} />{NAMES[group]}</p>
        {note && <p className="note">{note}</p>}
        {stops.length > 0 && (
          <section>
            <h2>จุดที่แวะ</h2>
            <ol className="stops">
              {stops.map((name, i) => (
                <li key={i}>
                  <span className="number" aria-hidden="true"><Stack layers={[group]} r={20} h={12} /><b>{i + 1}</b></span>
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
      </article>
    </div>
  )
}
