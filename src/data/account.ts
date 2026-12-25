import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { COLORS } from '../map/render.ts'
import type { Database } from './database.types.ts'
import type { Group } from './groups.ts'
import { BAD_ID, unfit } from './move.ts'
import { isTrip, type Trip } from './trips.ts'

// Everything that talks to Supabase. Loaded only once somebody signs in, see useTrips.ts.

export type Me = { id: string; name: string }
export type AccountTrip = Trip & { createdBy: string | null; updatedAt: string; sourceId: string } // sourceId: the id the device gave it before it was saved
export type Book = { me: Me; groups: Group[]; trips: AccountTrip[]; unreadable: string[] } // unreadable: rows this version cannot show, as they came
/** Why nothing came of it. offline: no answer, so a write may have arrived all the same. earlier: a trip is stored under this id, and this is another. */
export type Failure = 'offline' | 'earlier' | 'changed' | 'gone' | 'denied' | 'signed-out' | 'full'

const LATER = 'ถ้าเน็ตหลุดไปนาน อาจต้องรอถึงหนึ่งนาที' // auth-js renews no session for a minute after its tries have failed
/** What the person reads. Here, because nobody who is not signed in needs it. */
export const REFUSALS = {
  save: {
    offline: `ยังไม่รู้ว่าบันทึกแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ทริปจะไม่ซ้ำ ${LATER}`,
    earlier: 'ยังไม่ได้บันทึกทริปนี้ ทริปก่อนหน้าบันทึกไว้แล้ว กดอีกครั้งถ้าเป็นคนละทริป ถ้าเป็นทริปเดิม เปิดทริปนั้นแล้วแก้ไข',
    changed: 'บันทึกไม่ได้ ทริปนี้ถูกแก้ไขจากที่อื่นแล้ว คัดลอกสิ่งที่พิมพ์ไว้ แล้วย้อนกลับไปแก้ไขจากฉบับล่าสุด',
    gone: 'บันทึกไม่ได้ ทริปนี้ถูกลบแล้ว หรือคุณไม่ได้อยู่ในกลุ่มของทริปแล้ว สิ่งที่พิมพ์ไว้ยังอยู่ในหน้านี้',
    denied: 'บันทึกไม่ได้ บัญชีนี้ไม่มีสิทธิ์บันทึกในกลุ่มหรือทริปนี้ หรือข้อมูลยาวเกินไป สิ่งที่พิมพ์ไว้ยังอยู่ในหน้านี้',
    'signed-out': 'ยังไม่ได้บันทึก ต้องเข้าสู่ระบบอีกครั้งก่อน สิ่งที่พิมพ์ไว้จะยังอยู่',
    full: 'บันทึกไม่ได้ กลุ่มนี้มีครบ 1,000 ทริปแล้ว เลือกกลุ่มอื่น',
  },
  remove: {
    offline: `ยังไม่รู้ว่าลบแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วลองลบอีกครั้ง ${LATER}`,
    changed: 'ยังไม่ได้ลบ ทริปนี้ถูกแก้ไขจากที่อื่นแล้ว ดูฉบับล่าสุดก่อน',
    denied: 'ลบไม่ได้ บัญชีนี้ไม่มีสิทธิ์ลบทริปนี้แล้ว',
    'signed-out': 'ยังไม่ได้ลบ ต้องเข้าสู่ระบบอีกครั้งก่อน',
  },
  rename: {
    offline: `เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ${LATER}`,
    denied: 'ใช้ชื่อนี้ไม่ได้ ลองชื่ออื่น',
    'signed-out': 'ยังไม่ได้เปลี่ยนชื่อ ต้องเข้าสู่ระบบอีกครั้งก่อน',
  },
  look: {}, // every reason reads as no connection, and trying again is all there is to do
  move: {
    offline: `ยังย้ายไม่ครบ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ทริปจะไม่ซ้ำ และทริปในเครื่องยังอยู่ครบ ${LATER}`,
    denied: 'ย้ายไม่ได้ บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้ ทริปในเครื่องยังอยู่ครบ',
    'signed-out': 'ยังย้ายไม่ครบ ต้องเข้าสู่ระบบอีกครั้งก่อน ทริปในเครื่องยังอยู่ครบ',
    full: 'สร้างกลุ่มใหม่ไม่ได้ คุณมีครบ 10 กลุ่มแล้ว เลือกกลุ่มที่มีอยู่ ทริปในเครื่องยังอยู่ครบ',
  },
} satisfies Record<string, Partial<Record<Failure, string>>>

