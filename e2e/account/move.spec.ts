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
test('offered once on the map and always in the account, never by itself; moved, and nothing of it to be seen after signing out', async ({ browser }) => {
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
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  expect(await page.locator('main').innerText()).not.toMatch(/มิน|ทริป a/)
  await expect.poll(() => keys(page)).toEqual(['trips', 'trips.moved'])
  expect(complaints).toEqual([])
  await page.context().close()
})

test('trips from before one had to sign in: nothing of them shows until then, and after it they move', async ({ page }) => {
  await page.addInitScript(`localStorage.trips ??= ${JSON.stringify(JSON.stringify(THREE))}`)
  await google(page, min)
  for (const path of ['/', '/t/a', '/t/a/edit', '/p/TH-55']) {
    await open(page, path)
    await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
    expect(await page.content()).not.toMatch(/ทริป a|นิด/)
  }
  await open(page)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await button(page, 'ย้ายขึ้นบัญชี').click()
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  await complete(page, min)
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
  await expect(result(page).getByRole('listitem').filter({ hasText: 'ทริป b' })).toContainText('อยู่ในกลุ่ม ครอบครัว แล้ว แต่รายละเอียดไม่ตรงกัน')
  expect(await listed(page)).toEqual(JSON.parse(raw).slice(0, 2))
  expect(await ids(page, 'trips.moved')).toEqual(['c'])
  await expect(result(page).getByRole('listitem').filter({ hasText: 'ทริป a' })).toContainText('ไม่เห็นทริปนี้ในบัญชีหลังย้าย')
  await page.unroute(TRIPS)
  await pause(page)
  await button(page, 'ย้ายที่เหลือ').click()
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  expect(await ids(page)).toEqual(['b'])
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
  await expect(items).toHaveText([/ทริป edited.*รายละเอียดไม่ตรงกัน/, /เก่ากว่า.*รายละเอียดไม่ตรงกัน/, /ทริป hidden.*กลุ่มที่คุณออกมาแล้ว/])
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
    [trip('b7', 'solo', { start: '+010000-01' }), 'วันที่ไม่ถูกต้อง'], [trip('b8', 'solo', { note: 'a\0b' }), 'บันทึกมีตัวอักษรที่เสียอยู่'], [trip('b9', 'solo', { people: ['\ud800'] }), 'ชื่อคนมีตัวอักษรที่เสียอยู่'],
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
  await expect(result(page).getByRole('listitem')).toHaveText(/ทริป b.*กลุ่มที่เลือกไม่รับทริปนี้/)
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
  await expect(result(page)).toContainText('กลุ่ม แก๊งเพื่อน มีครบ 1,000 ทริปแล้ว อีก 4 ทริปยังอยู่ในเครื่องนี้')
  await expect(result(page).getByRole('listitem')).toHaveCount(0)
  expect(posts).toBe(4) // nothing more is sent to a full group
  expect(await ids(page)).toEqual(['n2', 'n3', 'n4', 'n5'])
  await pause(page)
  await button(page, 'เลือกกลุ่มอีกครั้ง').click()
  await expect(go(page)).toHaveText('ย้าย 4 ทริป')
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 4 ทริป')
  expect(await listed(page)).toEqual([])
  expect(await ids(page, 'trips.moved')).toEqual(['c', 'n0', 'n1', 'n2', 'n3', 'n4', 'n5'])
  await page.context().close()
})

test('the private group is full: it is named, and there is a way to go on once there is room', async ({ browser }) => {
  await call(min, 'POST', '/rest/v1/trips', Array.from({ length: 1000 }, (_, i) => ({ source_id: `old${i}`, group_id: min.home, created_by: min.id, title: 'เก่า', tile_id: 'TH-55', start_on: '2025-01-01', end_on: '2025-01-01', people: [], stops: [], note: '' })))
  const page = await start(browser, min, [trip('c', 'solo')])
  await go(page).click()
  await expect(result(page)).toContainText('กลุ่ม ส่วนตัว มีครบ 1,000 ทริปแล้ว อีก 1 ทริปยังอยู่ในเครื่องนี้')
  await expect(result(page)).toContainText('ลบทริปในกลุ่มนี้')
  await call(min, 'DELETE', '/rest/v1/trips?source_id=eq.old0')
  await pause(page)
  await button(page, 'ย้ายที่เหลือ').click()
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  await page.context().close()
})

