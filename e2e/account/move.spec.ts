import { type Browser, expect, type Page, type Route, test } from '@playwright/test'
import { API, button, call, device, google, heading, keys, kept, open, pause, type Person, put, share, signUp, titles } from './people.ts'

type Local = { id: string; title: string; tileId: string; group: string; start: string; end: string; people: string[]; stops: string[]; note: string; groupName?: string; movedTo?: string }
const trip = (id: string, group = 'friends', over: Partial<Local> = {}): Local =>
  ({ id, title: `ทริป ${id}`, tileId: 'TH-55', group, start: '2025-01-01', end: '2025-01-02', people: ['นิด', 'ต้น'], stops: ['ปัว'], note: 'ฝน\nตก', ...over })
const THREE = [trip('a'), trip('b', 'family'), trip('c', 'solo')]
const REST = `${API}/rest/v1/**`, TRIPS = `${API}/rest/v1/trips?**`

const stored = (page: Page, key = 'trips') => page.evaluate<string | null>(`localStorage.getItem('${key}')`)
const listed = async (page: Page, key = 'trips') => JSON.parse(await stored(page, key) ?? '[]') as Local[]
const ids = async (page: Page, key = 'trips') => (await listed(page, key)).map(t => t.id).sort()
type Row = { id: string; source_id: string; title: string; group_id: string; created_by: string; people: string[]; stops: string[]; note: string; start_on: string; end_on: string; tile_id: string }
const rows = (who: Person): Promise<Row[]> => call(who, 'GET', '/rest/v1/trips?select=*&order=created_at')
type Group = { id: string; name: string; color: string; owner: string; private: boolean }
const groups = (who: Person): Promise<Group[]> => call(who, 'GET', '/rest/v1/groups?select=*&order=created_at')
const go = (page: Page) => page.getByRole('button', { name: /^ย้าย \d+ ทริป$/ })
const target = (page: Page, group: string) => page.getByRole('combobox', { name: `กลุ่มปลายทางของ ${group}` })
const result = (page: Page) => page.locator('.result')
const alert = (page: Page) => page.locator('.move').getByRole('alert')
const OFFLINE = 'ยังย้ายไม่ครบ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง'

async function start(browser: Browser, who: Person, trips: Local[] = THREE, more: Record<string, string> = {}) {
  const page = await device(browser, who, { trips: JSON.stringify(trips), ...more })
  await open(page, '/account/move')
  await expect(go(page)).toBeVisible()
  return page
}
/** Each trip is once in the account, with all it held, and beside on the device; the groups were made once. */
async function complete(page: Page, who: Person, trips = THREE) {
  const there = (await rows(who)).filter(r => r.created_by === who.id)
  expect(there.map(r => r.source_id).sort()).toEqual(trips.map(t => t.id).sort())
  for (const t of trips) {
    expect(there.find(r => r.source_id === t.id)).toMatchObject({ title: t.title, tile_id: t.tileId, start_on: t.start, end_on: t.end, people: t.people, stops: t.stops, note: t.note })
    const { movedTo, ...same } = (await listed(page, 'trips.moved')).find(m => m.id === t.id)!
    expect(same).toEqual(t)
    expect(movedTo).toBe(who.id)
  }
  expect(await ids(page, 'trips.moved')).toEqual(trips.map(t => t.id).sort())
  const names = (await groups(who)).map(g => g.name)
  expect(names.length).toBe(new Set(names).size)
}

let min: Person
test.beforeEach(async () => {
  min = await signUp('มิน')
})

