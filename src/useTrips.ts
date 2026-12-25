import { useMemo, useState, useSyncExternalStore } from 'react'
import { digest, importTrips, lastDownloaded, noteDownload, readAll } from './data/backup.ts'
import type { AccountTrip, Book, Failure, Me } from './data/account.ts'
import type { Draft } from './data/draft.ts'
import type { Group } from './data/groups.ts'
import { SAMPLE } from './data/sample.ts'
import { addCopies, addTrip, isTrip, loadTrips, MOVED_KEY, removeTrip, type Trip, updateTrip } from './data/trips.ts'
import { accountPath, go } from './nav.ts'
import type { BackupProps } from './screens/Backup.tsx'

// Where the trips are kept: on this device, or in the account of the person who signed in. The screens see one shape for both.

export type Saved = { trip: Trip; trips: Trip[]; apply: () => void } // trips: all of them after the change; apply: from now on they show
type Answer = Saved | string // why nothing came of it
/** seen: the trip as it was when its form opened. picked: the province looked at in the step that changes it. left: its form was left without saving, and opened again. */
export type Editing = { seen: Trip; draft: Draft; picked?: string; left?: boolean }
/**
 * A new trip that may have been stored although nobody said so. path: of its form.
 * Its id goes with every save from the form, whatever is typed or chosen by then, until the server has shown that a trip is stored under it.
 * Only the server can tell, and it never puts one trip in the place of another: see saveNew.
 * used: it has. The next save takes a new id, and as long as the form holds what was typed then, it says that this one is stored.
 */
export type Sent = { id: string; path: string; used?: boolean }
export type Trips = {
  source: 'device' | 'account' | 'demo'
  trips: (Trip & Partial<AccountTrip>)[]
  groups: Group[]
  me?: Me
  waiting?: string // why trips and groups are not known yet
  notice?: string
  forgets: boolean // trips that Safari may delete are in no backup file
  add: (trip: Trip, onUsed: () => void) => Answer | Promise<Answer> // onUsed: another trip is stored under this id
  edit: (trip: Trip, seen: Trip) => Answer | Promise<Answer>
  remove: (seen: Trip) => Answer | Promise<Answer>
  refresh: () => Trips['trips'] // the trips as they are now
  backup: BackupProps
  moved?: number // trips of this device that are in an account
  // of an account only
  trouble?: Failure // the last reading failed: what shows may be old
  arriving?: boolean // Google has sent the browser back, and who came is not known yet
  problem?: string // why nobody was signed in
  typed?: Typed
  unreadable?: number
  code?: Code // once it is loaded; it has the screens too
  onDevice?: { trips: Trip[]; refresh: () => Trip[] } // what is still kept there
  told?: boolean // and the person knows
}
/** Goes on at once where there is nothing to wait for. */
export const then = <A, B>(answer: A | Promise<A>, next: (answer: A) => B): B | Promise<B> => (answer instanceof Promise ? answer.then(next) : next(answer))

const DEMO = new URLSearchParams(location.search).has('demo')
// Safari deletes what a page stored after 7 days of use without a tap on that page, but not of an app on the home screen: webkit.org/tracking-prevention
const FORGETS = /^((?!chrom|crios|fxios|edgios|android).)*safari/i.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches

/** Even reading the property throws where storage is blocked. */
function inStorage<T>(job: (s: Storage) => T, blocked: T): T {
  try {
    return job(window.localStorage)
  } catch {
    return blocked
  }
}

// ---------- on this device
/** Asks the browser not to clear the trips when it needs room. Whatever it answers, they are saved. */
const askToKeep = () => void navigator.storage?.persist?.().catch(() => {}) // no storage over plain http

function load(): ReturnType<typeof loadTrips> {
  if (DEMO) return { trips: SAMPLE, damaged: false }
  return inStorage(loadTrips, { trips: [], damaged: false, blocked: true })
}