test('a trip whose texts differ only in spaces that the form tidies counts as there; other content does not', async ({ browser }) => {
  const loose = trip('a', 'solo', { title: ' เดิน  ช้า ', people: ['ต้น ', 'นิด'], stops: [' ปัว'], note: 'ฝน\nตก\n ' }), other = trip('b', 'solo', { note: 'ฝน ตก' })
  await put(min, 'เดิน ช้า', { source_id: 'a', people: ['ต้น', 'นิด'], stops: ['ปัว'], note: 'ฝน\nตก' })
  await put(min, 'ทริป b', { source_id: 'b', people: ['นิด', 'ต้น'], stops: ['ปัว'], note: 'ฝน\nตก' })
  const page = await start(browser, min, [loose, other])
  await go(page).click()
  await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 1 ทริป')
  await expect(result(page).getByRole('listitem')).toHaveCount(1)
  await expect(result(page).getByRole('listitem')).toContainText('บันทึกในเครื่องนี้: ฝน ตก')
  await expect(result(page).getByRole('listitem').locator('small')).toHaveCount(2) // where it is, and the one field that differs
  expect(await ids(page)).toEqual(['b'])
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

// ---------- two people with one file
const join = async (owner: Person, group: string, who: Person) =>
  call(who, 'POST', '/rest/v1/rpc/join_group', { token: await call(owner, 'POST', '/rest/v1/rpc/create_invite', { group_id: group }) })
const card = (page: Page, name: string) => page.locator('.move li').filter({ hasText: name }).first()
const CHANGED = 'ยังไม่ได้ส่งทริป'

test('two people move one file: what the first one brought into their group is there for the second one too', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(friend, 'แก๊งเพื่อน', 'friends', min)
  const file = [trip('a'), trip('b'), trip('d', 'family'), trip('c', 'solo')]
  const first = await start(browser, friend, file)
  await go(first).click()
  await expect(result(first)).toContainText('ย้ายขึ้นบัญชีแล้ว 4 ทริป')

  // proposed: a new group. Nothing would go into it, so it is not made
  const page = await start(browser, min, [file[0], { ...file[1], note: 'ของมิน' }, file[2], file[3]])
  await expect(target(page, 'แก๊งเพื่อน')).toHaveValue('new')
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('1 ทริปอยู่ในบัญชีแล้ว และจะอยู่ที่เดิม: แก๊งเพื่อน 1 ทริป')
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 2 ทริป') // d: the friend keeps it in a group that is not seen; c: a copy of one's own
  await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 1 ทริป และยังอยู่ที่เดิม: แก๊งเพื่อน 1 ทริป')
  await expect(result(page).getByRole('listitem')).toHaveText(/ทริป b.*อยู่ในกลุ่ม แก๊งเพื่อน แล้ว แต่รายละเอียดไม่ตรงกัน/)
  expect((await groups(min)).map(g => g.name)).toEqual(['ส่วนตัว', 'แก๊งเพื่อน', 'ครอบครัว'])
  expect((await rows(min)).map(r => [r.source_id, r.created_by]).sort()).toEqual([['a', friend.id], ['b', friend.id], ['c', min.id], ['d', min.id]].sort())
  expect((await rows(min)).filter(r => r.group_id === gang)).toHaveLength(2)
  expect((await listed(page)).map(t => [t.id, t.note])).toEqual([['b', 'ของมิน']])
  expect(await ids(page, 'trips.moved')).toEqual(['a', 'c', 'd'])

  // as advised: a copy of one's own in the private group
  await expect(result(page)).toContainText('แล้วเลือก ส่วนตัว')
  await pause(page)
  await button(page, 'เลือกกลุ่มอีกครั้ง').click()
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  expect((await rows(min)).filter(r => r.source_id === 'b').map(r => [r.created_by, r.note]).sort()).toEqual([[friend.id, 'ฝน\nตก'], [min.id, 'ของมิน']].sort())
  expect(await listed(page)).toEqual([])
  await first.context().close()
  await page.context().close()
})

test('the same file into the shared group itself, by its trips and by the ids of an account backup; a private target asks for copies', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(friend, 'แก๊งดำน้ำ', 'sky', min), same = { group_id: gang, people: ['นิด', 'ต้น'], stops: ['ปัว'], note: 'ฝน\nตก' }
  await put(friend, 'ทริป a', { source_id: 'a', ...same })
  const other = await put(friend, 'ทริป x', { source_id: 'elsewhere', ...same })
  const file = [trip('a'), trip(other.id, 'friends', { title: 'ทริป x' }), trip('n')]
  let page = await start(browser, min, file)
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'แก๊งดำน้ำ' })
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 2 ทริป และยังอยู่ที่เดิม: แก๊งดำน้ำ 2 ทริป')
  expect(await titles(friend)).toEqual(['ทริป a', 'ทริป n', 'ทริป x'])
  await page.context().close()

  page = await start(browser, min, file.slice(0, 2).map(t => ({ ...t, group: 'solo' })))
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 2 ทริป')
  expect((await rows(min)).filter(r => r.group_id === min.home).map(r => r.title)).toEqual(['ทริป a', 'ทริป x'])
  await page.context().close()
})

