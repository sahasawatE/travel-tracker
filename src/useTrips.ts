import { useMemo, useState, useSyncExternalStore } from 'react'
import { digest, importTrips, lastDownloaded, noteDownload, readAll } from './data/backup.ts'
import type { AccountTrip, Book, Failure, Me } from './data/account.ts'
import type { Draft } from './data/draft.ts'
import type { Group } from './data/groups.ts'
import { addCopies, addTrip, isTrip, loadTrips, removeTrip, type Trip, updateTrip } from './data/trips.ts'
import { accountPath, go, invitePath } from './nav.ts'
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
  // of an account only
  trouble?: Failure // the last reading failed: what shows may be old
  arriving?: boolean // Google has sent the browser back, and who came is not known yet
  followed?: boolean // this person signed in in another tab, which also signs them out when they have no account: they may be joining there
  joining?: boolean // a group, by an invitation: it may bring the account
  problem?: string // why nobody was signed in
  typed?: Typed
  join?: Join // pressed by this person before Google asked who they are
  shut?: string[] // names of groups that this person has been taken out of
  book?: Book
  code?: Code // once it is loaded; it has the screens too
  onDevice?: { trips: Trip[]; refresh: () => Trip[]; backup: BackupProps } // what is still kept there
  told?: boolean // and the person knows
}
/** Goes on at once where there is nothing to wait for. */
export const then = <A, B>(answer: A | Promise<A>, next: (answer: A) => B): B | Promise<B> => (answer instanceof Promise ? answer.then(next) : next(answer))

export const DEMO = new URLSearchParams(location.search).has('demo')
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

let sample: Trip[]
/** Only the demo needs them, before it is drawn. */
export const loadSample = () => import('./data/sample.ts').then(({ SAMPLE }) => { sample = SAMPLE })