// ---------- the offer
test('offered once on the map and always in the account, never by itself; moved, and told after signing out', async ({ browser }) => {
  const raw = JSON.stringify(THREE), page = await device(browser, min, { trips: raw })
  const writes: string[] = [], complaints: string[] = []
  page.on('request', r => r.url().startsWith(API) && ['POST', 'PATCH', 'DELETE'].includes(r.method()) && writes.push(r.url()))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && complaints.push(m.text()))
  await open(page)
  const told = page.getByText('มี 3 ทริปอยู่ในเครื่องนี้ ยังไม่ได้ย้ายขึ้นบัญชี'), move = button(page, 'ย้ายขึ้นบัญชี')
  await expect(told).toBeVisible()
  expect((await move.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await move.click()
  await expect(page).toHaveURL('/account/move')
  await expect(page).toHaveTitle('ย้ายทริปขึ้นบัญชี · Trip Tracker')
  await expect(heading(page)).toHaveText('ย้ายทริปขึ้นบัญชี')
  await expect(heading(page)).toBeFocused()
  await expect(go(page)).toHaveText('ย้าย 3 ทริป')
  await pause(page)
  await button(page, 'ย้อนกลับ').click()
  await expect(move).toBeFocused()
  await page.locator('.notices').getByRole('button', { name: 'ปิด' }).click()
  await page.reload()
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible()
  await expect(told).toHaveCount(0)
  await button(page, 'บัญชีของ มิน').click()
  await expect(told).toBeVisible()
  await pause(page)
  await move.click()

  await expect(target(page, 'แก๊งเพื่อน')).toContainText('สร้างกลุ่มใหม่ แก๊งเพื่อน')
  await expect(target(page, 'แก๊งเพื่อน')).toHaveValue('new')
  await expect(target(page, 'ครอบครัว')).toHaveValue('new')
  await expect(page.getByRole('combobox')).toHaveCount(2) // none for the private group
  await expect(page.locator('.move li').filter({ hasText: 'ส่วนตัว' }).last()).toContainText('เห็นเฉพาะคุณ')
  expect(writes.filter(u => !u.endsWith('/rpc/ensure_account'))).toEqual([])
  expect(await stored(page)).toBe(raw)
  expect(await rows(min)).toEqual([])

  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await complete(page, min)
  const [home, ...made] = await groups(min)
  expect(home.private).toBe(true)
  expect(made.map(g => [g.name, g.color, g.owner])).toEqual([['แก๊งเพื่อน', 'friends', min.id], ['ครอบครัว', 'family', min.id]])
  expect((await rows(min)).map(r => r.group_id)).toEqual([made[0].id, made[1].id, min.home])
  expect(await listed(page)).toEqual([])
  await button(page, 'ดูแผนที่').click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: /ทริป c/ }).first()).toBeVisible()
  await expect(page.locator('.notice')).toHaveCount(0)

  await pause(page)
  await button(page, 'บัญชีของ มิน').click()
  await expect(button(page, 'ออกจากระบบ')).toBeVisible()
  await expect(move).toHaveCount(0)
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  const notice = page.locator('.notices')
  await expect(notice).toContainText('3 ทริปจากเครื่องนี้ย้ายขึ้นบัญชีแล้ว เข้าสู่ระบบเพื่อดู')
  expect(await page.locator('main').innerText()).not.toMatch(/มิน|ทริป a/)
  await expect.poll(() => keys(page)).toEqual(['trips', 'trips.moved'])
  await notice.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  expect(complaints).toEqual([])
  await page.context().close()
})

test('nothing to move: no offer, and the address of the screen says so', async ({ browser }) => {
  const page = await device(browser, min, { trips: '[]' })
  await open(page, '/account/move')
  await expect(page.locator('.move')).toContainText('ไม่มีทริปในเครื่องนี้ที่ต้องย้าย')
  await expect(go(page)).toHaveCount(0)
  await page.context().close()
})