// ---------- who will see them
test('somebody joins between showing and pressing: nothing is sent, the screen names them and asks again', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(min, 'แก๊งเพื่อน', 'friends')
  const page = await start(browser, min), posts: string[] = []
  page.on('request', r => { if (r.method() === 'POST' && r.url().startsWith(API)) posts.push(r.url()) })
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('ตอนนี้เห็นเฉพาะคุณ')
  await join(min, gang, friend)
  // the second tap of an impatient person: what is new has not been read yet
  await page.evaluate(`new MutationObserver((_, o) => {
    if (!document.querySelector('.move [role=alert]')) return
    o.disconnect()
    setTimeout(() => { document.querySelector('.move .primary').click(); window.tapped = true }, 100)
  }).observe(document.body, { subtree: true, childList: true })`)
  await go(page).click()
  await expect.poll(() => page.evaluate('window.tapped')).toBe(true)
  await page.waitForTimeout(500)
  await expect(alert(page)).toContainText(CHANGED)
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('คนที่จะเห็น: คุณ, ต้น')
  expect(posts).toEqual([])
  expect(await stored(page)).toBe(JSON.stringify(THREE))
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  expect(await titles(friend)).toEqual(['ทริป a'])
  await page.context().close()
})

test('a group of that kind made elsewhere meanwhile is used unasked only while nobody else sees it, and one that is gone is not', async ({ browser }) => {
  const friend = await signUp('ต้น'), gone = await share(friend, 'แก๊งดำน้ำ', 'sky', min)
  const page = await start(browser, min)
  await target(page, 'ครอบครัว').selectOption({ label: 'แก๊งดำน้ำ' })
  await share(min, 'แก๊งเพื่อน', 'friends', friend)
  await go(page).click()
  await expect(alert(page)).toContainText(CHANGED)
  await expect(target(page, 'แก๊งเพื่อน')).not.toHaveValue('new')
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('คนที่จะเห็น: คุณ, ต้น')
  expect(await rows(min)).toEqual([])
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })

  await call(friend, 'DELETE', `/rest/v1/groups?id=eq.${gone}`)
  await pause(page)
  await go(page).click()
  await expect(alert(page)).toContainText(CHANGED)
  await expect(target(page, 'ครอบครัว')).toHaveValue('new')
  expect(await rows(min)).toEqual([])

  const mine = await share(min, 'ครอบครัว', 'family') // by another device of this person
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  expect((await rows(min)).map(r => r.group_id)).toEqual([min.home, mine, min.home])
  await page.context().close()
})

test('somebody joins while a new group is being made, or after a move has stopped: the rest is not sent unasked', async ({ browser }) => {
  const friend = await signUp('ต้น')
  const page = await start(browser, min, [trip('a'), trip('b'), trip('c')])
  await page.route(`${API}/rest/v1/rpc/create_group`, async route => {
    const answer = await route.fetch()
    await join(min, (await answer.json()).id, friend)
    return route.fulfill({ response: answer })
  })
  await go(page).click()
  await expect(alert(page)).toContainText(CHANGED)
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('คนที่จะเห็น: คุณ, ต้น')
  expect(await rows(min)).toEqual([])

  const third = await signUp('นิด'), [, gang] = await groups(min)
  await page.route(TRIPS, route => (route.request().method() === 'POST' && route.request().postDataJSON().source_id === 'b' ? route.abort() : route.fallback()))
  await pause(page)
  await go(page).click()
  await expect(alert(page)).toContainText(OFFLINE)
  await page.unroute(TRIPS)
  await join(min, gang.id, third)
  await pause(page)
  await go(page).click()
  await expect(alert(page)).toContainText(CHANGED)
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('คนที่จะเห็น: คุณ, ต้น, นิด')
  expect(await titles(min)).toEqual(['ทริป a'])
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 2 ทริป')
  await page.context().close()
})