const FAILURES = {
  full: 'บันทึกไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'บันทึกไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
  changed: 'บันทึกไม่ได้ ทริปนี้ถูกแก้ไขจากแท็บอื่นแล้ว คัดลอกสิ่งที่พิมพ์ไว้ แล้วย้อนกลับไปแก้ไขจากฉบับล่าสุด',
  gone: 'บันทึกไม่ได้ ทริปนี้ถูกลบจากแท็บอื่นแล้ว สิ่งที่พิมพ์ไว้ยังอยู่ในหน้านี้',
}
const NOT_DELETED = {
  full: 'ลบไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'ลบไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
  changed: 'ยังไม่ได้ลบ ทริปนี้ถูกแก้ไขจากแท็บอื่นแล้ว ดูฉบับล่าสุดก่อน',
}
const REFUSALS = {
  broken: 'อ่านไฟล์นี้ไม่ได้ ไฟล์อาจเสียหาย',
  foreign: 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของ Trip Tracker',
  newer: 'ไฟล์นี้มาจาก Trip Tracker รุ่นใหม่กว่า โหลดหน้านี้ใหม่แล้วลองอีกครั้ง',
  full: 'นำเข้าไม่ได้ พื้นที่ในเครื่องเต็ม',
  unreadable: 'นำเข้าไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้',
}

function useDevice(groups: Group[]): Trips {
  const [{ trips, damaged, blocked }, setStored] = useState(load)
  const [downloaded, setDownloaded] = useState(() => (DEMO ? undefined : inStorage(s => lastDownloaded(s, trips), undefined)))
  const backedUp = useMemo(() => digest(trips) === downloaded, [trips, downloaded])
  // one at a time: the demo reads no storage, and a blocked one holds nothing that could be damaged
  const notice = DEMO ? 'นี่คือทริปตัวอย่าง ทริปที่เพิ่มจะไม่ถูกเก็บไว้'
    : blocked ? 'เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้ ทริปที่เพิ่มจะบันทึกไม่ได้'
      : damaged ? 'อ่านทริปบางรายการไม่ได้ ข้อมูลเดิมยังเก็บไว้ในเครื่องนี้' : undefined
  const [moved] = useState(() => inStorage<number>(s => JSON.parse(s.getItem(MOVED_KEY) ?? '[]').length, 0))
  const take = (next: ReturnType<typeof loadTrips>) => setStored({ trips: next.trips, damaged: damaged || next.damaged })
  /** Takes over what other tabs have stored since. */
  function refresh(): Trip[] {
    const now = DEMO ? undefined : load()
    if (!now || now.blocked) return trips
    take(now)
    return now.trips
  }
  return {
    source: DEMO ? 'demo' : 'device', trips, groups, notice, refresh, moved,
    forgets: FORGETS && !notice && trips.length > 0 && !backedUp,
    add(trip) {
      const next = DEMO ? { trips: [...trips, trip], damaged: false } : inStorage(s => addTrip(s, trip), 'unreadable')
      if (typeof next === 'string') return FAILURES[next]
      if (!DEMO) askToKeep()
      return { trip, trips: next.trips, apply: () => take(next) }
    },
    edit(trip, seen) {
      const next = DEMO ? { trips: trips.map(t => (t.id === seen.id ? trip : t)), damaged: false } : inStorage(s => updateTrip(s, trip, seen), 'unreadable')
      return typeof next === 'string' ? FAILURES[next] : { trip, trips: next.trips, apply: () => take(next) }
    },
    remove(seen) {
      const next = DEMO ? { trips: trips.filter(t => t.id !== seen.id), damaged: false } : inStorage(s => removeTrip(s, seen), 'unreadable')
      return typeof next === 'string' ? NOT_DELETED[next] : { trip: seen, trips: next.trips, apply: () => take(next) }
    },
    backup: {
      demo: DEMO,
      read: () => (DEMO ? { trips, unreadable: [] } : inStorage(readAll, null)),
      onSaved(saved) {
        if (DEMO) return
        inStorage(s => noteDownload(s, saved), undefined)
        setDownloaded(digest(saved))
        refresh() // the file may hold trips added in another tab
      },
      onImport(text) {
        const next = inStorage(s => importTrips(s, text), 'unreadable')
        if (typeof next === 'string') return REFUSALS[next]
        take(next)
        if (next.added) askToKeep()
        return next
      },
      onAddCopies(copies) {
        const next = inStorage(s => addCopies(s, copies), 'unreadable')
        if (typeof next === 'string') return REFUSALS[next]
        take(next)
        return null
      },
    },
  }
}