const LIMIT = 15_000, PAGE = 1000 // PAGE: the server gives no more rows at once
const AUTH_LIMIT = 8000 // well below LIMIT: all wait for the one renewal under way, so a second press must meet a fresh try

/** auth-js ends the session when its renewal is answered with 540 (a paused project) or 429, but not after a 503. */
const patient: typeof fetch = async (input, init) => {
  if (!String(input).includes('/auth/v1/')) return fetch(input, init)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), AUTH_LIMIT) // never cleared: the body may hang too
  const answer = await fetch(input, { ...init, signal: stop.signal })
  return answer.status === 540 || answer.status === 429 ? new Response(null, { status: 503 }) : answer
}
const client = createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'account.session', flowType: 'pkce', detectSessionInUrl: false },
  db: { retry: false },
  global: { fetch: patient },
})

/** The person the page shows. Another tab may have signed in someone else, whose session is then not used for what is written here. */
let who = '', ensured = '' // ensured: the person whose account is known to be complete
export function actAs(id: string) {
  who = id
  sent.clear()
}
export const onSignedOut = (listener: () => void) => void client.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT') listener()
})

// ---------- asking
type Row = Omit<Database['public']['Tables']['trips']['Row'], 'created_at'>
type Answer<T> = { data: T | null; error: { code: string } | null; status: number }
type Ask = <T>(request: () => { abortSignal: (signal: AbortSignal) => PromiseLike<Answer<T>> }) => Promise<T>
const WORDS: unknown[] = ['offline', 'earlier', 'changed', 'gone', 'denied', 'signed-out', 'full'] satisfies Failure[]

/** Does job in 15 seconds or not at all, all of it as one person, and fails in one of the words. */
async function within<T>(job: (ask: Ask, me: string) => Promise<T>): Promise<T> {
  const stop = new AbortController(), me = who
  let timer
  try {
    return await Promise.race([job(request => send(request, me, stop.signal), me), new Promise<never>((_, refuse) => {
      timer = setTimeout(() => {
        refuse('offline')
        stop.abort()
      }, LIMIT)
    })])
  } catch (e) {
    throw WORDS.includes(e) ? e : 'offline'
  } finally {
    clearTimeout(timer)
  }
}
/** Without this a request would go out for whoever is signed in by now, or for nobody. */
async function checkSession(me: string) {
  const { data: { session }, error } = await client.auth.getSession()
  if (isAuthRetryableFetchError(error)) throw 'offline'
  if (session?.user.id !== me) throw 'signed-out'
}
async function send<T>(request: () => { abortSignal: (signal: AbortSignal) => PromiseLike<Answer<T>> }, me: string, signal: AbortSignal): Promise<T> {
  await checkSession(me)
  let answer = await request().abortSignal(signal)
  if (answer.status === 401) { // the clock of the device may be wrong about how long the session lasts
    if (isAuthRetryableFetchError((await client.auth.refreshSession()).error)) throw 'offline'
    await checkSession(me)
    answer = await request().abortSignal(signal)
  }
  const { data, error, status } = answer
  if (!error) {
    await checkSession(me) // the answer may be that of someone who has signed in meanwhile
    return data as T
  }
  if (status === 401) throw 'signed-out'
  if (error.code === 'group_full' || error.code === 'too_many_groups') throw 'full'
  throw !status || status >= 500 || status === 408 || status === 429 ? 'offline' : 'denied' // a paused project answers 540
}

// ---------- reading
const COLUMNS = 'id, source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note, updated_at'