test('a stopped move and then another target: the screen names the group that holds what was sent', async ({ browser }) => {
  const friend = await signUp('ต้น')
  await share(min, 'แก๊งเพื่อน', 'friends', friend)
  const page = await start(browser, min, [trip('a'), trip('b'), trip('c')])
  await page.route(TRIPS, route => (route.request().method() === 'POST' && route.request().postDataJSON().source_id === 'c' ? route.abort() : route.fallback()))
  await go(page).click()
  await expect(alert(page)).toContainText(OFFLINE)
  await page.unroute(TRIPS)
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('2 ทริปอยู่ในบัญชีแล้ว และจะอยู่ที่เดิม: แก๊งเพื่อน 2 ทริป')
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 1 ทริป')
  await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 2 ทริป และยังอยู่ที่เดิม: แก๊งเพื่อน 2 ทริป')
  expect(await titles(friend)).toEqual(['ทริป a', 'ทริป b'])
  await page.context().close()
})

test('a stopped move whose rest cannot be looked at: with another target it asks before it goes on', async ({ browser }) => {
  const page = await start(browser, min, [trip('a'), trip('b'), trip('c')])
  let down = false
  await page.route(REST, route => {
    if (route.request().method() === 'POST' && route.request().url().includes('/trips') && route.request().postDataJSON().source_id === 'c') down = true
    return down ? route.abort() : route.fallback()
  })
  await go(page).click()
  await expect(alert(page)).toContainText(OFFLINE)
  await page.waitForTimeout(500)
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'ส่วนตัว' })
  await page.unroute(REST)
  await pause(page)
  await go(page).click()
  await expect(alert(page)).toContainText(CHANGED)
  await expect(card(page, 'แก๊งเพื่อน')).toContainText('2 ทริปอยู่ในบัญชีแล้ว และจะอยู่ที่เดิม: แก๊งเพื่อน 2 ทริป')
  expect(await titles(min)).toEqual(['ทริป a', 'ทริป b'])
  await page.context().close()
})

test('groups of one name can be told apart', async ({ browser }) => {
  const friend = await signUp('ต้น'), one = await share(min, 'ทะเล', 'sky')
  await share(min, 'ทะเล', 'sky')
  await share(friend, 'ทะเล', 'sky', min)
  await share(min, 'ภูเขา', 'sky')
  await put(min, 'เก่า', { group_id: one })
  const page = await start(browser, min), names = await target(page, 'แก๊งเพื่อน').getByRole('option').allTextContents()
  expect(names).toEqual(['สร้างกลุ่มใหม่ แก๊งเพื่อน', 'ส่วนตัว', 'ทะเล (เฉพาะคุณ, 1 ทริป)', 'ทะเล (เฉพาะคุณ, 0 ทริป)', 'ทะเล (คุณ, ต้น, 0 ทริป)', 'ภูเขา'])
  await page.context().close()
})

test('progress is said a few times, not at every trip, with a line to keep the page open', async ({ browser }) => {
  const page = await start(browser, min, Array.from({ length: 20 }, (_, i) => trip(`n${i}`, 'solo')))
  await page.evaluate(`{ const live = document.querySelector('.move [role=status]'); window.said = []
    new MutationObserver(() => said.at(-1) !== live.textContent && said.push(live.textContent)).observe(live, { childList: true, subtree: true, characterData: true }) }`)
  let told = false
  await page.route(TRIPS, async route => {
    if (route.request().method() === 'POST' && !told) told = await page.getByText('เปิดหน้านี้ไว้จนกว่าจะย้ายเสร็จ').isVisible()
    return route.fallback()
  })
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 20 ทริป')
  expect(told).toBe(true)
  expect((await page.evaluate<string[]>('said')).filter(Boolean)).toEqual(['เริ่มย้ายแล้ว', 'ย้ายแล้ว 25%', 'ย้ายแล้ว 50%', 'ย้ายแล้ว 75%', 'ย้ายแล้ว 100%'])
  await page.context().close()
})