function load(): ReturnType<typeof loadTrips> {
  if (DEMO) return { trips: sample, damaged: false }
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
  const take = (next: ReturnType<typeof loadTrips>) => setStored({ trips: next.trips, damaged: damaged || next.damaged })
  /** Takes over what other tabs have stored since. */
  function refresh(): Trip[] {
    const now = DEMO ? undefined : load()
    if (!now || now.blocked) return trips
    take(now)
    return now.trips
  }
  return {
    source: DEMO ? 'demo' : 'device', trips, groups, notice, refresh,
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

export const NO_ANSWER = 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'
/** The code could not be loaded. A release takes the old file away, and only a reload finds the new one. */
export const NO_CODE = `${NO_ANSWER} หรือโหลดหน้านี้ใหม่`
export const REFUSED = 'เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง'
const WAITING: Partial<Record<Failure, string>> = {
  offline: 'โหลดทริปในบัญชีไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่',
  'signed-out': 'ต้องเข้าสู่ระบบอีกครั้งเพื่อดูทริปในบัญชี',
}

/** What was not saved before the way to Google. owner: the account it is of. */
export type Typed = { owner?: string; draft: Draft; edits: Editing[]; sent?: Sent; join?: Join; kept?: boolean } // kept: by keepTyped, not on the way to Google
export type Join = { at: number; token: string }
type State = Pick<Trips, 'arriving' | 'followed' | 'joining' | 'trouble' | 'problem' | 'told' | 'typed' | 'join' | 'shut' | 'book'> & {
  n: number // goes up whenever another person, or nobody, is signed in: what was asked before is then dropped
  id?: string // of the person signed in
}

// USER says who is signed in, for all tabs. SESSION belongs to supabase-js, which adds keys that begin with it while a sign-in is under way.
const SESSION = 'account.session', TYPED = 'account.typed'
export const USER = 'account.user', BOOK = 'account.book', TOLD = 'account.told', INVITE = 'account.invite' // INVITE: the token of an invitation, for this tab only
const read = (key: string) => inStorage(s => s.getItem(key), null)
export const forget = (...keys: string[]) => inStorage(s => keys.forEach(k => s.removeItem(k)), undefined)
const underWay = () => inStorage(s => Object.keys(s).filter(k => k.startsWith(`${SESSION}-`)), [])

function lastCopy(id: string): Book | undefined {
  try {
    const book = JSON.parse(read(BOOK)!) as Book
    if (book.me.id === id && Array.isArray(book.unreadable) && book.trips.every(t => isTrip({ ...t, group: 'solo' }) && book.groups.some(g => g.id === t.group))) return book
  } catch {
    // none, or written by another version
  }
}
/** Out of the storage at once. Where there is one, it was this tab that had left for Google, and what that way has stored is of no more use either. */
const takeTyped = () => inStorage(() => {
  const text = sessionStorage.getItem(TYPED)
  sessionStorage.removeItem(TYPED)
  if (text && !(JSON.parse(text) as Typed).kept) forget(...underWay()) // a kept copy says nothing about a sign-in under way, which may be another tab's
  return text
}, null)
function typedBy(id?: string): Typed | undefined {
  try {
    const text = takeTyped()
    const typed = text ? JSON.parse(text) as Typed : undefined
    if (typed && (!typed.owner || typed.owner === id)) return typed // no owner: pressed on an invitation, where nothing is typed
  } catch {
    // written by another version
  }
}
const entered = (n: number, id: string | null): State =>
  id ? { n, id, book: lastCopy(id), told: !!read(TOLD), typed: typedBy(id) } : { n, typed: typedBy() }

export let state: State = { n: 0 }
const listeners = new Set<() => void>()
export function set(next: State) {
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
let account: Promise<Code> | undefined, loaded: Code | undefined, missed = false // missed: the code did not come
const loadCode = () => account ??= soon(import('./account.ts')).then(code => {
  loaded = code
  code.actAs(state.id ?? '')
  set({ ...state })
  return code
}).catch(e => {
  account = undefined
  missed = true
  throw e
})
/** The page is going away. Where the person was told to reload it, what was typed comes back, also after the reload that follows. */
export function keepTyped(typed: Omit<Typed, 'owner'>) {
  if ((missed || state.typed) && !loaded) inStorage(() => sessionStorage.setItem(TYPED, JSON.stringify({ ...typed, owner: state.id, kept: true })), undefined) // no room, or blocked: it is lost
}

function enter(id: string | null, problem?: string, same?: boolean) {
  const next = entered(state.n + 1, id)
  loaded?.actAs(id ?? '') // first: a screen may ask as soon as it shows
  set({ ...next, problem, trouble: problem && !loaded ? 'offline' : undefined, join: same ? next.typed?.join : undefined })
  if (id) void reload()
}
/** Other tabs sign in and out too. */
export function follow() {
  const id = read(USER)
  if (state.arriving || id === (state.id ?? null)) return
  enter(id)
  state.followed = true
}

const late = (n: number) => {
  follow()
  return n !== state.n
}
/** Reads the account again. Signed out it only loads the code, for an invitation. */
export async function reload() {
  const { n } = state
  try {
    const code = await loadCode()
    if (!late(n) && state.id) await code.reread()
  } catch {
    if (!late(n)) set({ ...state, trouble: 'offline' })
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

export const never = new Promise<never>(() => {})
/** Never answers once another person, or nobody, is signed in. */
function withCode<R>(job: (code: Code) => Promise<R>): Promise<R | string> {
  const { n } = state
  return loadCode().then(code => (late(n) ? never : job(code)), () => (late(n) ? never : NO_CODE))
}

let tries = 0
/** Leaves for Google. In words: why not. */
export async function signIn(returnTo: string, typed: Omit<Typed, 'owner'>): Promise<string | null> {
  const mine = ++tries
  try {
    const code = await loadCode()
    if (mine !== tries) return null
    inStorage(() => sessionStorage.setItem(TYPED, JSON.stringify({ ...typed, owner: state.id })), undefined) // no room, or blocked: what was typed is lost
    await code.signIn(returnTo)
    return null
  } catch {
    takeTyped()
    return loaded ? NO_ANSWER : NO_CODE
  }
}
/** The person went on without. */
export function quitSignIn() {
  tries++
  takeTyped()
  if (state.problem) set({ ...state, problem: undefined })
}
/** problem: why this person cannot stay. The invitation does: another person may take it. */
export async function signOut(problem?: string) {
  forget(USER, BOOK, TOLD)
  if (!problem) inStorage(() => sessionStorage.removeItem(INVITE), undefined)
  enter(null, problem)
  await soon(loadCode().then(code => code.signOut()), 5000).catch(() => {}) // without a connection the server is not told
  if (!read(USER)) forget(SESSION)
}

/** Where a problem is told. An invitation tells it itself. */
const toSignIn = () => location.pathname === invitePath || go(accountPath)
/** What came of a sign-in. same: nobody else has been signed in here since this tab left for Google. */
export function arrived(id: string | null, problem?: string, same?: boolean) {
  forget(...underWay())
  enter(id, problem, same)
  if (problem) toSignIn()
}
/** Out of the address at once: whoever has the token can join. */
const takeInvite = () => location.pathname === invitePath && inStorage(() => {
  const token = location.hash.slice(1)
  if (token) sessionStorage.setItem(INVITE, token)
  history.replaceState(history.state, '', invitePath)
  return token
}, '') // storage is blocked: only the address can hold it
function start() {
  const query = new URLSearchParams(location.search), rest = new URLSearchParams(location.hash.slice(1)) // an error comes in either
  const said = (key: string) => query.get(key) ?? rest.get(key)
  const code = query.get('code'), error = said('error'), answered = (code ?? error) !== null
  if (answered) history.replaceState(history.state, '', location.origin + location.pathname) // origin: a path may begin with two slashes
  const id = read(USER), started = underWay()
  if (!id) forget(SESSION, BOOK, TOLD)
  if (answered && started.length) {
    state = { n: 0, arriving: true }
    void loadCode().then(account => account.arriveAs(id, code, error, said('error_description')), () => arrived(id, NO_CODE))
  } else {
    state = entered(0, id)
    if (answered && !id) { // not the answer to anything that was asked here
      state.problem = REFUSED
      toSignIn()
    }
    if (id || location.pathname === invitePath) void reload()
  }
  takeInvite()
  addEventListener('hashchange', () => takeInvite() && location.reload()) // another link in the same tab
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
  const device = useDevice(groups), { id, ...now } = useSyncExternalStore(subscribe, () => state)
  const { book } = now
  if (!id && !now.arriving) return { ...now, ...device, code: loaded }
  return {
    ...now, source: 'account', trips: book?.trips ?? NONE, groups: book?.groups ?? NONE, me: book?.me, code: loaded, onDevice: device,
    waiting: book ? undefined : now.trouble ? (loaded ? WAITING[now.trouble] ?? 'โหลดทริปในบัญชีไม่ได้' : NO_CODE) : 'กำลังโหลดทริปในบัญชี',
    forgets: false,
    refresh: () => state.book?.trips ?? [],
    add: (trip, onUsed) => withCode(code => code.add(trip, onUsed)),
    edit: (trip, seen) => withCode(code => code.edit(trip, seen as AccountTrip)),
    remove: seen => withCode(code => code.removeTrip(seen as AccountTrip)),
    backup: { demo: false, read: () => book && loaded ? loaded.contentsOf(book) : null, onSaved() {} },
  }
}