function fromRow(r: Row): AccountTrip | null {
  const trip = { id: r.id, title: r.title, tileId: r.tile_id, group: 'solo', start: r.start_on, end: r.end_on, people: r.people, stops: r.stops, note: r.note }
  return isTrip(trip) ? { ...trip, group: r.group_id, createdBy: r.created_by, updatedAt: r.updated_at, sourceId: r.source_id } : null // isTrip knows only the groups of a device
}

async function loadGroups() {
  const rows = await within(ask => ask(() => client.from('groups').select('id, name, color, private, owner').order('created_at').order('id')))
  return rows.map(g => ({ ...g, color: (g.color in COLORS ? g.color : 'friends') as Group['color'] }))
}
/** By id, so that a trip added or deleted meanwhile moves no other over the edge of a page. */
async function loadRows() {
  const all: (Row & { created_at: string })[] = []
  for (let last = '00000000-0000-0000-0000-000000000000'; ;) {
    const rows = await within(ask => ask(() => client.from('trips').select(`${COLUMNS}, created_at`).gt('id', last).order('id').limit(PAGE)))
    all.push(...rows)
    if (rows.length < PAGE) break
    last = rows.at(-1)!.id
  }
  return all.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)) // as a device stores them: the last added is last
}

export async function loadBook(): Promise<Book> {
  if (ensured !== who) ensured = await within(async (ask, me) => {
    await ask(() => client.rpc('ensure_account'))
    return me
  })
  const [[me], first, rows] = await Promise.all([
    within((ask, me) => ask(() => client.from('profiles').select('id, name').eq('id', me))),
    loadGroups(),
    loadRows(),
  ])
  if (!me) throw 'denied'
  // the groups were read beside the trips: a trip of an unknown one means that this person has just joined or left it
  const groups = rows.some(r => !first.some(g => g.id === r.group_id)) ? await loadGroups() : first
  const known = new Set(groups.map(g => g.id)), trips: AccountTrip[] = [], unreadable: string[] = []
  for (const { created_at: _, ...row } of rows) {
    if (!known.has(row.group_id)) continue
    const trip = fromRow(row)
    if (trip) trips.push(trip)
    else unreadable.push(JSON.stringify(row))
  }
  return { me, groups, trips, unreadable }
}

// ---------- writing
const toRow = (t: Trip) => ({ group_id: t.group, title: t.title, tile_id: t.tileId, start_on: t.start, end_on: t.end, people: t.people, stops: t.stops, note: t.note })
type Content = ReturnType<typeof toRow>
const contentOf = ({ group_id, title, tile_id, start_on, end_on, people, stops, note }: Content) => JSON.stringify([group_id, title, tile_id, start_on, end_on, people, stops, note])

/** What was sent as an edit and not answered yet. Found on the server, it is our own and may be written over. */
const sent = new Map<string, Set<string>>()
const note = (id: string, content: Content) => sent.set(id, new Set(sent.get(id)).add(contentOf(content)))

const change = (id: string, updatedAt: string, content: Content, ask: Ask) =>
  ask(() => client.from('trips').update(content).eq('id', id).eq('updated_at', updatedAt).select(COLUMNS))

/** An earlier try has arrived although its answer was lost. */
async function goOn(id: string, there: Row, content: Content, ask: Ask): Promise<Row> {
  if (contentOf(there) === contentOf(content)) return there
  const [row] = sent.get(id)?.has(contentOf(there)) ? await change(there.id, there.updated_at, content, ask) : []
  if (!row) throw 'changed'
  return row
}
function done(id: string, row: Row): AccountTrip {
  sent.delete(id)
  return fromRow(row)!
}

/** Writes over nothing: no row when one is there under this id already. */
const insert = (trip: Trip, me: string, ask: Ask) =>
  ask(() => client.from('trips').upsert({ created_by: me, source_id: trip.id, ...toRow(trip) }, { onConflict: 'created_by,source_id', ignoreDuplicates: true }).select(COLUMNS))