// ---------- advice that is followed
const save = (page: Page) => button(page, 'บันทึกการแก้ไข')
test('other details in the account: the screen says which, the trip opens from there, and once they are equal it counts as moved', async ({ browser }) => {
  await put(min, 'ทริป a', { source_id: 'a', people: ['นิด', 'ต้น'], stops: ['ปัว'], note: 'เก่า' })
  const page = await start(browser, min, [trip('a', 'solo', { note: 'ใหม่' }), trip('b', 'solo')]), tab = await page.context().newPage()
  await open(tab)
  await page.route(TRIPS, async route => { // edited while it moves
    if (route.request().method() === 'POST') await tab.evaluate(`{ const t = JSON.parse(localStorage.trips); t[1].note = 'แก้ระหว่างย้าย'; localStorage.trips = JSON.stringify(t) }`)
    return route.fallback()
  })
  await go(page).click()
  await expect(result(page).getByRole('listitem')).toHaveText(/ทริป a.*บันทึกในเครื่องนี้: ใหม่/)
  await expect(result(page)).not.toContainText('ออกจากระบบ')
  await page.unroute(TRIPS)
  await tab.close()

  await pause(page)
  await button(page, 'ย้ายที่เหลือ').click()
  await pause(page)
  await go(page).click()
  const items = result(page).getByRole('listitem')
  await expect(items).toHaveText([/ทริป a.*บันทึกในเครื่องนี้: ใหม่/, /ทริป b.*บันทึกในเครื่องนี้: แก้ระหว่างย้าย/])
  for (const [title, note] of [['ทริป a', 'ใหม่'], ['ทริป b', 'แก้ระหว่างย้าย']]) {
    await pause(page)
    await items.filter({ hasText: title }).getByRole('link', { name: 'เปิดทริปในบัญชี' }).click()
    await expect(heading(page)).toHaveText(title)
    await button(page, 'ตัวเลือกของทริป').click()
    await button(page, 'แก้ไข').click()
    await page.getByLabel('บันทึก', { exact: true }).fill(note)
    await pause(page)
    await save(page).click()
    await expect(heading(page)).toHaveText(title)
    await open(page, '/account/move')
    await go(page).click()
    await expect(result(page)).toContainText('อยู่ในบัญชีก่อนแล้ว 1 ทริป และยังอยู่ที่เดิม: ส่วนตัว 1 ทริป')
  }
  expect(await listed(page)).toEqual([])
  expect(await rows(min)).toHaveLength(2)
  await page.context().close()
})

test('put out of the group in the middle: another group can be chosen, and takes the rest', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(friend, 'แก๊งดำน้ำ', 'sky', min), page = await start(browser, min, [trip('a'), trip('b'), trip('c')])
  await target(page, 'แก๊งเพื่อน').selectOption({ label: 'แก๊งดำน้ำ' })
  await page.route(TRIPS, async route => {
    if (route.request().method() === 'POST' && route.request().postDataJSON().source_id === 'b') await call(friend, 'POST', '/rest/v1/rpc/remove_member', { group_id: gang, user_id: min.id })
    return route.fallback()
  })
  await go(page).click()
  const items = result(page).getByRole('listitem')
  await expect(items).toHaveText([/ทริป b.*กลุ่มที่เลือกไม่รับทริปนี้/, /ทริป c.*กลุ่มที่เลือกไม่รับทริปนี้/, /ทริป a/])
  expect(await ids(page)).toEqual(['a', 'b', 'c'])
  await page.unroute(TRIPS)
  await pause(page)
  await button(page, 'เลือกกลุ่มอีกครั้ง').click()
  await expect(target(page, 'แก๊งเพื่อน')).toHaveValue('new')
  await pause(page)
  await go(page).click()
  await expect(result(page)).toContainText('ย้ายขึ้นบัญชีแล้ว 2 ทริป')
  // a is in the group that was left: nothing can be done about it here, and nothing is advised
  await expect(items).toHaveText(/ทริป a.*กลุ่มที่คุณออกมาแล้ว/)
  await expect(result(page)).toContainText('ยังอยู่ในเครื่องนี้ครบ')
  await expect(result(page)).not.toContainText('ออกจากระบบ')
  await expect(button(page, 'เลือกกลุ่มอีกครั้ง')).toHaveCount(0)
  expect(await ids(page)).toEqual(['a'])
  await page.context().close()
})

test('what the database refuses is said to be safe, and stays over a sign-out', async ({ browser }) => {
  const long = 'x'.repeat(101), page = await start(browser, min, [trip('a', 'solo', { note: 'เสีย\0' }), trip(long, 'solo', { title: 'รหัสยาว' })])
  await go(page).click()
  await expect(result(page).getByRole('listitem')).toHaveText([/ทริป a.*บันทึกมีตัวอักษรที่เสียอยู่/, /รหัสยาว.*รหัสของทริปใช้กับบัญชีไม่ได้/])
  await expect(result(page)).toContainText('ให้เพิ่มเป็นทริปใหม่')
  await expect(result(page)).not.toContainText('ออกจากระบบ')
  await expect(result(page)).toContainText('ยังอยู่ในเครื่องนี้ครบ')
  await pause(page)
  await button(page, 'ดูแผนที่').click()
  await pause(page)
  await button(page, 'บัญชีของ มิน').click()
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await google(page, min)
  await open(page, '/account/move')
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(go(page)).toHaveText('ย้าย 2 ทริป')
  expect(await ids(page)).toEqual(['a', long])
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
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  expect(await ids(page)).toEqual(['bad'])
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