test('before anything is sent the screen says who will see the trips', async ({ browser }) => {
  const friend = await signUp('ต้น'), other = await signUp('นิด')
  await share(min, 'แก๊งเพื่อน', 'friends', friend) // of the same kind: proposed instead of a second one
  const dive = await share(other, 'แก๊งดำน้ำ', 'sky', min)
  await share(friend, 'ครอบครัว', 'family', min) // of somebody else: never proposed
  const page = await start(browser, min)
  const card = (name: string) => page.locator('.move li').filter({ has: target(page, name) })
  await expect(target(page, 'แก๊งเพื่อน')).not.toHaveValue('new')
  await expect(target(page, 'แก๊งเพื่อน').getByRole('option', { name: /สร้างกลุ่มใหม่/ })).toHaveCount(0)
  await expect(card('แก๊งเพื่อน')).toContainText('คนที่จะเห็น: คุณ, ต้น')
  await expect(target(page, 'ครอบครัว')).toHaveValue('new')
  await expect(card('ครอบครัว')).toContainText('ตอนนี้เห็นเฉพาะคุณ ใครเข้ากลุ่มทีหลังจะเห็นด้วย')
  await target(page, 'ครอบครัว').selectOption({ label: 'แก๊งดำน้ำ' })
  await expect(card('ครอบครัว')).toContainText('คนที่จะเห็น: คุณ, นิด')
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await expect(card('แก๊งเพื่อน')).toContainText('เห็นเฉพาะคุณ')
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  const there = await rows(min)
  expect(there.map(r => r.group_id)).toEqual([min.home, dive, min.home])
  expect(await groups(min)).toHaveLength(4)
  await page.context().close()
})

test('trips of one day keep the order in which they were added', async ({ browser }) => {
  const many = Array.from({ length: 12 }, (_, i) => trip(`n${i}`, i % 2 ? 'solo' : 'friends')), page = await start(browser, min, many)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 12 ทริป')
  expect((await rows(min)).map(r => r.source_id)).toEqual(many.map(t => t.id))
  await page.context().close()
})

// ---------- the connection
for (const when of ['before the server acts', 'after it has acted, before its answer arrives'] as const) {
  test(`the connection fails at every request in turn, ${when}: again, and each trip is there once`, async ({ browser }, { project }) => {
    test.skip(project.name !== 'account-mobile', 'nothing here depends on the width')
    test.setTimeout(120_000)
    /** at: the request that fails, 0 for none. Gives how many there were. */
    async function run(at: number): Promise<number> {
      const who = await signUp('มิน'), page = await start(browser, who), raw = JSON.stringify(THREE)
      let n = 0, failed = false
      await page.route(REST, async route => {
        if (++n !== at) return route.fallback()
        failed = true
        if (when.startsWith('after')) await route.fetch()
        return route.abort('connectionreset')
      })
      await go(page).click()
      await expect(alert(page).or(result(page))).toBeVisible()
      if (await alert(page).count()) {
        await expect(alert(page)).toContainText(OFFLINE)
        expect(await stored(page)).toBe(raw)
        expect(await stored(page, 'trips.moved')).toBeNull()
        await go(page).click()
      }
      await expect(result(page)).toBeVisible()
      await expect(result(page).getByRole('listitem')).toHaveCount(0)
      await page.waitForTimeout(400) // the account is read again
      await complete(page, who)
      expect(await listed(page)).toEqual([])
      expect(failed).toBe(at > 0)
      await page.context().close()
      return n
    }
    const requests = await run(0)
    expect(requests).toBeGreaterThan(10)
    for (let at = 1; at <= requests; at += 4) await Promise.all([0, 1, 2, 3].filter(i => at + i <= requests).map(i => run(at + i)))
  })
}

test('no connection when the screen opens: it says so, and trying again works', async ({ browser }) => {
  const page = await device(browser, min, { trips: JSON.stringify(THREE) })
  await open(page)
  await expect(button(page, 'เพิ่มทริปแรก')).toBeVisible()
  await page.route(REST, route => route.abort())
  await button(page, 'ย้ายขึ้นบัญชี').click()
  await expect(alert(page)).toContainText('เชื่อมต่อไม่ได้')
  await expect(go(page)).toHaveCount(0) // who would see the trips is not known
  await page.unroute(REST)
  await pause(page)
  await button(page, 'ลองใหม่').click()
  await expect(go(page)).toBeVisible()
  await page.context().close()
})

