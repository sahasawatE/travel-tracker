import { placeAndDates, type Trip } from '../data/trips.ts'
import { tripPath } from '../nav.ts'
import { GROUPS, NAMES } from './groups.ts'
import { Back, Chevron, type Filter, Filtered, Groups, Link, Stack } from './pieces.tsx'

/** Everything the map tells, in words: the way in for screen readers and the keyboard. */
export function TripList({ shown, ...filter }: Filter & { shown: Trip[] }) {
  return (
    <div className="screen list">
      <header>
        <Back />
        <h1 tabIndex={-1}>ทริปทั้งหมด</h1>
        <p role="status">{shown.length} ทริป</p>
      </header>
      <Groups {...filter} />
      <div className="sheet">
        {filter.visible.size < GROUPS.length && <Filtered {...filter} />}
        <ul>
          {shown.map(t => (
            <li key={t.id}>
              <Link to={tripPath(t.id)}>
                <Stack layers={[t.group]} r={16} h={10} />
                <span className="words"><strong>{t.title}</strong><small>{placeAndDates(t)} · {NAMES[t.group]}</small></span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
