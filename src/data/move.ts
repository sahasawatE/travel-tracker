import { digest, lastDownloaded, noteDownload } from './backup.ts'
import { tidy } from './draft.ts'
import { type Group, groupOf } from './groups.ts'
import { backUp, contentOf, KEY, MOVED_KEY, parseTrips, saveTrips, type Trip } from './trips.ts'

// Trips on their way between a device and an account. Part of what only a person who signs in needs.

const BROKEN = /\0|\p{Surrogate}/u // half a character, or one that Postgres cannot store
const longer = (text: string, most: number) => [...text].length > most

export const BAD_ID = 'รหัสของทริปใช้กับบัญชีไม่ได้' // the one thing about a trip that no form changes
/** Why the database would refuse this trip, by the checks of its table. undefined: it fits. */
export function unfit({ id, title, start, end, people, stops, note }: Trip): string | undefined {
  if (BROKEN.test(id) || longer(id, 100)) return BAD_ID
  for (const [field, texts] of Object.entries({ ชื่อทริป: [title], ชื่อคน: people, จุดแวะ: stops, บันทึก: [note] }))
    if (texts.some(text => BROKEN.test(text))) return `${field}มีตัวอักษรที่เสียอยู่`
  if (!title) return 'ไม่มีชื่อทริป'
  if (longer(title, 200)) return 'ชื่อทริปยาวเกิน 200 ตัวอักษร'
  if ([start, end].some(date => !/^\d{4}-/.test(date) || date < '0001')) return 'วันที่ไม่ถูกต้อง'
  if (people.length > 100) return 'มีคนไปด้วยเกิน 100 คน'
  if (stops.length > 100) return 'มีจุดแวะเกิน 100 แห่ง'
  if (people.some(name => longer(name, 100))) return 'มีชื่อคนยาวเกิน 100 ตัวอักษร'
  if (stops.some(name => longer(name, 100))) return 'มีชื่อจุดแวะยาวเกิน 100 ตัวอักษร'
  if (longer(note, 5000)) return 'บันทึกยาวเกิน 5,000 ตัวอักษร'
}

/** The texts as the form of a trip would leave them. */
export const tidied = <T extends Pick<Trip, 'title' | 'people' | 'stops' | 'note'>>(t: T): T =>
  ({ ...t, title: tidy(t.title), people: t.people.map(tidy).filter(Boolean), stops: t.stops.map(tidy).filter(Boolean), note: t.note.trim() })

const whole = (t: Trip) => t.id + contentOf(t)

/**
 * Takes trips that the account holds by now out of the list and keeps them beside it. false: not all of it could be written.
 * They are written beside first, so whatever happens in between leaves them in both places, never in none.
 */
export function putAside(s: Storage, moved: Trip[], person: string): boolean {
  const gone = new Set(moved.map(whole)) // one that was edited meanwhile is another trip, and stays
  try {
    for (;;) {
      const raw = s.getItem(KEY) ?? '[]', { trips } = parseTrips(raw), out = trips.filter(t => gone.has(whole(t)))
      if (!out.length) return true
      const before = s.getItem(MOVED_KEY) ?? '[]'
      let aside: (Trip | null)[] | undefined // whatever else is in it stays in it
      try {
        aside = JSON.parse(before)
      } catch {
        // stays undefined
      }
      if (!Array.isArray(aside)) {
        if (!backUp(s, before)) return false
        aside = []
      }
      const known = new Set(aside.map(t => t && whole(t))), fresh = out.map(t => ({ ...t, movedTo: person })).filter(t => !known.has(whole(t)))
      if (fresh.length) s.setItem(MOVED_KEY, JSON.stringify([...aside, ...fresh]))
      if ((s.getItem(KEY) ?? '[]') !== raw) continue // another tab has written
      const rest = trips.filter(t => !out.includes(t)), backedUp = lastDownloaded(s, trips) === digest(trips)
      if (!saveTrips(s, rest)) return false
      if (backedUp) noteDownload(s, rest) // the file that holds all of them holds these too
      return true
    }
  } catch {
    return false
  }
}

/** Trips of an account as any device can import them: its three groups are all it knows, so the real name goes beside. */
export const forDevice = (trips: Trip[], groups: Group[]): Trip[] => trips.map(t => {
  const { color, name, private: own } = groupOf(t, groups), { id, title, tileId, start, end, people, stops, note } = t
  return { id, title, tileId, group: own ? 'solo' : color === 'family' ? color : 'friends', start, end, people, stops, note, groupName: name }
})