// ---------- in the account
export const PROJECT = !DEMO && !!import.meta.env.VITE_SUPABASE_URL && !!import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const NO_ANSWER = 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'
const REFUSED = 'เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง'
const WAITING: Partial<Record<Failure, string>> = {
  offline: 'โหลดทริปในบัญชีไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่',
  'signed-out': 'ต้องเข้าสู่ระบบอีกครั้งเพื่อดูทริปในบัญชี',
}

/** What was not saved before the way to Google. owner: the account it is of. */
export type Typed = { owner?: string; draft: Draft; edits: Editing[]; sent?: Sent }
type State = Pick<Trips, 'arriving' | 'trouble' | 'problem' | 'told' | 'typed'> & {
  n: number // goes up whenever another person, or nobody, is signed in: what was asked before is then dropped
  id?: string // of the person signed in
  book?: Book
}

// USER says who is signed in, for all tabs. SESSION belongs to supabase-js, which adds keys that begin with it while a sign-in is under way.
const USER = 'account.user', BOOK = 'account.book', TOLD = 'account.told', SESSION = 'account.session', TYPED = 'account.typed'
const read = (key: string) => inStorage(s => s.getItem(key), null)
const forget = (...keys: string[]) => inStorage(s => keys.forEach(k => s.removeItem(k)), undefined)
const underWay = () => inStorage(s => Object.keys(s).filter(k => k.startsWith(`${SESSION}-`)), [])
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    forget(key) // no room: an old copy would be worse than none
  }
}

function lastCopy(id: string): Book | undefined {
  try {
    const book = JSON.parse(read(BOOK)!) as Book
    if (book.me.id === id && Array.isArray(book.unreadable) && book.trips.every(t => isTrip({ ...t, group: 'solo' }) && book.groups.some(g => g.id === t.group))) return book
  } catch {
    // none, or written by another version
  }
}
/** Out of the storage at once. Where there is one, it was this tab that had left for Google, and what that way has stored is of no more use either. */
function takeTyped() {
  try {
    const text = sessionStorage.getItem(TYPED)
    sessionStorage.removeItem(TYPED)
    if (text) forget(...underWay())
    return text
  } catch {
    return null // storage is blocked
  }
}
/** What was typed on the device goes along into the account, without its group. */
function typedBy(id?: string): Typed | undefined {
  try {
    const text = takeTyped()
    const typed = text ? JSON.parse(text) as Typed : undefined
    if (typed?.owner === id) return typed
    if (typed && !typed.owner) return { draft: { ...typed.draft, group: undefined }, edits: [] }
  } catch {
    // written by another version
  }
}
const entered = (n: number, id: string | null): State =>
  id ? { n, id, book: lastCopy(id), told: !!read(TOLD), typed: typedBy(id) } : { n, typed: typedBy() }