/** Safe to repeat with the same id: the same content stays one trip, and another never takes its place. */
export const saveNew = (trip: Trip): Promise<AccountTrip> => within(async (ask, me) => {
  const content = toRow(trip), [row] = await insert(trip, me, ask)
  if (row) return fromRow(row)!
  const [there] = await ask(() => client.from('trips').select(COLUMNS).match({ created_by: me, source_id: trip.id })) // none: it is in a group this person has left since
  if (!there || contentOf(there) !== contentOf(content)) throw 'earlier'
  return fromRow(there)!
})

const find = (id: string, ask: Ask) => ask(() => client.from('trips').select(COLUMNS).eq('id', id))

/** seen: the trip as its form took it. Written only while the stored one is still that one. */
export const saveEdit = (trip: Trip, seen: AccountTrip): Promise<AccountTrip> => within(async ask => {
  const { id } = seen, content = toRow(trip)
  note(id, content)
  const [row] = await change(id, seen.updatedAt, content, ask)
  if (row) return done(id, row)
  const [there] = await find(id, ask)
  if (!there) throw 'gone'
  if (there.updated_at === seen.updatedAt) throw 'denied'
  return done(id, await goOn(id, there, content, ask))
})

export const remove = (trip: AccountTrip, seen: AccountTrip): Promise<void> => within(async ask => {
  const rows = await ask(() => client.from('trips').delete().eq('id', trip.id).eq('updated_at', seen.updatedAt).select('id'))
  if (rows.length) return
  const [there] = await find(trip.id, ask)
  if (there) throw there.updated_at === seen.updatedAt ? 'denied' : 'changed'
})

/** The name as it is stored. */
export const rename = (name: string): Promise<string> => within(async (ask, me) => {
  const [row] = await ask(() => client.from('profiles').update({ name }).eq('id', me).select('name'))
  if (!row) throw 'denied'
  return row.name
})

// ---------- moving the trips of a device
/** For work of many requests: each goes out only while the page still shows the person it began with. */
function asOne() {
  const me = who, check = () => {
    if (who !== me) throw 'signed-out'
  }
  return { me, step: async <T>(job: () => Promise<T>): Promise<T> => {
    check()
    const result = await job()
    check()
    return result
  } }
}

export type Seen = { groups: Group[]; viewers: Map<string, Me[]> } // viewers: who sees the trips of each group
export type Plan = Seen & { rows: Map<string, Row[]>; sizes: Map<string, number> } // rows: by their own id and by that of the device; sizes: how many each group holds
async function loadSeen(): Promise<Seen> {
  // shortcut: one answer holds 1,000 memberships, read them in pages when groups grow that large
  const [groups, members] = await Promise.all([loadGroups(), within(ask => ask(() => client.from('members').select('group_id, profiles(id, name)').order('joined_at')))])
  const viewers = new Map<string, Me[]>()
  for (const { group_id, profiles } of members) viewers.set(group_id, [...viewers.get(group_id) ?? [], profiles])
  return { groups, viewers }
}
async function loadPlaces(): Promise<Pick<Plan, 'rows' | 'sizes'>> {
  const rows = new Map<string, Row[]>(), sizes = new Map<string, number>()
  for (const row of await loadRows()) {
    sizes.set(row.group_id, (sizes.get(row.group_id) ?? 0) + 1)
    for (const id of new Set([row.id, row.source_id])) rows.set(id, [...rows.get(id) ?? [], row])
  }
  return { rows, sizes }
}
export async function loadPlan(): Promise<Plan> {
  const [seen, places] = await Promise.all([loadSeen(), loadPlaces()])
  return { ...seen, ...places }
}

