import { useEffect, useRef } from 'react'
import * as account from './data/account.ts'
import type { AccountTrip, Book, Failure } from './data/account.ts'
import type { Group } from './data/groups.ts'
import { forDevice } from './data/move.ts'
import * as photos from './data/photos.ts'
import { accountPath, movePath } from './nav.ts'
import { arrived, BOOK, follow, forget, never, NO_ANSWER, REFUSED, type Saved, set, signOut, state, TOLD, USER } from './useTrips.ts'
import { drop, load, pause, idsIn } from './uploads.ts'

// What the page does with the account of the person signed in. Part of what only such a person needs; useTrips.ts keeps the state.

const wordOf = (e: unknown) => (typeof e === 'string' ? e : 'offline') as Failure // an Error: something unforeseen
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    forget(key) // no room: an old copy would be worse than none
  }
}

account.onSignedOut(() => {
  follow()
  if (state.id) set({ ...state, trouble: 'signed-out' })
})

/** before: the person who was signed in here. */
export async function arriveAs(before: string | null, ...answer: Parameters<typeof account.arrive>) {
  try {
    const id = await account.arrive(...answer)
    if (id !== before) forget(BOOK, TOLD)
    write(USER, id)
    arrived(id, undefined, !before || before === id)
  } catch (e) {
    const why: string = wordOf(e)
    arrived(before, why === 'offline' ? NO_ANSWER : why === 'denied' ? REFUSED : why)
  }
}

/** Groups that this page has left or deleted itself: nobody needs to be told that they are gone. */
export const own = new Set<string>()
/** Being left or deleted at this moment. */
const leaving = new Set<string>()
/** Of these the answer was lost: the look directly after it shows whether it is done. */
const unsure = new Map<string, () => void>()

/** The same content stays the same object, so that nothing is drawn anew. */
const kept = <T>(old: T | undefined, now: T): T => (JSON.stringify(old) === JSON.stringify(now) ? old! : now)
function take(book: Book) {
  const old = state.book, next = { ...book, groups: kept(old?.groups, book.groups), trips: kept(old?.trips, book.trips) }
  const shut = old?.groups.filter(g => !own.has(g.id) && !book.groups.some(b => b.id === g.id)).map(g => g.name) ?? []
  write(BOOK, JSON.stringify(next))
  set({ ...state, book: next, trouble: undefined, shut: shut.length ? [...state.shut ?? [], ...shut] : state.shut })
}
/** The person knows that trips are still on the device. */
export function onTold() {
  write(TOLD, '1')
  set({ ...state, told: true })
}
export const onShutRead = () => set({ ...state, shut: undefined })

let turn = 0
export async function reread() {
  const { n } = state, mine = ++turn
  const late = () => {
    follow()
    return n !== state.n || mine !== turn
  }
  try {
    const book = await account.loadBook()
    if (late()) return
    take(book)
    for (const { id } of book.groups) if (!leaving.has(id)) own.delete(id) // still or again in it: should it go later, somebody else has done it
    for (const [id, onDone] of [...unsure]) {
      unsure.delete(id)
      if (own.has(id)) onDone()
    }
  } catch (e) {
    if (late()) return
    for (const id of unsure.keys()) own.delete(id) // by the next look somebody else may have done it
    unsure.clear()
    const why = wordOf(e), denied = why === 'denied', trouble = denied || why === 'signed-out' || why === 'uninvited' ? why : 'offline' // uninvited: App.tsx signs them out
    if (denied) forget(BOOK)
    set({ ...state, trouble, book: denied ? undefined : state.book })
  }
}