let state: State = { n: 0 }
const listeners = new Set<() => void>()
function set(next: State) {
  state = next
  listeners.forEach(l => l())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** A lost connection may leave a request open for minutes. */
const soon = <T>(job: Promise<T>, ms = 15_000) => Promise.race([job, new Promise<never>((_, refuse) => setTimeout(() => refuse('offline'), ms))])

type Code = typeof import('./account.ts')
let account: Promise<Code> | undefined, loaded: Code | undefined
const loadCode = () => account ??= soon(import('./account.ts')).then(code => {
  loaded = code
  set({ ...state })
  code.actAs(state.id ?? '')
  code.onSignedOut(() => {
    follow()
    if (state.id) set({ ...state, trouble: 'signed-out' })
  })
  return code
}).catch(e => {
  account = undefined
  throw e
})

function enter(id: string | null, problem?: string) {
  set({ ...entered(state.n + 1, id), problem })
  void account?.then(code => code.actAs(id ?? ''), () => {})
  if (id) void reload()
}
/** Other tabs sign in and out too. */
function follow() {
  const id = read(USER)
  if (!state.arriving && id !== (state.id ?? null)) enter(id)
}

const wordOf = (e: unknown) => (typeof e === 'string' ? e : 'offline') as Failure // an Error: the code could not be loaded

/** The same content stays the same object, so that nothing is drawn anew. */
const kept = <T>(old: T | undefined, now: T): T => (JSON.stringify(old) === JSON.stringify(now) ? old! : now)
function take(book: Book) {
  const next = { ...book, groups: kept(state.book?.groups, book.groups), trips: kept(state.book?.trips, book.trips) }
  write(BOOK, JSON.stringify(next))
  set({ ...state, book: next, trouble: undefined })
}

let turn = 0
async function reload() {
  const { n } = state, mine = ++turn
  const late = () => {
    follow()
    return n !== state.n || mine !== turn
  }
  try {
    const code = await loadCode()
    if (late()) return
    const book = await code.loadBook()
    if (!late()) take(book)
  } catch (e) {
    if (late()) return
    const trouble = wordOf(e), denied = trouble === 'denied'
    if (denied) forget(BOOK)
    set({ ...state, trouble, book: denied ? undefined : state.book })
  }
}
export function retry() {
  set({ ...state, trouble: undefined }) // it shows that something is going on
  void reload()
}
/** The page has come back to the front. */
function onFront() {
  if (document.visibilityState !== 'visible') return
  follow()
  if (state.id) void reload()
}

const never = new Promise<never>(() => {})
/** Never answers once another person, or nobody, is signed in. */
export async function ask<T, R>(job: (code: Code) => Promise<T>, what: keyof Code['REFUSALS'], done: (result: T) => R): Promise<R | string> {
  const { n } = state
  const late = () => {
    follow()
    return n !== state.n
  }
  let refusals: Partial<Record<Failure, string>> = {} // without the code nothing was sent
  try {
    const code = await loadCode()
    if (late()) return never
    refusals = code.REFUSALS[what]
    const result = await job(code)
    return late() ? never : done(result)
  } catch (e) {
    if (late()) return never
    const why = wordOf(e)
    if (why === 'signed-out') set({ ...state, trouble: why })
    if (why === 'denied') forget(BOOK) // it may hold what this person may not see any more
    if (why === 'earlier' || why === 'changed' || why === 'gone' || why === 'denied') await reload()
    if (late()) return never
    if (why === 'denied' && state.trouble) set({ ...state, book: undefined })
    return refusals[why] ?? NO_ANSWER
  }
}
function saved(trip: Trip, change: (trips: AccountTrip[]) => AccountTrip[]): Saved {
  const { n } = state
  return {
    trip, trips: change(state.book?.trips ?? []),
    apply() {
      if (n !== state.n || !state.book) return
      take({ ...state.book, trips: change(state.book.trips) })
      void reload()
    },
  }
}

export function onTold() {
  write(TOLD, '1')
  set({ ...state, told: true })
}
let tries = 0
/** Leaves for Google. In words: why not. */
export async function signIn(returnTo: string, typed: Omit<Typed, 'owner'>): Promise<string | null> {
  const mine = ++tries
  try {
    const code = await loadCode()
    if (mine !== tries) return null
    try {
      sessionStorage.setItem(TYPED, JSON.stringify({ ...typed, owner: state.id }))
    } catch {
      // no room, or blocked: what was typed is lost
    }
    await code.signIn(returnTo)
    return null
  } catch {
    takeTyped()
    return NO_ANSWER
  }
}
/** The person went on without. */
export function quitSignIn() {
  tries++
  takeTyped()
  if (state.problem) set({ ...state, problem: undefined })
}
export async function signOut() {
  forget(USER, BOOK, TOLD)
  enter(null)
  await soon(loadCode().then(code => code.signOut()), 5000).catch(() => {}) // without a connection the server is not told
  if (!read(USER)) forget(SESSION)
}

async function arrive(...answer: Parameters<Code['arrive']>) {
  const before = read(USER)
  let id = before, problem
  try {
    id = await (await loadCode()).arrive(...answer)
    if (id !== before) forget(BOOK, TOLD)
    write(USER, id)
  } catch (e) {
    const why: string = wordOf(e)
    problem = why === 'offline' ? NO_ANSWER : why === 'denied' ? REFUSED : why
  }
  forget(...underWay())
  enter(id, problem)
  if (problem) go(accountPath)
}
function start() {
  const query = new URLSearchParams(location.search), rest = new URLSearchParams(location.hash.slice(1)) // an error comes in either
  const said = (key: string) => query.get(key) ?? rest.get(key)
  const code = query.get('code'), error = said('error'), answered = (code ?? error) !== null
  if (answered) history.replaceState(history.state, '', location.origin + location.pathname) // origin: a path may begin with two slashes
  const id = read(USER), started = underWay()
  if (!id) forget(SESSION, BOOK, TOLD)
  if (answered && started.length) {
    state = { n: 0, arriving: true }
    void arrive(code, error, said('error_description'))
  } else {
    state = entered(0, id)
    if (answered && !id) { // not the answer to anything that was asked here
      state.problem = REFUSED
      go(accountPath)
    }
    if (id) void reload()
  }
  addEventListener('storage', follow)
  addEventListener('pageshow', e => {
    if (!e.persisted) return
    takeTyped()
    onFront()
  })
  document.addEventListener('visibilitychange', onFront)
}
if (PROJECT) start()

const NONE: never[] = []
/** Changes with the person signed in. */
export const usePerson = () => useSyncExternalStore(subscribe, () => state.n)

/** groups: those of trips kept on the device. */
export function useTrips(groups: Group[]): Trips {
  const device = useDevice(groups), { id, book, ...now } = useSyncExternalStore(subscribe, () => state)
  if (!id && !now.arriving) return { ...device, problem: now.problem, typed: now.typed }
  return {
    ...now, source: 'account', trips: book?.trips ?? NONE, groups: book?.groups ?? NONE, me: book?.me, unreadable: book?.unreadable.length, code: loaded, onDevice: device,
    waiting: book ? undefined : now.trouble ? WAITING[now.trouble] ?? 'โหลดทริปในบัญชีไม่ได้' : 'กำลังโหลดทริปในบัญชี',
    forgets: false,
    refresh: () => state.book?.trips ?? [],
    add: (trip, onUsed) => ask(code => code.saveNew(trip).catch(e => {
      if (e === 'earlier') onUsed()
      throw e
    }), 'save', row => saved(row, trips => [...trips.filter(t => t.id !== row.id), row])),
    edit: (trip, seen) => ask(code => code.saveEdit(trip, seen as AccountTrip), 'save', row => saved(row, trips => trips.map(t => (t.id === row.id ? row : t)))),
    remove: seen => ask(code => code.remove(seen as AccountTrip, seen as AccountTrip), 'remove', () => saved(seen, trips => trips.filter(t => t.id !== seen.id))),
    backup: { demo: false, read: () => book && loaded ? { trips: loaded.forDevice(book.trips, book.groups), unreadable: book.unreadable } : null, onSaved() {} },
  }
}
