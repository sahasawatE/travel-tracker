import { groupOf } from '../data/groups.ts'
import { placeAndDates, type Trip } from '../data/trips.ts'
import { tripPath } from '../nav.ts'
import { Backup, type BackupProps } from './Backup.tsx'
import { Back, Chevron, type Filter, Filtered, Groups, Link, Stack } from './pieces.tsx'

/** Everything the map tells, in words: the way in for screen readers and the keyboard. */
export function TripList({ shown, backup, ...filter }: Filter & { shown: Trip[]; backup: BackupProps }) {
  return (
    <div className="screen list">
      <header>
        <Back />
        <h1 tabIndex={-1}>ทริปทั้งหมด</h1>
        <p role="status">{shown.length} ทริป</p>
      </header>
      <Groups {...filter} />
      <div className="sheet">
        {filter.visible.size < filter.groups.length && <Filtered {...filter} />}
        <ul>
          {shown.map(t => {
            const { name, color } = groupOf(t, filter.groups)
            return (
              <li key={t.id}>
                <Link to={tripPath(t.id)}>
                  <Stack layers={[color]} r={16} h={10} />
                  <span className="words"><strong>{t.title}</strong><small>{placeAndDates(t)} · <bdi>{name}</bdi></small></span>
                  <Chevron />
                </Link>
              </li>
            )
          })}
        </ul>
        {backup.onImport && <Backup {...backup} />}
      </div>
    </div>
  )
}