export type Target = string | Pick<Group, 'name' | 'color'> // the id of a group, or what a new one is to be like
export type Targets = Record<string, Target> // for each group of the device
/** The oldest: were there two of one kind, all trips would go to one. */
export const ownLike = ({ name, color }: Pick<Group, 'name' | 'color'>, groups: Group[], me: string) => groups.find(g => g.owner === me && !g.private && g.name === name && g.color === color)
const groupOfTarget = (target: Target, groups: Group[], me: string) => typeof target === 'string' ? groups.find(g => g.id === target) : ownLike(target, groups, me)
export const othersIn = (group: Group | undefined, { viewers }: Seen, me: string) => (viewers.get(group?.id ?? '') ?? []).filter(p => p.id !== me)

const same = (trip: Trip, row: Row) => contentOf(toRow({ ...trip, group: row.group_id })) === contentOf(row)
/**
 * The row that this trip is already, one with equal content first. By the id of the row too: that is what a trip from a backup file of the account has.
 * Those of others count, as two people may have one file; but not for the private group, where a person asks for a copy of their own.
 */
function rowOf(trip: Trip, to: Targets, { groups }: Seen, rows: Plan['rows'], me: string): Row | undefined {
  const own = groupOfTarget(to[trip.group], groups, me)?.private, found = (rows.get(trip.id) ?? []).filter(r => r.created_by === me || !own)
  return found.find(r => same(trip, r)) ?? found.find(r => r.created_by === me) ?? found[0]
}
/** How many of the trips each group of the account holds already. elsewhere: only those that would have gone to another. */
export function placed(trips: Trip[], to: Targets, plan: Plan, me: string, elsewhere = false): Map<string, number> {
  const counts = new Map<string, number>()
  for (const trip of trips) {
    const row = rowOf(trip, to, plan, plan.rows, me)
    if (!row || !same(trip, row) || (elsewhere && row.group_id === groupOfTarget(to[trip.group], plan.groups, me)?.id)) continue
    counts.set(row.group_id, (counts.get(row.group_id) ?? 0) + 1)
  }
  return counts
}

/** Whether exactly those whom the screen has named would see the trips. For a new group it has named nobody, and one that is there by now is held to that. */
export function seenAsShown(to: Targets, shown: Seen, now: Seen, me: string): boolean {
  const names = (group: Group | undefined, seen: Seen) => othersIn(group, seen, me).map(p => p.id).sort().join()
  return Object.values(to).every(target => {
    const group = groupOfTarget(target, now.groups, me)
    return typeof target === 'string' ? group && names(group, now) === names(group, shown) : !names(group, now)
  })
}

/** What helps, if anything does. edit: another version on the device. differs: another one in the account. theirs: the same, of somebody else. target: another group. left: it is where this person sees it no more. */
export type Kind = 'edit' | 'differs' | 'theirs' | 'target' | 'full' | 'again' | 'left' | 'stuck'
export type Refused = Trip & { kind: Kind; why?: string; there?: AccountTrip } // there: the one in the account
export type Moved = { moved: number; already: Map<string, number>; failed: Refused[]; seen: Seen } // already: how many each group held before
/**
 * Puts trips of the device into the account. Safe to repeat: a group is made only when a look has just shown that there is none of its kind, and a trip is sent only when it is not there.
 * Whatever the answers said, only what a last reading shows with equal content counts as moved or already there. Any failure of the connection ends it, and then nothing counts.
 * shown: what the person has read. When that is no longer so nothing is sent, and the answer is what to show instead.
 */
