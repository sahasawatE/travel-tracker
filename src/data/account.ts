import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { COLORS } from '../map/render.ts'
import type { Database } from './database.types.ts'
import { cleanName } from './clean.ts'
import type { Group, Member } from './groups.ts'
import { BAD_ID, tidied, unfit } from './move.ts'
import { isTrip, type Trip } from './trips.ts'

// Everything that talks to Supabase. Loaded only once somebody signs in, see useTrips.ts.

export type Me = { id: string; name: string }
export type AccountTrip = Trip & { createdBy: string | null; updatedAt: string; sourceId: string } // sourceId: the id the device gave it before it was saved
export type Book = { me: Me; groups: Group[]; trips: AccountTrip[]; unreadable: string[] } // unreadable: rows this version cannot show, as they came
/** Why nothing came of it. offline: no answer, so a write may have arrived all the same. earlier: a trip is stored under this id, and this is another. half: the photos are gone, and then it had changed. partly: the photos may be gone, and then no answer came. many: the person has as many photos as they may. uninvited: signed in, but without an account, which only a link of the app's owner brings.
 * denied: this person may not. unfit: nobody may store this. refused: any other refusal, which says nothing about rights: the quota is used up (402), or something nobody has foreseen. It reads as offline where nothing better is known. */
export type Failure = 'offline' | 'earlier' | 'changed' | 'half' | 'partly' | 'gone' | 'denied' | 'unfit' | 'refused' | 'signed-out' | 'full' | 'many' | 'uninvited'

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
    half: 'ลบรูปแล้ว แต่ยังไม่ได้ลบทริป เพราะทริปหรือรูปเพิ่งเปลี่ยนไป ดูฉบับล่าสุด แล้วลบอีกครั้งถ้ายังต้องการ',
    partly: `ยังไม่รู้ว่าลบทริปแล้วหรือไม่ รูปอาจถูกลบไปแล้ว ตรวจอินเทอร์เน็ตแล้วลองลบอีกครั้ง ${LATER}`,
    denied: 'ลบไม่ได้ บัญชีนี้ไม่มีสิทธิ์ลบทริปนี้แล้ว',
    'signed-out': 'ยังไม่ได้ลบ ต้องเข้าสู่ระบบอีกครั้งก่อน',
  },
  photo: {
    offline: `เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ${LATER}`,
    half: 'ยังไม่ได้ลบ รูปนี้เพิ่งอัปโหลดเสร็จ ลองอีกครั้ง',
    partly: `ยังไม่รู้ว่าลบแล้วหรือไม่ รูปอาจถูกลบไปแล้ว ตรวจอินเทอร์เน็ตแล้วลองลบอีกครั้ง ${LATER}`,
    refused: 'เซิร์ฟเวอร์ยังไม่ทำรายการนี้ พื้นที่ของแอปอาจเต็ม ลองอีกครั้งภายหลัง ถ้ายังไม่ได้ บอกเจ้าของแอป',
    denied: 'ทำไม่ได้ ทริปถูกลบแล้ว หรือบัญชีนี้ไม่มีสิทธิ์เปลี่ยนรูปของทริปนี้แล้ว',
    'signed-out': 'ต้องเข้าสู่ระบบอีกครั้งก่อน',
    full: 'ทริปนี้มีครบ 10 รูปแล้ว',
    many: 'คุณใส่รูปครบ 300 รูปแล้ว นับรูปในกลุ่มที่ออกไปแล้วด้วย ถ้ายังเห็นรูปเก่าที่คุณใส่ไว้ ลบบางรูปแล้วลองอีกครั้ง',
  },
  rename: {
    offline: `เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ${LATER}`,
    denied: 'ใช้ชื่อนี้ไม่ได้ ลองชื่ออื่น',
    'signed-out': 'ยังไม่ได้เปลี่ยนชื่อ ต้องเข้าสู่ระบบอีกครั้งก่อน',
  },
  create: {
    offline: `ยังไม่รู้ว่าสร้างแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ถ้าใช้ชื่อและสีเดิม กลุ่มจะไม่ซ้ำ ${LATER}`,
    earlier: 'คุณมีกลุ่มชื่อและสีนี้อยู่แล้ว เปลี่ยนชื่อหรือสี หรือเปิดกลุ่มเดิมจากหน้าบัญชี',
    denied: 'ใช้ชื่อนี้ไม่ได้ ลองชื่ออื่น',
    'signed-out': 'ยังไม่ได้สร้าง ต้องเข้าสู่ระบบอีกครั้งก่อน',
    full: 'สร้างไม่ได้ คุณมีครบ 10 กลุ่มแล้ว',
  },
  group: {
    offline: `ยังไม่รู้ว่าเปลี่ยนแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ${LATER}`,
    changed: 'ยังไม่ได้ลบ ทริปหรือสมาชิกเพิ่งเปลี่ยนไป ดูจำนวนใหม่ แล้วพิมพ์ชื่อกลุ่มอีกครั้ง',
    half: 'ลบรูปแล้ว แต่ยังไม่ได้ลบกลุ่ม เพราะทริป รูป หรือสมาชิกเพิ่งเปลี่ยนไป ดูจำนวนใหม่ แล้วพิมพ์ชื่อกลุ่มอีกครั้ง',
    partly: `ยังไม่รู้ว่าลบกลุ่มแล้วหรือไม่ รูปอาจถูกลบไปแล้ว ตรวจอินเทอร์เน็ตแล้วลองลบอีกครั้ง ${LATER}`,
    denied: 'ทำไม่ได้ กลุ่มนี้ไม่เปิดให้คุณทำรายการนี้ หรือใช้ชื่อนี้ไม่ได้',
    'signed-out': 'ยังไม่ได้เปลี่ยน ต้องเข้าสู่ระบบอีกครั้งก่อน',
  },
  invite: {
    offline: `เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ${LATER}`,
    denied: 'ทำไม่ได้ เฉพาะเจ้าของกลุ่มจัดการลิงก์ชวนได้',
    'signed-out': 'ต้องเข้าสู่ระบบอีกครั้งก่อน',
    full: 'มีลิงก์ที่ยังใช้ได้ครบ 20 ลิงก์แล้ว ส่งลิงก์เดิม หรือกด ยกเลิกลิงก์ทั้งหมด แล้วสร้างใหม่',
  },
  join: {
    offline: `ยังไม่รู้ว่าเข้ากลุ่มแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ${LATER}`,
    'signed-out': 'ยังไม่ได้เข้ากลุ่ม หมดเวลาเข้าสู่ระบบแล้ว กดเข้าร่วมกลุ่มเพื่อเข้าสู่ระบบอีกครั้ง',
    uninvited: 'ลิงก์นี้ใช้ได้เฉพาะคนที่มีบัญชีแล้ว อีเมลนี้ยังไม่มีบัญชี ต้องสมัครผ่านลิงก์เชิญจากเจ้าของแอป',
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

const JUDGED = [400, 401, 403, 404, 422] // what the sign-in server says about a session or a code
/** auth-js ends the session when its renewal is answered with 540 (a paused project), 402 (the quota is used up) or 429, but not after a 503. */
const patient: typeof fetch = async (input, init) => {
  if (!String(input).includes('/auth/v1/')) return fetch(input, init)
  const stop = new AbortController()
  setTimeout(() => stop.abort(), AUTH_LIMIT) // never cleared: the body may hang too
  const answer = await fetch(input, { ...init, signal: stop.signal })
  return answer.ok || JUDGED.includes(answer.status) ? answer : new Response(null, { status: 503 })
}
export const client = createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: 'account.session', flowType: 'pkce', detectSessionInUrl: false },
  db: { retry: false },
  global: { fetch: patient },
})