test('a server that says yes and stores nothing, or something else, takes no trip from the device', async ({ browser }) => {
  const raw = JSON.stringify(THREE), page = await start(browser, min)
  await page.route(TRIPS, async route => {
    const request = route.request()
    if (request.method() !== 'POST') return route.fallback()
    const body = request.postDataJSON()
    if (body.source_id === 'a') return route.fulfill({ status: 201, json: [{ ...body, id: '00000000-0000-0000-0000-00000000000a', updated_at: 'x' }], headers: { 'access-control-allow-origin': '*' } })
    if (body.source_id === 'b') return route.continue({ postData: { ...body, note: 'ขาดไป' } })
    return route.fallback()
  })
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  await expect(result(page).getByRole('listitem')).toHaveCount(2)
  await expect(result(page).getByRole('listitem').nth(1)).toContainText('ในบัญชีมีทริปนี้อยู่แล้ว แต่ข้อมูลไม่ตรงกัน')
  expect(await listed(page)).toEqual(JSON.parse(raw).slice(0, 2))
  expect(await ids(page, 'trips.moved')).toEqual(['c'])
  await page.context().close()
})

// ---------- which trips count as there
test('a trip counts as there only when it is the same one and can be seen', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(friend, 'แก๊งต้น', 'sky', min)
  const same = { people: ['นิด', 'ต้น'], stops: ['ปัว'], note: 'ฝน\nตก' }
  await put(min, 'ทริป same', { source_id: 'same', ...same })
  await put(min, 'ทริป edited', { source_id: 'edited', ...same, note: 'แก้ในบัญชี' })
  await put(min, 'ทริป hidden', { source_id: 'hidden', group_id: gang, ...same })
  await put(friend, 'ทริป theirs', { source_id: 'theirs', ...same }) // two people may have one file
  await call(friend, 'POST', '/rest/v1/rpc/remove_member', { group_id: gang, user_id: min.id })
  // as in a backup file of this account, imported on the device
  const own = await put(min, 'ทริป file', { source_id: 'elsewhere', ...same }), old = await put(min, 'ใหม่กว่า', { source_id: 'elsewhere too', ...same })
  const trips = [trip('same', 'solo'), trip('edited', 'solo'), trip('hidden', 'solo'), trip('theirs', 'solo'), trip(own.id, 'solo', { title: 'ทริป file' }), trip(old.id, 'solo', { title: 'เก่ากว่า' })]
  const page = await start(browser, min, trips)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 2 ทริป')
  const items = result(page).getByRole('listitem')
  await expect(items).toHaveText([/ทริป edited.*ข้อมูลไม่ตรงกัน/, /ทริป hidden.*กลุ่มที่คุณออกมาแล้ว/, /เก่ากว่า.*ข้อมูลไม่ตรงกัน/])
  expect(await ids(page)).toEqual(['edited', 'hidden', old.id].sort())
  expect(await ids(page, 'trips.moved')).toEqual(['same', 'theirs', own.id].sort())
  expect(await titles(min)).toEqual(['ทริป edited', 'ทริป file', 'ทริป same', 'ทริป theirs', 'ใหม่กว่า'].sort())
  expect(await titles(friend)).toEqual(['ทริป hidden', 'ทริป theirs'])
  await page.context().close()
})

test('trips the database refuses stay, each with its reason, and all others move', async ({ browser }) => {
  const many = (n: number, text = 'ก') => Array.from({ length: n }, (_, i) => `${text}${i}`), long = (n: number) => 'ก'.repeat(n)
  const good = [ // as large as they may be
    trip('g1', 'solo', { title: '😀'.repeat(200), note: '😀'.repeat(5000), people: many(100).map(p => p.padEnd(100, 'ข')), stops: many(100) }),
    trip('g2', 'solo', { title: ' ', people: [''], note: '\u200b\n\t"\\,{}' }), trip('g3', 'solo', { start: '0001-01-01', end: '9999-12-31' }), trip(long(100), 'solo'),
  ]
  const bad: [Local, string][] = [
    [trip('b1', 'solo', { title: '' }), 'ไม่มีชื่อทริป'], [trip('b2', 'solo', { title: long(201) }), 'ชื่อทริปยาวเกิน 200 ตัวอักษร'], [trip('b3', 'solo', { people: many(101) }), 'มีคนไปด้วยเกิน 100 คน'],
    [trip('b4', 'solo', { stops: many(101) }), 'มีจุดแวะเกิน 100 แห่ง'], [trip('b5', 'solo', { note: long(5001) }), 'บันทึกยาวเกิน 5,000 ตัวอักษร'], [trip('b6', 'solo', { start: '0000-01-01' }), 'วันที่ไม่ถูกต้อง'],
    [trip('b7', 'solo', { start: '+010000-01' }), 'วันที่ไม่ถูกต้อง'], [trip('b8', 'solo', { note: 'a\0b' }), 'มีตัวอักษรที่เสียอยู่'], [trip('b9', 'solo', { people: ['\ud800'] }), 'มีตัวอักษรที่เสียอยู่'],
  ]
  const page = await start(browser, min, [...bad.map(([t]) => t), ...good])
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 4 ทริป')
  await expect(result(page)).toContainText('ยังย้ายไม่ได้ 9 ทริป')
  const items = result(page).getByRole('listitem')
  await expect(items).toHaveCount(9)
  for (const [i, [, why]] of bad.entries()) await expect(items.nth(i)).toContainText(why)
  await expect(items.nth(0)).toContainText('ไม่มีชื่อ')
  expect(await listed(page)).toEqual(bad.map(([t]) => t))
  await complete(page, min, good)
  await page.context().close()
  // what is said here is what the database does
  for (const [t] of bad) await expect(put(min, t.title, { source_id: t.id, start_on: t.start, end_on: t.end, people: t.people, stops: t.stops, note: t.note }), t.id).rejects.toThrow(/ 400 /)
})