export async function moveTrips(trips: Trip[], to: Targets, shown: Plan, { signal, onStep }: { signal?: AbortSignal; onStep?: (done: number) => void } = {}): Promise<Moved | Plan> {
  const { me, step } = asOne(), before = await step(loadPlan)
  const elsewhere = (plan: Plan) => JSON.stringify([...placed(trips, to, plan, me, true)].sort())
  if (!seenAsShown(to, shown, before, me) || elsewhere(before) !== elsewhere(shown)) return before
  let seen: Seen = before
  const isThere = (trip: Trip) => rowOf(trip, to, before, before.rows, me)
  for (const target of new Set(trips.filter(t => !unfit(t) && !isThere(t)).map(t => to[t.group]))) {
    if (typeof target === 'string' || ownLike(target, seen.groups, me)) continue
    if (signal?.aborted) throw 'offline'
    await step(() => within(ask => ask(() => client.rpc('create_group', { name: target.name, color: target.color }))))
    seen = await step(loadSeen)
    if (!ownLike(target, seen.groups, me)) throw 'offline'
  }
  if (!seenAsShown(to, shown, seen, me)) return { ...before, ...seen }

  const full = new Set<string>(), refused = new Map<Trip, Pick<Refused, 'kind' | 'why'>>(), ignored = new Set<Trip>()
  // one after the other, as they were added: that is the order of trips with equal dates
  for (const [i, trip] of trips.entries()) {
    if (signal?.aborted) throw 'offline'
    const why = unfit(trip)
    if (why) refused.set(trip, { kind: why === BAD_ID ? 'stuck' : 'edit', why })
    else if (!isThere(trip)) {
      const { id: group, private: own } = groupOfTarget(to[trip.group], seen.groups, me)!
      if (!full.has(group)) await step(() => within((ask, me) => insert({ ...trip, group }, me, ask))).then(rows => rows.length || ignored.add(trip), e => {
        if (e === 'full') full.add(group)
        else if (e === 'denied') refused.set(trip, own ? { kind: 'stuck', why: 'บัญชีไม่รับทริปนี้' } : { kind: 'target' })
        else throw e
      })
      if (full.has(group)) refused.set(trip, { kind: 'full' })
    }
    onStep?.(i + 1)
  }
  const { rows } = await step(loadPlaces), result: Moved = { moved: 0, already: new Map(), failed: [], seen }
  for (const trip of trips) {
    const row = rowOf(trip, to, seen, rows, me), there = row && fromRow(row), no = refused.get(trip)
    if (no) result.failed.push({ ...trip, ...no })
    else if (!row) result.failed.push({ ...trip, kind: ignored.has(trip) ? 'left' : 'again' }) // nothing was added as it is there, yet it is not seen
    else if (!there) result.failed.push({ ...trip, kind: 'stuck', why: 'แอปนี้อ่านฉบับในบัญชีไม่ได้' })
    else if (!same(trip, row)) result.failed.push({ ...trip, kind: row.created_by === me ? 'differs' : 'theirs', there })
    else if (isThere(trip)) result.already.set(row.group_id, (result.already.get(row.group_id) ?? 0) + 1)
    else result.moved++
  }
  return result
}

// ---------- signing in and out
/** Leaves for Google, which sends the browser back to that page of this site. */
export async function signIn(returnTo: string): Promise<void> {
  let path = '/'
  try {
    const url = new URL(returnTo, location.origin) // not canParse: Safari has it only from 17
    if (url.origin === location.origin) path = url.pathname
  } catch {
    // no address
  }
  const redirectTo = location.origin + path
  const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams: { prompt: 'select_account' } } }) // else a shared phone goes on with the last person
  if (error) throw 'offline'
}
/** Ends a sign-in with what Google's answer brought, and gives the id of the person. Throws a failure, or what the person should read. */
export async function arrive(code: string | null, error: string | null, description: string | null): Promise<string> {
  if (code === null) {
    throw description === 'email_not_allowed' ? 'อีเมลนี้ยังไม่ได้รับอนุญาต ขอให้เจ้าของแอปเพิ่มอีเมลก่อน' // said by private.allow_listed
      : error === 'access_denied' ? 'ยังไม่ได้เข้าสู่ระบบ เพราะยกเลิกที่หน้าของ Google' : 'denied'
  }
  let late = false
  try {
    return await within(async () => {
      const { data, error } = await client.auth.exchangeCodeForSession(code) // waits first while an old session is renewed
      if (error) throw isAuthRetryableFetchError(error) ? 'offline' : 'denied'
      if (late && data.user.id !== who) await signOut() // the person has been told that it failed
      return data.user.id
    })
  } catch (e) {
    late = true
    throw e
  }
}
/** On this device only. */
export async function signOut(): Promise<void> {
  await client.auth.signOut({ scope: 'local' })
}