/** Never answers once another person, or nobody, is signed in. */
export async function ask<T, R>(job: (code: typeof account) => Promise<T>, what: keyof typeof account.REFUSALS, done: (result: T) => R): Promise<R | string> {
  const { n } = state
  const late = () => {
    follow()
    return n !== state.n
  }
  try {
    const result = await job(account)
    return late() ? never : done(result)
  } catch (e) {
    if (late()) return never
    const why = wordOf(e), refusals: Partial<Record<Failure, string>> = account.REFUSALS[what]
    if (why === 'uninvited') { // the invitation itself says so
      void signOut(refusals.uninvited)
      return never
    }
    if (why === 'signed-out') set({ ...state, trouble: why })
    if (why === 'denied') forget(BOOK) // it may hold what this person may not see any more
    if (why === 'earlier' || why === 'changed' || why === 'half' || why === 'gone' || why === 'denied') await reread()
    if (late()) return never
    if (why === 'denied' && state.trouble) set({ ...state, book: undefined })
    return refusals[why === 'unfit' ? 'denied' : why] ?? refusals.offline ?? NO_ANSWER
  }
}

/** Whether the screen is still open when an answer comes: only then it may lead on. */
export function useHere() {
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => { here.current = false }
  }, [])
  return here
}

function saved(trip: AccountTrip, change: (trips: AccountTrip[]) => AccountTrip[]): Saved {
  const { n } = state
  return {
    trip, trips: change(state.book?.trips ?? []),
    apply() {
      if (n !== state.n || !state.book) return
      take({ ...state.book, trips: change(state.book.trips) })
      void reread()
    },
  }
}
export const add = (trip: Parameters<typeof account.saveNew>[0], onUsed: () => void) => ask(code => code.saveNew(trip).catch(e => {
  if (e === 'earlier') onUsed()
  throw e
}), 'save', row => saved(row, trips => [...trips.filter(t => t.id !== row.id), row]))
export const edit = (trip: Parameters<typeof account.saveEdit>[0], seen: AccountTrip) => ask(code => code.saveEdit(trip, seen), 'save', row => saved(row, trips => trips.map(t => (t.id === row.id ? row : t))))
export async function removeTrip(seen: AccountTrip) {
  pause(seen.id)
  const answer = await ask(() => photos.removeTrip(seen, idsIn(seen.id)), 'remove', () => saved(seen, trips => trips.filter(t => t.id !== seen.id)))
  if (typeof answer === 'string') void load(seen.id) // some may be gone, or new
  else drop(seen.id)
  return answer
}

/** For a backup file. */
export const contentsOf = (book: Book) => ({ trips: forDevice(book.trips, book.groups), unreadable: book.unreadable })
/** Unreadable rows of a group, as ids. */
export const unreadableIn = (book: Book, group: string): string[] => book.unreadable.map(r => JSON.parse(r) as { id: string; group_id: string }).filter(r => r.group_id === group).map(r => r.id)
/** Leaves or deletes a group. onDone comes a little later when only the answer was lost. In words: why it is not known to be done. */
export async function quit(id: string, job: Parameters<typeof ask<void, null>>[0], onDone: () => void): Promise<string | null> {
  const { n } = state
  own.add(id)
  leaving.add(id)
  const why = await ask(job, 'group', () => null)
  leaving.delete(id)
  if (why) {
    unsure.set(id, () => n === state.n && onDone())
    void reread()
  } else onDone()
  return why
}
/** Left or deleted: out of the page and its storage at once, whether the next reading succeeds or not. */
export function dropGroup(id: string) {
  const { book } = state
  own.add(id)
  if (book) take({ ...book, groups: book.groups.filter(g => g.id !== id), trips: book.trips.filter(t => t.group !== id), unreadable: book.unreadable.filter(r => JSON.parse(r).group_id !== id) })
  void reread()
}

/** Of the browser tab. */
export const titleOf = (path: string, groups: Group[]) =>
  path === movePath ? 'ย้ายทริปขึ้นบัญชี' : path === accountPath ? 'บัญชี' : path === '/g/new' ? 'สร้างกลุ่ม' : groups.find(g => path === `/g/${g.id}`)?.name ?? 'กลุ่ม'