test('one the server refuses for a reason of its own is listed, and the others move', async ({ browser }) => {
  const page = await start(browser, min)
  await page.route(TRIPS, route => route.request().method() === 'POST' && route.request().postDataJSON().source_id === 'b'
    ? route.fulfill({ status: 400, json: { code: '23514', message: 'x' }, headers: { 'access-control-allow-origin': '*' } }) : route.fallback())
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 2 ทริป')
  await expect(result(page).getByRole('listitem')).toHaveText(/ทริป b.*บัญชีไม่รับทริปนี้/)
  expect(await ids(page)).toEqual(['b'])
  await page.context().close()
})

test('a full group takes what it can, says how many are left, and the rest can go elsewhere', async ({ browser }) => {
  const gang = await share(min, 'แก๊งเพื่อน', 'friends')
  await call(min, 'POST', '/rest/v1/trips', Array.from({ length: 998 }, (_, i) => ({ source_id: `old${i}`, group_id: gang, created_by: min.id, title: 'เก่า', tile_id: 'TH-55', start_on: '2025-01-01', end_on: '2025-01-01', people: [], stops: [], note: '' })))
  const many = Array.from({ length: 6 }, (_, i) => trip(`n${i}`)), page = await start(browser, min, [...many, trip('c', 'solo')])
  let posts = 0
  page.on('request', r => { if (r.method() === 'POST' && r.url().includes('/rest/v1/trips')) posts++ })
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await expect(result(page)).toContainText('กลุ่มที่เลือกมีครบ 1,000 ทริปแล้ว อีก 4 ทริปยังอยู่ในเครื่องนี้')
  await expect(result(page).getByRole('listitem')).toHaveCount(0)
  expect(posts).toBe(4) // nothing more is sent to a full group
  expect(await ids(page)).toEqual(['n2', 'n3', 'n4', 'n5'])
  await pause(page)
  await button(page, 'ย้ายที่เหลือ').click()
  await expect(go(page)).toHaveText('ย้าย 4 ทริป')
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 4 ทริป')
  expect(await listed(page)).toEqual([])
  expect(await ids(page, 'trips.moved')).toEqual(['c', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5'])
  await page.context().close()
})

test('ten groups already: no new one can be made, nothing is moved, and another can be chosen', async ({ browser }) => {
  for (let i = 0; i < 9; i++) await share(min, `กลุ่ม ${i}`, 'sky')
  const page = await start(browser, min)
  await go(page).click()
  await expect(alert(page)).toContainText('มีครบ 10 กลุ่มแล้ว')
  expect(await rows(min)).toEqual([])
  expect(await stored(page)).toBe(JSON.stringify(THREE))
  for (const group of ['แก๊งเพื่อน', 'ครอบครัว']) await target(page, group).selectOption({ label: 'กลุ่ม 3' })
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await page.context().close()
})

// ---------- the device
test('a trip added and one edited in another tab meanwhile stay on the device', async ({ browser }) => {
  const page = await start(browser, min), tab = await page.context().newPage()
  await open(tab)
  await page.route(TRIPS, async route => {
    if (route.request().method() === 'POST' && route.request().postDataJSON().source_id === 'c')
      await tab.evaluate(`{ const t = JSON.parse(localStorage.trips); t[0].note = 'แก้ในแท็บอื่น'; localStorage.trips = JSON.stringify([...t, { ...t[1], id: 'new', title: 'เพิ่มในแท็บอื่น' }]) }`)
    return route.fallback()
  })
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await expect(result(page)).toContainText('มี 2 ทริปในเครื่องนี้ที่เพิ่มหรือแก้ไขระหว่างย้าย')
  expect((await listed(page)).map(t => [t.id, t.note])).toEqual([['a', 'แก้ในแท็บอื่น'], ['new', 'ฝน\nตก']])
  expect(await ids(page, 'trips.moved')).toEqual(['b', 'c'])
  await page.context().close()
})

test('two tabs move at once: one waits its turn, and there is one of everything', async ({ browser }) => {
  const one = await start(browser, min), two = await one.context().newPage()
  await open(two, '/account/move')
  await expect(go(two)).toBeVisible()
  await one.route(TRIPS, async route => {
    await new Promise(done => setTimeout(done, 700))
    return route.fallback()
  })
  await go(one).click()
  await two.waitForTimeout(300)
  await go(two).click()
  await expect(alert(two)).toHaveText('การย้ายที่เริ่มไว้ก่อนยังไม่จบ รอสักครู่แล้วกดอีกครั้ง')
  await expect(result(one)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await go(two).click()
  await expect(two.locator('.move')).toContainText('ไม่มีทริปในเครื่องนี้ที่ต้องย้าย')
  await complete(one, min)
  await one.context().close()
})

for (const key of ['trips.moved', 'trips']) {
  test(`the storage is full when ${key} is written: every trip is still on the device, and trying again ends well`, async ({ browser }) => {
    const page = await start(browser, min), raw = JSON.stringify(THREE)
    await page.evaluate(`{ const set = Storage.prototype.setItem; window.room = false
      Storage.prototype.setItem = function (k, v) { if (!window.room && k === '${key}') throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v) } }`)
    await go(page).click()
    await expect(result(page)).toContainText('พื้นที่ในเครื่องเต็ม')
    expect(await stored(page)).toBe(raw)
    await page.evaluate('window.room = true')
    await pause(page)
    await button(page, 'ย้ายที่เหลือ').click()
    await go(page).click()
    await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 3 ทริป')
    await complete(page, min)
    expect(await listed(page)).toEqual([])
    await page.context().close()
  })
}

// ---------- interrupted
/** Lets the first trip through and holds the second. Gives what lets the second be stored and answered, and whatever would come after it. */
async function halfway(page: Page) {
  const held: Route[] = []
  let n = 0, hold = true
  await page.route(TRIPS, route => (route.request().method() === 'POST' && ++n > 1 && hold ? void held.push(route) : route.fallback()))
  const second = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/rest/v1/trips') && r.postDataJSON().source_id === 'b')
  await go(page).click()
  await second
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '1')
  await expect(page.locator('.move')).toContainText('1 จาก 3 ทริป')
  return async () => {
    hold = false
    for (const route of held) await route.fallback()
    await page.waitForTimeout(700)
    expect(n).toBe(2) // the third trip has not been sent
  }
}
async function goOn(page: Page, there = 1) {
  await expect(go(page)).toHaveText('ย้าย 3 ทริป')
  await go(page).click()
  await expect(result(page)).toContainText(`ย้ายขึ้นบัญชีแล้ว ${3 - there} ทริป`)
  await expect(result(page)).toContainText(`อยู่ในบัญชีก่อนแล้ว ${there} ทริป`)
  await complete(page, min)
}

test('leaving the screen or closing the page in the middle loses nothing, and the next time goes on from there', async ({ browser }) => {
  const page = await start(browser, min), raw = JSON.stringify(THREE)
  const release = await halfway(page)
  await button(page, 'ย้อนกลับ').click()
  await expect(page).toHaveURL('/')
  await release()
  expect(await titles(min)).toEqual(['ทริป a', 'ทริป b'])
  expect(await stored(page)).toBe(raw)
  await open(page, '/account/move')
  await goOn(page, 2)
  await page.context().close()
})

test('signing out in the middle stops it, and signing in again goes on', async ({ browser }) => {
  const page = await start(browser, min), raw = JSON.stringify(THREE)
  const release = await halfway(page)
  const tab = await page.context().newPage()
  await open(tab, '/account')
  await button(tab, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await release()
  expect(await titles(min)).toEqual(['ทริป a', 'ทริป b'])
  expect(await stored(page)).toBe(raw)
  await google(page, min)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await goOn(page, 2)
  await page.context().close()
})

test('somebody else signs in in the middle: nothing goes to them, and nothing is taken from the device', async ({ browser }) => {
  const other = await signUp('ต้น'), page = await start(browser, min), raw = JSON.stringify(THREE)
  const release = await halfway(page)
  const tab = await page.context().newPage()
  await tab.goto('/manifest.webmanifest')
  await tab.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(other.session))}; localStorage['account.user'] = '${other.id}'`)
  await expect(go(page)).toBeVisible() // of the other person now, who has to press for themself
  await release()
  expect(await titles(other)).toEqual([])
  expect(await titles(min)).toEqual(['ทริป a', 'ทริป b'])
  expect(await stored(page)).toBe(raw)
  await page.context().close()
})

test('the session ends in the middle: signing in leads back to the screen, and it goes on', async ({ browser }) => {
  const page = await start(browser, min)
  let n = 0
  await page.route(TRIPS, async route => {
    if (route.request().method() === 'POST' && ++n === 2) {
      await page.evaluate(`{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`)
      return route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' }, headers: { 'access-control-allow-origin': '*' } })
    }
    return route.fallback()
  })
  await go(page).click()
  await expect(page.locator('.sign-in')).toContainText('หมดเวลาเข้าสู่ระบบแล้ว')
  expect(await stored(page)).toBe(JSON.stringify(THREE))
  await google(page, min)
  await pause(page)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await goOn(page)
  await page.context().close()
})

test('the next person on the same phone is offered only what is still there', async ({ browser }) => {
  const other = await signUp('ต้น'), page = await start(browser, min, [...THREE, trip('bad', 'solo', { title: '' })])
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await pause(page)
  await button(page, 'ดูแผนที่').click()
  await pause(page)
  await expect(button(page, 'ย้ายขึ้นบัญชี')).toHaveCount(0) // said once already
  await button(page, 'บัญชีของ มิน').click()
  await expect(page.getByText('มี 1 ทริปอยู่ในเครื่องนี้')).toBeVisible()
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(page.locator('.groups b')).toHaveText([/^0 /, /^0 /, /^1 /]) // the one that could not go is on the map of the device
  const context = page.context()
  await page.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(other.session))}; localStorage['account.user'] = '${other.id}'`)
  await open(page)
  await expect(page.locator('.notices')).toContainText('มี 1 ทริปอยู่ในเครื่องนี้')
  expect(await page.locator('main').innerText()).not.toContain('ทริป a')
  expect(await titles(other)).toEqual([])
  await context.close()
})

test('the move screen without its code says so, and signing out is still possible', async ({ browser }) => {
  await put(min, 'มีอยู่')
  const page = await device(browser, min, { trips: JSON.stringify(THREE) })
  await open(page)
  await expect(page.getByText('มีอยู่').first()).toBeVisible()
  await page.route('**/assets/account*.js', route => route.abort())
  for (const path of ['/account', '/account/move']) {
    await open(page, path)
    await expect(button(page, 'ลองใหม่')).toBeVisible()
    await expect(button(page, 'ออกจากระบบ')).toBeVisible()
  }
  await page.unroute('**/assets/account*.js')
  await button(page, 'ลองใหม่').click()
  await expect(go(page)).toBeVisible()
  expect(await kept(page)).toContain('ทริป a')
  await page.context().close()
})