/** The person the page shows. Another tab may have signed in someone else, whose session is then not used for what is written here. */
let who = '', ensured = '' // ensured: the person whose account is known to be complete
export function actAs(id: string) {
  who = id
  sent.clear()
  asked.clear()
  making.clear()
}
export const onSignedOut = (listener: () => void) => void client.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT') listener()
})

// ---------- asking
type Row = Omit<Database['public']['Tables']['trips']['Row'], 'created_at'>
type Answer<T> = { data: T | null; error: { code: string; message: string } | null; status: number }
type Ask = <T>(request: () => { abortSignal: (signal: AbortSignal) => PromiseLike<Answer<T>> }) => Promise<T>
const WORDS: unknown[] = ['offline', 'earlier', 'changed', 'half', 'partly', 'gone', 'denied', 'unfit', 'refused', 'signed-out', 'full', 'many', 'uninvited'] satisfies Failure[]

/** Does job in time or not at all, all of it as one person, and fails in one of the words. */
export async function within<T>(job: (ask: Ask, me: string) => Promise<T>, limit = LIMIT): Promise<T> {
  const stop = new AbortController(), me = who
  let timer
  try {
    return await Promise.race([job(request => send(request, me, stop.signal), me), new Promise<never>((_, refuse) => {
      timer = setTimeout(() => {
        refuse('offline')
        stop.abort()
      }, limit)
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
  if (error.code === '23503' && error.message.startsWith('the files')) throw 'changed' // a photo has come since, see photo_deleted in supabase/migrations
  if (error.code === 'not_invited') throw 'uninvited'
  if (error.code === 'too_many_photos') throw 'many'
  if (['group_full', 'too_many_groups', 'too_many_links', 'trip_photos_full'].includes(error.code)) throw 'full'
  if (error.code === 'invite_not_found' || error.code === 'NoSuchKey') throw 'gone' // the second: a file that is not there, or not for this person any more
  if (error.code === '42501') throw 'denied' // only the database knows about rights: any other 403 comes from something on the way
  if (/^2[23]\w{3}$/.test(error.code)) throw 'unfit'
  throw !status || status >= 500 || status === 408 || status === 429 ? 'offline' : 'refused' // a paused project answers 540
}

// ---------- reading
const COLUMNS = 'id, source_id, group_id, created_by, title, tile_id, start_on, end_on, people, stops, note, updated_at'

function fromRow(r: Row): AccountTrip | null {
  const trip = { id: r.id, title: r.title, tileId: r.tile_id, group: 'solo', start: r.start_on, end: r.end_on, people: r.people, stops: r.stops, note: r.note }
  return isTrip(trip) ? { ...trip, group: r.group_id, createdBy: r.created_by, updatedAt: r.updated_at, sourceId: r.source_id } : null // isTrip knows only the groups of a device
}

async function loadGroups(): Promise<(Group & { members: Member[] })[]> {
  // shortcut: the server gives no more than 1,000 members of a group, read them in pages when groups grow that large
  const rows = await within(ask => ask(() => client.from('groups').select('id, name, color, private, owner, members(joined_at, profiles(id, name))')
    .order('created_at').order('id').order('joined_at', { referencedTable: 'members' }).order('user_id', { referencedTable: 'members' })))
  return rows.map(({ members, ...g }) => ({
    ...g, color: (g.color in COLORS ? g.color : 'friends') as Group['color'], members: members.map(m => ({ ...m.profiles, joined: m.joined_at })),
  }))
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
  if (!(await ask(() => client.from('groups').select('id').eq('id', seen.group))).length) throw 'denied' // it may be there still, for others
})

/** The name as it is stored. */
export const rename = (name: string): Promise<string> => within(async (ask, me) => {
  const [row] = await ask(() => client.from('profiles').update({ name }).eq('id', me).select('name'))
  if (!row) throw 'denied'
  return row.name
})

/** For work of many requests: each goes out only while the page still shows the person it began with. */
export function asOne() {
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

// ---------- moving the trips of a device
export type Seen = { groups: Group[]; viewers: Map<string, Me[]> } // viewers: who sees the trips of each group
export type Plan = Seen & { rows: Map<string, Row[]>; sizes: Map<string, number> } // rows: by their own id and by that of the device; sizes: how many each group holds
async function loadSeen(): Promise<Seen> {
  const groups = await loadGroups()
  return { groups, viewers: new Map(groups.map(g => [g.id, g.members])) }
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
/** To be asked for only when a look has just shown none of its kind: the answer may be lost, and the next look then finds it. */
const makeGroup = ({ name, color }: Pick<Group, 'name' | 'color'>) => within(ask => ask(() => client.rpc('create_group', { name, color })))
export const othersIn = (group: Group | undefined, { viewers }: Seen, me: string) => (viewers.get(group?.id ?? '') ?? []).filter(p => p.id !== me)

/** But for spaces that the form of a trip tidies: nobody could make them equal there. */
const same = (trip: Trip, row: Row) => contentOf(tidied(toRow({ ...trip, group: row.group_id }))) === contentOf(tidied(row))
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
export type Refused = Trip & { kind: Kind; why?: string; into?: string; there?: AccountTrip } // into: the group that is full; there: the one in the account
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
    await step(() => makeGroup(target))
    seen = await step(loadSeen)
    if (!ownLike(target, seen.groups, me)) throw 'offline'
  }
  if (!seenAsShown(to, shown, seen, me)) return { ...before, ...seen }

  const full = new Set<string>(), refused = new Map<Trip, Pick<Refused, 'kind' | 'why' | 'into'>>(), ignored = new Set<Trip>()
  // one after the other, as they were added: that is the order of trips with equal dates
  for (const [i, trip] of trips.entries()) {
    if (signal?.aborted) throw 'offline'
    const why = unfit(trip)
    if (why) refused.set(trip, { kind: why === BAD_ID ? 'stuck' : 'edit', why })
    else if (!isThere(trip)) {
      const { id: group, private: own } = groupOfTarget(to[trip.group], seen.groups, me)!
      if (!full.has(group)) await step(() => within((ask, me) => insert({ ...trip, group }, me, ask))).then(rows => rows.length || ignored.add(trip), e => {
        if (e === 'full') full.add(group)
        else if (e === 'denied' || e === 'unfit') refused.set(trip, own ? { kind: 'stuck', why: 'บัญชีไม่รับทริปนี้' } : { kind: 'target' })
        else throw e
      })
      if (full.has(group)) refused.set(trip, { kind: 'full', into: group })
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

// ---------- groups
const asked = new Set<string>() // kinds of groups that were to be made, with no answer yet
const making = new Map<string, Promise<string>>() // those under way: the form may be left, opened again and sent once more meanwhile
/** Gives its id. A repeated press finds the group of the one before it. One that was there already is not taken for it: others may be in that one. */
export function createGroup(name: string, color: Group['color']): Promise<string> {
  const kind = { name: cleanName(name), color }, key = color + kind.name
  const job = making.get(key) ?? createOnce(kind, key).finally(() => making.delete(key))
  making.set(key, job)
  return job
}
async function createOnce(kind: Pick<Group, 'name' | 'color'>, key: string) {
  const { me, step } = asOne()
  const there = ownLike(kind, await step(loadGroups), me)
  if (there && (!asked.has(key) || there.members!.length > 1)) throw 'earlier'
  asked.add(key)
  const { id } = there ?? await step(() => makeGroup(kind))
  asked.delete(key)
  return id
}
export const changeGroup = (id: string, name: string, color: Group['color']): Promise<void> => within(async ask => {
  if (!(await ask(() => client.from('groups').update({ name: cleanName(name), color }).eq('id', id).select('id'))).length) throw 'denied'
})
/** Of the owner, or by a person themselves. */
export const removeMember = (group_id: string, user_id: string): Promise<void> => within(async (ask, me) => {
  try {
    await ask(() => client.rpc('remove_member', { group_id, user_id }))
  } catch (e) {
    // whoever is out already is refused too: an earlier answer was lost, or the owner was faster
    if (e !== 'denied' || user_id !== me || (await ask(() => client.from('members').select('user_id').match({ group_id, user_id }))).length) throw e
  }
})
/** trips, people: the ids the owner has been shown. The database deletes only while they are exactly these. */
export const deleteGroup = (group_id: string, trips: string[], people: string[]): Promise<void> => within(async ask => {
  let deleted = true
  try {
    deleted = await ask(() => client.rpc('delete_group', { group_id, trips, people }))
  } catch (e) {
    if (e !== 'denied' || (await ask(() => client.from('groups').select('id').eq('id', group_id))).length) throw e // likewise
  }
  if (!deleted) throw 'changed'
})

// ---------- invitations
/** Of the site it runs on. LINE opens a link with that word in the browser of the phone. The token stands behind the #, which no server gets to see. */
export const linkOf = (token: string) => `${location.origin}/i?openExternalBrowser=1#${token}`
export const createInvite = (group_id: string): Promise<string> => within(ask => ask(() => client.rpc('create_invite', { group_id })))
export const countInvites = (group_id: string): Promise<number> => within(ask => ask(() => client.rpc('count_invites', { group_id })))
export const revokeInvites = (group_id: string): Promise<void> => within(ask => ask(() => client.rpc('revoke_invites', { group_id })))

const anyone = createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, { db: { retry: false }, accessToken: async () => null })
export type Invitation = { group_name: string; inviter: string; member_count: number }
async function infoOf(token: string): Promise<Invitation | undefined> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), LIMIT)
  const { data, error } = await anyone.rpc('invite_info', { token }).abortSignal(stop.signal)
  clearTimeout(timer)
  if (error) throw 'offline'
  return data[0]
}
/** member: the group, when this person is in it already. null: the link is wrong, expired or revoked. */
export async function lookAt(token: string): Promise<Invitation | { member: string } | null> {
  const [info, member] = await Promise.all([infoOf(token), who && within(ask => ask(() => client.rpc('invited_to', { token }))).catch(e => {
    if (e !== 'signed-out') throw e // else the page asks them to sign in, and that is soon enough
  })])
  return member ? { member } : info ?? null
}
/** Gives the id of the group, null when the link is not valid any more. */
export const join = (token: string): Promise<string | null> => within(ask => ask(() => client.rpc('join_group', { token }))).catch(e => {
  if (e === 'gone') return null
  throw e
})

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
export const NOT_LISTED = 'อีเมลนี้ยังไม่มีบัญชี ต้องสมัครผ่านลิงก์เชิญจากเจ้าของแอป'
/** Ends a sign-in with what Google's answer brought, and gives the id of the person. Throws a failure, or what the person should read. */
export async function arrive(code: string | null, error: string | null, description: string | null): Promise<string> {
  if (code === null) {
    throw description === 'email_not_allowed' ? NOT_LISTED // said by private.allow_listed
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
