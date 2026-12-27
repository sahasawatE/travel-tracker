import { readFile } from 'node:fs/promises'
import { type Browser, expect, type Page, type Route, test } from '@playwright/test'
import { map } from '../helpers.ts'
import { API, button, call, device, front, google, heading, kept, keys, open, pause, type Person, put, row, share, signUp, titles, to } from './people.ts'

const TRIPS = `${API}/rest/v1/trips?**`
const title = (page: Page) => page.getByLabel('ชื่อทริป')
const failure = (page: Page) => page.locator('.save').getByRole('alert')
const said = (page: Page) => page.locator('main > [role=status]')
const saveNew = (page: Page) => button(page, 'วางหมุด')
const saveEdit = (page: Page) => button(page, 'บันทึกการแก้ไข')
/** The label: a lock lies over the button of a private group. */
const choose = (page: Page, group: string) => page.locator('.group-cards label').filter({ hasText: group }).click()
const count = (page: Page, trips: number) => expect(page.locator('.groups b').first()).toHaveText(new RegExp(`^${trips} `))
const EXPIRE = `{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`
/** Out of date, but the server would renew it. */
const STALE = `{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1 }) }`
const TOKEN = `${API}/auth/v1/token?**`
const EARLIER = 'ยังไม่ได้บันทึกทริปนี้ ทริปก่อนหน้าบันทึกไว้แล้ว กดอีกครั้งถ้าเป็นคนละทริป ถ้าเป็นทริปเดิม เปิดทริปนั้นแล้วแก้ไข'
const DEVICE = JSON.stringify([{ id: 'd1', title: 'ทริปในเครื่อง', tileId: 'TH-10', group: 'family', start: '2024-01-01', end: '2024-01-02', people: [], stops: [], note: '' }])

async function fill(page: Page, name: string) {
  await title(page).fill(name)
  await page.getByLabel('วันไป').fill('2025-03-01')
}
async function add(page: Page, name: string, tile = 'TH-55') {
  await open(page, `/add/${tile}`)
  await expect(page.getByRole('radio').first()).toBeVisible()
  await fill(page, name)
}
/** Lets the server do what is asked and loses its answer. */
async function loseAnswers(page: Page, method: string, after = 0) {
  const lose = async (route: Route) => {
    if (route.request().method() !== method) return route.fallback()
    await route.fetch()
    await new Promise(done => setTimeout(done, after))
    await route.abort('connectionreset')
  }
  await page.route(TRIPS, lose)
  return () => page.unroute(TRIPS, lose)
}
const answer = (page: Page, method: string, status: number, code: string) => page.route(TRIPS, route =>
  route.request().method() === method ? route.fulfill({ status, json: { code, message: 'x' }, headers: { 'access-control-allow-origin': '*' } }) : route.fallback())
/** Renewals and sign-ins get no answer until told. Not by unroute, which would let the held ones go on. */
async function silence(page: Page, url = TOKEN) {
  let silent = true
  await page.route(url, route => (silent ? undefined : route.fallback()))
  return () => { silent = false }
}
/** Holds the answers to reading trips back until told. */
async function hold(page: Page, url = TRIPS, method = 'GET') {
  let release = () => {}
  const gate = new Promise<void>(open => { release = open }), asked = page.waitForRequest(r => r.method() === method && r.url().startsWith(url.replace('**', '')))
  await page.route(url, async route => {
    if (route.request().method() !== method) return route.fallback()
    const response = await route.fetch()
    await gate
    await route.fulfill({ response }).catch(() => {}) // the page may be gone
  })
  return { release, asked }
}

let min: Person
test.beforeEach(async () => {
  min = await signUp('มิน')
})

// ---------- signing in and out
test('a real sign-in leads back to the page, shows the account, leaves the trips of the device alone, and out again', async ({ page }) => {
  const complaints: string[] = []
  page.on('console', m => ['error', 'warning'].includes(m.type()) && complaints.push(m.text()))
  await put(min, 'ทริปในบัญชี')
  await page.goto('/')
  await page.evaluate(`localStorage.trips = ${JSON.stringify(DEVICE)}`)
  await open(page, '/p/TH-55')
  const codes = await google(page, min)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page.getByRole('link', { name: /ทริปในบัญชี/ })).toBeVisible()
  await expect(page).toHaveURL('/p/TH-55') // and no code in it
  expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)

  await open(page)
  await expect(page.getByText('ทริปในเครื่อง')).toHaveCount(0)
  const told = page.getByText('มี 1 ทริปอยู่ในเครื่องนี้ ยังไม่ได้ย้ายขึ้นบัญชี')
  await expect(told).toBeVisible()
  await page.locator('.notices').getByRole('button', { name: 'ปิด' }).click()
  await expect(told).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible()
  await expect(told).toHaveCount(0)

  await pause(page)
  await button(page, 'บัญชีของ มิน').click()
  await expect(heading(page)).toHaveText('บัญชี')
  await expect(told).toBeVisible() // here always
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect(page).toHaveURL('/')
  await expect.poll(() => keys(page)).toEqual(['trips'])
  expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)
  expect(await kept(page)).not.toContain('ทริปในบัญชี')
  expect(complaints).toEqual([])

  await open(page, `/?code=${codes[0]}`) // the same code once more
  await expect(page.locator('.sign-in').getByRole('alert')).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')
  expect(await keys(page)).toEqual(['trips'])
})

test('a code that belongs to another browser signs nobody in, and does not end a session', async ({ browser, page }) => {
  const other = await signUp('คนอื่น')
  await google(page, other)
  await open(page, '/account')
  await page.addInitScript(`localStorage['account.session-code-verifier'] &&= JSON.stringify('another')`)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page.locator('.sign-in').getByRole('alert')).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')

  const mine = await device(browser, min)
  await open(mine, '/?code=5f0a')
  await expect(button(mine, 'บัญชีของ มิน')).toBeVisible()
  await expect(mine).toHaveURL('/')
  await mine.context().close()
})

test('signing out in one tab signs the other out, with no trip left on it, and late answers are dropped', async ({ browser }) => {
  const trip = await put(min, 'ทริปลับ')
  const one = await device(browser, min, { trips: DEVICE }), two = await one.context().newPage()
  await open(one)
  await open(two, `/t/${trip.id}`)
  await expect(heading(two)).toHaveText('ทริปลับ')
  await button(one, 'บัญชีของ มิน').click()
  const held = await hold(two)
  await front(two)
  await held.asked
  await pause(one)
  await button(one, 'ออกจากระบบ').click()
  await expect(button(one, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect(button(two, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect(two).toHaveTitle('เข้าสู่ระบบ · Trip Tracker')
  held.release()
  await two.waitForTimeout(500)
  await expect(button(two, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect(two.getByText('ทริปลับ')).toHaveCount(0)
  for (const page of [one, two]) expect(await kept(page)).not.toContain('ทริปลับ')
  await expect.poll(() => keys(two)).toEqual(['trips'])
  await one.context().close()
})

test('signing out works without a connection and while the answer to a save is on its way', async ({ browser }) => {
  const page = await device(browser, min, { trips: DEVICE })
  await add(page, 'ช้าไป')
  const held = await hold(page, TRIPS, 'POST')
  await saveNew(page).click()
  await held.asked
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/account'); dispatchEvent(new PopStateEvent('popstate'))`)
  await page.route(`${API}/auth/**`, route => route.abort())
  await pause(page) // the button lies where the one to save was
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/add/TH-55'); dispatchEvent(new PopStateEvent('popstate'))`) // the same form
  await expect(title(page)).toHaveCount(0)
  held.release()
  await page.waitForTimeout(700)
  await expect(page).toHaveURL('/add/TH-55') // the late answer leads nowhere
  await expect(said(page)).toHaveText('')
  await expect(title(page)).toHaveCount(0)
  await expect.poll(() => keys(page)).toEqual(['trips'])
  expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)
  await page.context().close()
})

test('another person on the same phone finds nothing of the first', async ({ browser }) => {
  const other = await signUp('ต้น')
  await put(min, 'ของมินเท่านั้น')
  await put(other, 'ของต้น')
  const page = await device(browser, min)
  await add(page, 'ร่างของมิน')
  await page.evaluate(EXPIRE)
  await saveNew(page).click()
  await expect(failure(page)).toContainText('เข้าสู่ระบบอีกครั้ง')
  await google(page, other)
  await page.locator('.save').getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click()
  await pause(page)
  const { release } = await hold(page) // nothing of the first may show while the second one's trips load
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page).toHaveURL('/add/TH-55')
  await expect(page.locator('.save')).toBeVisible()
  await expect(title(page)).toHaveValue('')
  expect(await page.content()).not.toContain('ของมินเท่านั้น')
  release()
  await open(page)
  await expect(page.getByText('ของต้น').first()).toBeVisible()
  await expect(page.getByText('มิน')).toHaveCount(0)
  for (const mine of ['ของมินเท่านั้น', 'ร่างของมิน', min.id]) expect(await kept(page)).not.toContain(mine)
  await page.context().close()
})

test('a second tab follows when someone else signs in, and does not write into the wrong account', async ({ browser }) => {
  const other = await signUp('ต้น')
  await put(min, 'ของมินเท่านั้น')
  const one = await device(browser, min), two = await one.context().newPage()
  await add(one, 'ร่างของมิน')
  await open(two)
  await two.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(other.session))}`) // a moment before the first tab hears of it
  await saveNew(one).click()
  await expect(failure(one)).toContainText('เข้าสู่ระบบอีกครั้ง')
  expect(await titles(other)).toEqual([])
  await two.evaluate(`localStorage['account.user'] = '${other.id}'`)
  await expect(title(one)).toHaveValue('')
  await open(one)
  await expect(button(one, 'บัญชีของ ต้น')).toBeVisible()
  expect(await kept(one)).not.toContain('ของมินเท่านั้น')
  await one.context().close()
})

test('an expired session asks to sign in, keeps the form over the way to Google, and then saves', async ({ browser }) => {
  await put(min, 'เดิม')
  const page = await device(browser, min)
  await add(page, 'พิมพ์นานมาก')
  await page.getByLabel('บันทึก', { exact: true }).fill('ยาวๆ')
  await page.evaluate(EXPIRE)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText('ยังไม่ได้บันทึก ต้องเข้าสู่ระบบอีกครั้งก่อน สิ่งที่พิมพ์ไว้จะยังอยู่')
  await expect(title(page)).toHaveValue('พิมพ์นานมาก')
  await google(page, min)
  await page.locator('.save').getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click()
  await pause(page)
  await expect(page.locator('.sign-in')).toContainText('หมดเวลาเข้าสู่ระบบแล้ว')
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page).toHaveURL('/add/TH-55')
  await expect(title(page)).toHaveValue('พิมพ์นานมาก')
  await expect(page.getByLabel('บันทึก', { exact: true })).toHaveValue('ยาวๆ')
  await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked()
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป พิมพ์นานมาก ที่น่านแล้ว')
  expect((await titles(min)).sort()).toEqual(['พิมพ์นานมาก', 'เดิม'].sort())
  expect(await page.evaluate('sessionStorage.length')).toBe(0)
  await page.context().close()
})

test('whose session has expired sees the last copy, is told, and can sign out', async ({ browser }) => {
  await put(min, 'ฉบับล่าสุด')
  const page = await device(browser, min)
  await open(page)
  await expect(page.getByText('ฉบับล่าสุด').first()).toBeVisible()
  await page.evaluate(EXPIRE)
  await front(page)
  await expect(page.locator('.notices')).toContainText('หมดเวลาเข้าสู่ระบบแล้ว')
  await expect(page.getByText('ฉบับล่าสุด').first()).toBeVisible()
  await button(page, 'เข้าสู่ระบบอีกครั้ง').click()
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect.poll(() => keys(page)).toEqual([])
  await page.context().close()
})

test('coming back from Google leaves only what is needed, and an answer that is too late leaves nothing', async ({ page }) => {
  await page.clock.install()
  await google(page, min)
  await open(page, '/account')
  const answers = await silence(page)
  const sent = page.waitForRequest(/grant_type=pkce/)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await sent
  await page.clock.runFor(16_000)
  await expect(page.locator('.sign-in').getByRole('alert')).toHaveText('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง')
  expect(await keys(page)).toEqual([])
  answers()
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible()
  await expect.poll(() => keys(page)).toEqual(['account.book', 'account.session', 'account.user'])
})

test('a sign-in that ends after its time leaves no session of somebody else', async ({ browser }) => {
  const friend = await signUp('ต้น'), page = await device(browser, min)
  await page.clock.install()
  await open(page, '/')
  const session = await page.evaluate<string>(`localStorage['account.session']`)
  await page.evaluate(`delete localStorage['account.session']`)
  await front(page)
  await page.locator('#sign-in').click()
  await google(page, friend)
  // the session is there again, out of date: the new one has to wait for its renewal, whose first try gets no answer
  await page.addInitScript(`if (location.search.includes('code=')) localStorage['account.session'] = JSON.stringify({ ...${session}, expires_at: 1 })`)
  const renew = await silence(page, `${API}/auth/v1/token?grant_type=refresh_token`), held = await hold(page, `${API}/auth/v1/token?grant_type=pkce**`, 'POST')
  await pause(page)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page.getByText('กำลังโหลดทริปในบัญชี').first()).toBeVisible()
  await expect.poll(() => page.evaluate(`localStorage['account.session']`)).toContain('"expires_at":1,')
  await page.waitForTimeout(300)
  renew()
  await page.clock.runFor(9000)
  await held.asked
  await page.clock.runFor(6500) // the time is up
  const out = page.waitForResponse(/logout/)
  held.release()
  await out
  await expect.poll(() => kept(page)).not.toContain(friend.id)
  expect(await page.evaluate(`localStorage['account.user']`)).toBe(min.id)
  await page.context().close()
})

// ---------- trips
test('two devices see the same trips: added, edited, moved to another group, deleted', async ({ browser }) => {
  const gang = await share(min, 'แก๊งดำน้ำ', 'sky')
  const one = await device(browser, min), two = await device(browser, min)
  await open(two)
  await add(one, 'ปัวหน้าหนาว')
  await choose(one, 'แก๊งดำน้ำ')
  await saveNew(one).click()
  await expect(one).toHaveURL('/')
  await expect(said(one)).toHaveText('วางทริป ปัวหน้าหนาว ที่น่านแล้ว')
  await front(two)
  await expect(two.getByText('ปัวหน้าหนาว').first()).toBeVisible()
  expect((await call(min, 'GET', '/rest/v1/trips?select=title,group_id,tile_id,start_on,end_on')))
    .toEqual([{ title: 'ปัวหน้าหนาว', group_id: gang, tile_id: 'TH-55', start_on: '2025-03-01', end_on: '2025-03-01' }])

  await two.getByRole('link', { name: /ปัวหน้าหนาว/ }).first().click()
  await button(two, 'ตัวเลือกของทริป').click()
  await button(two, 'แก้ไข').click()
  await title(two).fill('ปัวหน้าฝน')
  await choose(two, 'ส่วนตัว')
  await pause(two)
  await saveEdit(two).click()
  await expect(heading(two)).toHaveText('ปัวหน้าฝน')
  await expect(two.locator('.badge')).toHaveText('ส่วนตัว')
  await front(one)
  await expect(one.getByText('ปัวหน้าฝน').first()).toBeVisible()
  await button(two, 'ตัวเลือกของทริป').click()
  await button(two, 'ลบทริป').click()
  await two.locator('.question').getByRole('button', { name: 'ลบ', exact: true }).click()
  await expect(said(two)).toHaveText('ลบทริป ปัวหน้าฝน แล้ว')
  await expect(two).toHaveURL('/')
  await front(one)
  await expect(one.getByText('ปัวหน้าฝน')).toHaveCount(0)
  expect(await titles(min)).toEqual([])
  await one.context().close()
  await two.context().close()
})

test('the answer to a save is lost: pressing again makes one trip', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'หายไประหว่างทาง')
  let found = await loseAnswers(page, 'POST')
  await saveNew(page).click()
  await expect(failure(page)).toHaveText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง ทริปจะไม่ซ้ำ ถ้าเน็ตหลุดไปนาน อาจต้องรอถึงหนึ่งนาที')
  await expect(title(page)).toHaveValue('หายไประหว่างทาง')
  expect(await titles(min)).toEqual(['หายไประหว่างทาง'])
  await found()
  const read = page.waitForResponse(r => r.url().includes('/rest/v1/trips?') && r.request().method() === 'GET')
  await front(page)
  await (await read).finished()
  await page.waitForTimeout(300)
  await expect(title(page)).toHaveValue('หายไประหว่างทาง') // the open form is not emptied beside its message
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป หายไประหว่างทาง ที่น่านแล้ว')
  expect(await titles(min)).toEqual(['หายไประหว่างทาง'])
  await page.context().close()
})

// ---------- a trip whose answer was lost: see Sent in src/useTrips.ts
/** Saves a trip whose answer is lost although it was stored. */
async function lost(page: Page, name: string) {
  const found = await loseAnswers(page, 'POST')
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  expect(await titles(min)).toContain(name)
  await found()
}
/** Another trip is refused once, in words, and then stored beside the first. */
async function second(page: Page, first: string, other: string) {
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText(EARLIER)
  await expect(title(page)).toHaveValue(other)
  expect(await titles(min)).toEqual([first])
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toContainText(`วางทริป ${other} `)
  expect((await titles(min)).sort()).toEqual([first, other].sort())
}
const groupOf = async (name: string) => (await call(min, 'GET', '/rest/v1/trips?select=title,group_id')).find((t: { title: string }) => t.title === name).group_id

test('answer lost, then back and another province: another trip does not take the place of the first', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page, '/')
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible()
  await button(page, 'เพิ่มทริปแรก').click()
  const place = async (name: string) => {
    await page.getByRole('searchbox').fill(name)
    await page.keyboard.press('Enter')
    await pause(page)
    await button(page, 'ใช้จังหวัดนี้').click()
  }
  await place('น่าน')
  await fill(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await page.goBack()
  await place('เลย')
  await expect(title(page)).toHaveValue('หนึ่ง')
  await fill(page, 'สอง')
  await second(page, 'หนึ่ง', 'สอง')
  await page.context().close()
})

test('answer lost, then another title in the same form: the first trip stays as it was stored', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await front(page) // it has been read by now, and what is typed is still another trip
  await title(page).fill('สอง')
  await second(page, 'หนึ่ง', 'สอง')
  await page.context().close()
})

test('answer lost, then another group: the first trip does not move, and the choice is not lost', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'sky'), page = await device(browser, min)
  await add(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await choose(page, 'แก๊ง')
  await page.locator('header').getByRole('button').last().click()
  await front(page)
  await expect(page.getByRole('link', { name: /หนึ่ง/ }).first()).toBeVisible() // it has been read by now
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/add/TH-55'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(title(page)).toHaveValue('หนึ่ง')
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toBeChecked()
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText(EARLIER)
  expect(await groupOf('หนึ่ง')).toBe(min.home)
  await title(page).fill('สอง')
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toContainText('วางทริป สอง ')
  expect(await groupOf('สอง')).toBe(gang)
  expect(await groupOf('หนึ่ง')).toBe(min.home)
  await page.context().close()
})

test('answer lost, then removed from the group: later trips can be saved', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(friend, 'แก๊ง', 'sky', min), page = await device(browser, min)
  await add(page, 'หนึ่ง')
  await choose(page, 'แก๊ง')
  await lost(page, 'หนึ่ง')
  await call(friend, 'POST', '/rest/v1/rpc/remove_member', { group_id: gang, user_id: min.id })
  await saveNew(page).click()
  await expect(failure(page)).toContainText('บัญชีนี้ไม่มีสิทธิ์บันทึก')
  await expect(page.getByText('กลุ่มที่เลือกไว้ไม่มีแล้ว เลือกกลุ่มใหม่')).toBeVisible()
  await choose(page, 'ส่วนตัว')
  await title(page).fill('สอง')
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText(EARLIER)
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toContainText('วางทริป สอง ')
  expect(await titles(min)).toEqual(['สอง'])
  expect(await titles(friend)).toEqual(['หนึ่ง'])
  await add(page, 'สาม')
  await saveNew(page).click()
  await expect(said(page)).toContainText('วางทริป สาม ')
  await page.context().close()
})

test('answer lost and nothing can be read: the second press still stores the other trip', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await page.locator('header').getByRole('button').last().click()
  await pause(page)
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/add/TH-10'); dispatchEvent(new PopStateEvent('popstate'))`)
  // the book is read by group and id, a trip that was sent by its own: only the book fails
  await page.route(url => url.pathname === '/rest/v1/groups', route => route.abort())
  await fill(page, 'สอง')
  await second(page, 'หนึ่ง', 'สอง')
  await page.context().close()
})

test('answer lost, then the session ends: signing in and pressing again makes one trip', async ({ browser }) => {
  const page = await device(browser, min)
  await google(page, min)
  await add(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await page.evaluate(`delete localStorage['account.session']`)
  await saveNew(page).click()
  await button(page, 'เข้าสู่ระบบอีกครั้ง').click()
  await pause(page)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page).toHaveURL('/add/TH-55')
  await expect(page.locator('.unsaved').or(saveNew(page)).first()).toBeVisible()
  await page.waitForTimeout(800)
  if (await title(page).inputValue()) {
    await saveNew(page).click()
    await expect(said(page)).toContainText('วางทริป หนึ่ง ')
  } else await expect(page.locator('.unsaved')).toContainText('ทริป หนึ่ง บันทึกแล้ว')
  expect(await titles(min)).toEqual(['หนึ่ง'])
  await page.context().close()
})

test('a double tap across the refusal stores no second trip', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'หนึ่ง')
  await lost(page, 'หนึ่ง')
  await title(page).fill('สอง')
  await page.evaluate(`new MutationObserver((_, o) => {
    if (!document.querySelector('.save [role=alert]')?.textContent.includes('ทริปก่อนหน้าบันทึกไว้แล้ว')) return
    o.disconnect()
    setTimeout(() => document.querySelector('.save .primary').click(), 100)
  }).observe(document.body, { subtree: true, childList: true, characterData: true })`)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText(EARLIER)
  await page.waitForTimeout(600)
  await expect(failure(page)).toHaveText(EARLIER)
  await expect(saveNew(page)).toBeEnabled()
  expect(await titles(min)).toEqual(['หนึ่ง'])
  await saveNew(page).click()
  await expect(said(page)).toContainText('วางทริป สอง ')
  await page.context().close()
})

test('answer lost, refused, then the stored trip corrected as told: the add form offers it no more, or says that it is stored', async ({ browser }) => {
  for (const [correction, same] of [['หนึ่ง แก้แล้ว', true], ['แก้เป็นอย่างอื่น', false]] as const) {
    const who = await signUp('มิน'), page = await device(browser, who)
    const jump = (path: string) => page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)
    await add(page, 'หนึ่ง')
    const found = await loseAnswers(page, 'POST')
    await saveNew(page).click()
    await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
    await found()
    await title(page).fill('หนึ่ง แก้แล้ว')
    await saveNew(page).click()
    await expect(failure(page)).toHaveText(EARLIER)
    const [{ id }] = await call(who, 'GET', '/rest/v1/trips?select=id')
    await jump(`/t/${id}/edit`)
    await title(page).fill(correction)
    await pause(page)
    await saveEdit(page).click()
    await expect(heading(page)).toHaveText(correction)
    await jump('/add/TH-55')
    await expect(title(page)).toHaveValue(same ? '' : 'หนึ่ง แก้แล้ว') // nothing typed is thrown away unless it is stored
    await expect(page.locator('.unsaved')).toContainText(`ทริป ${correction} บันทึกแล้ว`)
    if (!same) await expect(page.locator('.unsaved')).toContainText('วางหมุดอีกครั้งเฉพาะถ้าเป็นคนละทริป')
    expect(await titles(who)).toEqual([correction])
    await page.context().close()
  }
})

for (const [status, code] of [[409, 'group_full'], [403, '42501'], [400, '23514'], [540, '']] as const) {
  test(`not stored, answered with ${status} ${code}: the next press stores what is typed by then, once`, async ({ browser }) => {
    await share(min, 'แก๊ง', 'sky')
    const page = await device(browser, min)
    await add(page, 'หนึ่ง')
    await answer(page, 'POST', status, code)
    await saveNew(page).click()
    await expect(failure(page)).toBeVisible()
    await page.unroute(TRIPS)
    await choose(page, 'แก๊ง')
    await title(page).fill('แก้แล้ว')
    await pause(page)
    await saveNew(page).click()
    await expect(said(page)).toContainText('วางทริป แก้แล้ว ')
    expect(await titles(min)).toEqual(['แก้แล้ว'])
    await page.context().close()
  })
}

test('the time is up, but the trip arrives later: pressing again makes one trip', async ({ browser }) => {
  const page = await device(browser, min)
  await page.clock.install()
  await add(page, 'หนึ่ง')
  let arrive = () => {}
  const gate = new Promise<void>(open => { arrive = open })
  let arrived = Promise.resolve<unknown>(undefined)
  const slow = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    const request = route.request()
    arrived = gate.then(() => page.request.fetch(request.url(), { method: 'POST', headers: request.headers(), data: request.postData()! }))
  }
  await page.route(TRIPS, slow)
  await saveNew(page).click()
  await expect(button(page, 'กำลังบันทึก…')).toBeVisible()
  await page.waitForTimeout(300)
  await page.clock.fastForward(15_500)
  await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  await page.unroute(TRIPS, slow)
  arrive()
  await arrived
  expect(await titles(min)).toEqual(['หนึ่ง'])
  await saveNew(page).click()
  await expect(said(page)).toContainText('วางทริป หนึ่ง ')
  expect(await titles(min)).toEqual(['หนึ่ง'])
  await page.context().close()
})

test('the answer is lost and the form left: the same trip stays one, another trip does not overwrite it', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'หนึ่ง')
  let found = await loseAnswers(page, 'POST')
  await saveNew(page).click()
  await expect(failure(page)).toBeVisible()
  await page.locator('header').getByRole('button').last().click()
  await expect(page).toHaveURL('/')
  await found()
  await pause(page)
  await button(page, 'เพิ่มทริปแรก').click()
  await page.getByRole('searchbox').fill('น่าน')
  await page.keyboard.press('Enter')
  await pause(page)
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(title(page)).toHaveValue('หนึ่ง')
  await fill(page, 'สอง')
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toHaveText(EARLIER)
  await expect(page.locator('.unsaved')).toContainText('ทริป หนึ่ง บันทึกแล้ว')
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป สอง ที่น่านแล้ว')
  expect((await titles(min)).sort()).toEqual(['สอง', 'หนึ่ง'].sort())

  await pause(page) // once the account shows that it had arrived, the form is empty again
  await add(page, 'สาม')
  found = await loseAnswers(page, 'POST')
  await saveNew(page).click()
  await expect(failure(page)).toBeVisible()
  await found()
  await page.locator('header').getByRole('button').last().click()
  await front(page)
  await expect(page.getByText('สาม').first()).toBeVisible()
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/add/TH-55'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(title(page)).toHaveValue('')
  await page.context().close()
})

test('the answer to an edit or a deletion is lost: pressing again finishes it', async ({ browser }) => {
  const trip = await put(min, 'ก่อน')
  const page = await device(browser, min)
  await open(page, `/t/${trip.id}/edit`)
  await title(page).fill('กลาง')
  let found = await loseAnswers(page, 'PATCH')
  await saveEdit(page).click()
  await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  expect(await titles(min)).toEqual(['กลาง'])
  await found()
  await title(page).fill('หลัง')
  await saveEdit(page).click()
  await expect(heading(page)).toHaveText('หลัง')
  expect(await titles(min)).toEqual(['หลัง'])

  found = await loseAnswers(page, 'DELETE')
  await button(page, 'ตัวเลือกของทริป').click()
  await button(page, 'ลบทริป').click()
  const question = page.locator('.question'), del = question.getByRole('button', { name: 'ลบ', exact: true })
  await del.click()
  await expect(question.getByRole('alert')).toHaveText('ยังไม่รู้ว่าลบแล้วหรือไม่ ตรวจอินเทอร์เน็ตแล้วลองลบอีกครั้ง ถ้าเน็ตหลุดไปนาน อาจต้องรอถึงหนึ่งนาที')
  await found()
  await button(page, 'ยกเลิก').click()
  await button(page, 'ตัวเลือกของทริป').click()
  await button(page, 'ลบทริป').click()
  await del.click()
  await expect(said(page)).toHaveText('ลบทริป หลัง แล้ว')
  await page.context().close()
})

test('two people edit one trip: the second is told, nothing is overwritten, and the latest is there to edit', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(min, 'แก๊ง', 'friends', friend)
  const trip = await put(friend, 'เดิม', { group_id: gang })
  const one = await device(browser, min), two = await device(browser, friend)
  for (const page of [one, two]) {
    await open(page, `/t/${trip.id}`)
    await button(page, 'ตัวเลือกของทริป').click()
    await button(page, 'แก้ไข').click()
    await expect(title(page)).toHaveValue('เดิม')
    await pause(page)
  }
  await title(one).fill('ของมิน')
  await saveEdit(one).click()
  await expect(heading(one)).toHaveText('ของมิน')
  await title(two).fill('ของต้น')
  await front(two) // having seen the news in the background is no permission to overwrite it
  await saveEdit(two).click()
  await expect(failure(two)).toHaveText('บันทึกไม่ได้ ทริปนี้ถูกแก้ไขจากที่อื่นแล้ว คัดลอกสิ่งที่พิมพ์ไว้ แล้วย้อนกลับไปแก้ไขจากฉบับล่าสุด')
  await expect(title(two)).toHaveValue('ของต้น')
  expect(await titles(min)).toEqual(['ของมิน'])
  await two.locator('header').getByRole('button').last().click()
  await expect(heading(two)).toHaveText('ของมิน')
  await pause(two)

  await call(min, 'PATCH', `/rest/v1/trips?id=eq.${trip.id}`, { title: 'ใหม่กว่า' })
  await button(two, 'ตัวเลือกของทริป').click()
  await button(two, 'ลบทริป').click()
  await two.locator('.question').getByRole('button', { name: 'ลบ', exact: true }).click()
  await expect(two.locator('.question').getByRole('alert')).toHaveText('ยังไม่ได้ลบ ทริปนี้ถูกแก้ไขจากที่อื่นแล้ว ดูฉบับล่าสุดก่อน')
  await expect(heading(two)).toHaveText('ใหม่กว่า')
  await button(two, 'ยกเลิก').click()
  await button(two, 'ตัวเลือกของทริป').click()
  await button(two, 'แก้ไข').click()
  await expect(title(two)).toHaveValue('ใหม่กว่า')

  await call(min, 'DELETE', `/rest/v1/trips?id=eq.${trip.id}`)
  await title(two).fill('สายไป')
  await pause(two)
  await saveEdit(two).click()
  await expect(failure(two)).toContainText('ทริปนี้ถูกลบแล้ว หรือคุณไม่ได้อยู่ในกลุ่มของทริปแล้ว')
  await expect(title(two)).toHaveValue('สายไป')
  await one.context().close()
  await two.context().close()
})

/** The edit form is opened at its own address, from the stored copy, while the account is still being read. */
async function reopen(browser: Browser, meanwhile: (id: string) => Promise<unknown>) {
  const { id } = await put(min, 'เก่า', { note: 'บันทึกเก่า' })
  const page = await device(browser, min)
  await open(page, `/t/${id}`)
  await expect(heading(page)).toHaveText('เก่า')
  await meanwhile(id)
  const read = await hold(page, TRIPS, 'GET')
  await open(page, `/t/${id}/edit`)
  await expect(title(page)).toHaveValue('เก่า')
  await read.asked
  return { page, id, read }
}
const change = (content: object) => (id: string) => call(min, 'PATCH', `/rest/v1/trips?id=eq.${id}`, content)
const note = (page: Page) => page.getByLabel('บันทึก', { exact: true })
const caret = (page: Page) => page.evaluate('document.activeElement.selectionStart') // of the field with the focus

test('an untouched edit form takes the newer copy, and focus and caret stay', async ({ browser }) => {
  const { page, read } = await reopen(browser, change({ note: 'บันทึกใหม่' }))
  await title(page).focus()
  await page.evaluate('document.activeElement.setSelectionRange(2, 2)')
  read.release()
  await expect(note(page)).toHaveValue('บันทึกใหม่')
  await expect(title(page)).toBeFocused()
  expect(await caret(page)).toBe(2)
  await title(page).fill('หลังอ่าน')
  await saveEdit(page).click()
  await expect(heading(page)).toHaveText('หลังอ่าน')
  expect((await call(min, 'GET', '/rest/v1/trips?select=title,note'))).toEqual([{ title: 'หลังอ่าน', note: 'บันทึกใหม่' }])
  await page.unrouteAll({ behavior: 'ignoreErrors' }) // a later read may still be held
  await page.context().close()
})

test('an edit form that was typed in keeps what was typed, and saving it overwrites nothing', async ({ browser }) => {
  const { page, read } = await reopen(browser, change({ note: 'บันทึกใหม่' }))
  await title(page).fill('พิมพ์แล้ว')
  read.release()
  await expect(page.locator('.save').getByRole('alert')).toHaveCount(0)
  await pause(page) // the read has arrived
  await expect(title(page)).toHaveValue('พิมพ์แล้ว')
  await expect(note(page)).toHaveValue('บันทึกเก่า')
  await saveEdit(page).click()
  await expect(failure(page)).toContainText('ทริปนี้ถูกแก้ไขจากที่อื่นแล้ว')
  await expect(title(page)).toHaveValue('พิมพ์แล้ว')
  expect((await call(min, 'GET', '/rest/v1/trips?select=title,note'))).toEqual([{ title: 'เก่า', note: 'บันทึกใหม่' }])
  await page.unrouteAll({ behavior: 'ignoreErrors' }) // a later read may still be held
  await page.context().close()
})

test('an untouched edit form takes a move to another group', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends')
  const { page, read } = await reopen(browser, change({ group_id: gang }))
  read.release()
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toBeChecked()
  await page.unrouteAll({ behavior: 'ignoreErrors' }) // a later read may still be held
  await page.context().close()
})

test('the trip of an open edit form is deleted elsewhere: the form stays and saving says so', async ({ browser }) => {
  const { page, read } = await reopen(browser, id => call(min, 'DELETE', `/rest/v1/trips?id=eq.${id}`))
  read.release()
  await pause(page)
  await expect(title(page)).toHaveValue('เก่า')
  await saveEdit(page).click()
  await expect(failure(page)).toContainText('ทริปนี้ถูกลบแล้ว')
  expect(await titles(min)).toEqual([])
  await page.unrouteAll({ behavior: 'ignoreErrors' }) // a later read may still be held
  await page.context().close()
})

test('a trip changed between the look and the write is not overwritten: the check is part of the write', async ({ browser }) => {
  const trip = await put(min, 'เดิม')
  const page = await device(browser, min)
  await open(page, `/t/${trip.id}/edit`)
  await title(page).fill('ของฉัน')
  await page.route(TRIPS, async route => {
    if (route.request().method() === 'PATCH') await call(min, 'PATCH', `/rest/v1/trips?id=eq.${trip.id}`, { title: 'เฉียดฉิว' }) // the very last moment
    return route.fallback()
  })
  await saveEdit(page).click()
  await expect(failure(page)).toContainText('แก้ไขจากที่อื่นแล้ว')
  expect(await titles(min)).toEqual(['เฉียดฉิว'])
  await page.context().close()
})

test('only the creator and the owner of the group are offered to change a trip', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(min, 'แก๊ง', 'friends', friend)
  const trip = await put(min, 'ของมิน', { group_id: gang }), theirs = await put(friend, 'ของต้น', { group_id: gang })
  const one = await device(browser, min), two = await device(browser, friend)
  for (const [page, id, may] of [[one, trip.id, 1], [one, theirs.id, 1], [two, trip.id, 0], [two, theirs.id, 1]] as const) {
    await open(page, `/t/${id}`)
    await expect(page.locator('.badge')).toBeVisible()
    await expect(button(page, 'ตัวเลือกของทริป')).toHaveCount(may)
  }
  await one.context().close()
  await two.context().close()
})

test('a new trip is private unless its author chose otherwise, whatever others added last', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends'), friend = await signUp('ต้น')
  await call(friend, 'POST', '/rest/v1/rpc/join_group', { token: await call(min, 'POST', '/rest/v1/rpc/create_invite', { group_id: gang }) })
  await put(min, 'ของมิน', { group_id: gang })
  const page = await device(browser, friend)
  await open(page, '/add/TH-55')
  await expect(page.getByRole('radio')).toHaveCount(2)
  await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked()
  await page.context().close()
})

test('whoever is removed while the app is open sees nothing of the group after the next write', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(min, 'แก๊ง', 'friends', friend)
  await put(min, 'ความลับของแก๊ง', { group_id: gang })
  const page = await device(browser, friend)
  await add(page, 'มาช้า')
  await choose(page, 'แก๊ง')
  await call(min, 'POST', '/rest/v1/rpc/remove_member', { group_id: gang, user_id: friend.id })
  await saveNew(page).click()
  await expect(failure(page)).toContainText('บัญชีนี้ไม่มีสิทธิ์บันทึกในกลุ่มหรือทริปนี้')
  await expect(title(page)).toHaveValue('มาช้า')
  await expect(page.getByText('กลุ่มที่เลือกไว้ไม่มีแล้ว เลือกกลุ่มใหม่')).toBeVisible()
  expect(await kept(page)).not.toContain('ความลับของแก๊ง')
  await choose(page, 'ส่วนตัว')
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป มาช้า ที่น่านแล้ว')
  await expect(page.getByText('ความลับของแก๊ง')).toHaveCount(0)
  await page.context().close()
})

for (const [status, code, message] of [
  [409, 'group_full', 'บันทึกไม่ได้ กลุ่มนี้มีครบ 1,000 ทริปแล้ว เลือกกลุ่มอื่น'],
  [403, '42501', 'บัญชีนี้ไม่มีสิทธิ์บันทึก'],
  [400, '23514', 'บันทึกไม่ได้'],
  [401, 'PGRST303', 'ต้องเข้าสู่ระบบอีกครั้ง'],
  [540, '', 'ยังไม่รู้ว่าบันทึกแล้วหรือไม่'],
  [402, '', 'ยังไม่รู้ว่าบันทึกแล้วหรือไม่'],
] as const) {
  test(`a refused save keeps the form and says why: ${status} ${code}`, async ({ browser }) => {
    const page = await device(browser, min)
    await add(page, 'ยังอยู่')
    await answer(page, 'POST', status, code)
    await saveNew(page).click()
    await expect(failure(page)).toContainText(message)
    await expect(title(page)).toHaveValue('ยังอยู่')
    await expect(saveNew(page)).toBeEnabled()
    await page.context().close()
  })
}

test('a save shows that it runs, takes no second press, and gives up after 15 seconds', async ({ browser }) => {
  const page = await device(browser, min)
  await page.clock.install()
  await add(page, 'รอนาน')
  let posts = 0
  await page.route(TRIPS, route => {
    if (route.request().method() !== 'POST') return route.fallback()
    posts++ // and no answer ever
  })
  await saveNew(page).click()
  const busy = button(page, 'กำลังบันทึก…')
  await expect(busy).toBeVisible()
  await busy.click({ force: true })
  await page.clock.fastForward(14_000)
  await expect(busy).toBeVisible()
  await page.clock.fastForward(1_500)
  await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  await expect(title(page)).toHaveValue('รอนาน')
  expect(posts).toBe(1)
  await page.context().close()
})

test('a save that fails after the form was left is told on the map, and one that works leads nowhere', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'ไปก่อน')
  let held = await hold(page, TRIPS, 'POST')
  await saveNew(page).click()
  await held.asked
  await page.locator('header').getByRole('button').last().click()
  await expect(page).toHaveURL('/')
  await pause(page)
  await button(page, 'ดูเป็นรายการ').or(button(page, 'บัญชีของ มิน')).first().click()
  const where = page.url()
  held.release()
  await expect(said(page)).toHaveText('วางทริป ไปก่อน ที่น่านแล้ว')
  expect(page.url()).toBe(where)
  await page.unroute(TRIPS)

  await add(page, 'ไม่ผ่าน')
  await page.route(TRIPS, async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    await new Promise(done => setTimeout(done, 1500))
    await route.abort()
  })
  await saveNew(page).click()
  await page.locator('header').getByRole('button').last().click()
  await expect(page.locator('.notices')).toContainText('ทริป ไม่ผ่าน ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  await pause(page)
  await button(page, 'เปิดดู').click()
  await expect(title(page)).toHaveValue('ไม่ผ่าน')
  await page.context().close()
})

test('a save that arrives after another province was chosen is told, and makes no second trip', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'มาทีหลัง')
  for (const answer of ['lost', 'late'] as const) {
    const held = await hold(page, TRIPS, 'POST')
    const found = answer === 'lost' ? await loseAnswers(page, 'POST') : undefined
    await pause(page)
    await saveNew(page).click()
    if (found) await expect(failure(page)).toBeVisible()
    else await held.asked
    await page.locator('header').getByRole('button').last().click()
    await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/p/TH-10'); dispatchEvent(new PopStateEvent('popstate'))`)
    await pause(page)
    await button(page, 'เพิ่มทริปที่กรุงเทพฯ').click()
    if (found) {
      await found()
      await expect(title(page)).toHaveValue('มาทีหลัง') // not known yet
      await front(page)
    } else {
      await expect(title(page)).toHaveValue('ช้า')
      await expect(button(page, 'กำลังบันทึก…')).toBeVisible() // nothing can be typed that would be lost or saved twice
      await expect(page.locator('.fields')).toHaveAttribute('inert')
      held.release()
    }
    await expect(page.locator('.unsaved')).toContainText(`ทริป ${found ? 'มาทีหลัง' : 'ช้า'} บันทึกแล้ว`)
    await expect(title(page)).toHaveValue('')
    await expect(page).toHaveURL('/add/TH-10')
    await page.unroute(TRIPS)
    if (found) await fill(page, 'ช้า')
  }
  await expect(saveNew(page)).toBeEnabled()
  expect((await titles(min)).sort()).toEqual(['ช้า', 'มาทีหลัง'].sort())
  await page.context().close()
})

test('another trip typed into the form that the notice opens does not take the place of the one that had arrived', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'แรก')
  const found = await loseAnswers(page, 'POST', 1000)
  await saveNew(page).click()
  await page.locator('header').getByRole('button').last().click()
  await button(page, 'เปิดดู').click()
  await found()
  await fill(page, 'อีกทริป')
  await pause(page)
  await saveNew(page).click()
  await expect(failure(page)).toContainText('ทริปก่อนหน้าบันทึกไว้แล้ว')
  expect(await titles(min)).toEqual(['แรก'])
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป อีกทริป ที่น่านแล้ว')
  expect((await titles(min)).sort()).toEqual(['แรก', 'อีกทริป'].sort())
  await page.context().close()
})

test('a failed save is told in the form when it was left and opened again', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'กลับมาดู')
  await page.route(TRIPS, async route => {
    if (route.request().method() !== 'POST') return route.fallback()
    await new Promise(done => setTimeout(done, 1500))
    await route.abort()
  })
  await saveNew(page).click()
  await page.locator('header').getByRole('button').last().click()
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/add/TH-55'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(page.locator('.unsaved')).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  await expect(title(page)).toHaveValue('กลับมาดู')
  await expect(saveNew(page)).toBeEnabled()
  await page.context().close()
})

for (const status of [540, 429, 402, 418]) { // 402: the quota is used up. 418: nothing the app knows
  test(`a session outlives a renewal answered with ${status}`, async ({ browser }) => {
    const page = await device(browser, min)
    await page.clock.install()
    await add(page, 'โปรเจกต์พัก')
    await page.evaluate(STALE)
    await page.route(TOKEN, route => route.fulfill({ status, json: { code: status, error_code: 'over_request_rate_limit', msg: 'x' }, headers: { 'access-control-allow-origin': '*' } }))
    await saveNew(page).click()
    for (let s = 0; s < 32; s++) {
      await page.clock.runFor(1000)
      await page.waitForTimeout(20)
    }
    await expect(failure(page)).toContainText('ตรวจอินเทอร์เน็ต')
    await saveNew(page).click()
    await expect(failure(page)).toContainText('อาจต้องรอถึงหนึ่งนาที')
    await expect(button(page, 'เข้าสู่ระบบอีกครั้ง')).toHaveCount(0)
    expect(await keys(page)).toContain('account.session')
    await page.unroute(TOKEN)
    await page.clock.runFor(61_000)
    await saveNew(page).click()
    await expect(said(page)).toHaveText('วางทริป โปรเจกต์พัก ที่น่านแล้ว')
    await page.context().close()
  })
}

test('a renewal that never answers does not hold up the next try', async ({ browser }) => {
  const page = await device(browser, min)
  await page.clock.install()
  await add(page, 'ค้าง')
  await page.evaluate(STALE)
  const answers = await silence(page)
  await saveNew(page).click()
  await page.clock.runFor(16_000)
  await expect(failure(page)).toContainText('ยังไม่รู้ว่าบันทึกแล้วหรือไม่')
  answers()
  await saveNew(page).click()
  await page.clock.runFor(8000)
  await expect(said(page)).toHaveText('วางทริป ค้าง ที่น่านแล้ว')
  await page.context().close()
})

test('the owner of a group can change the trip of another, but not take it to another group', async ({ browser }) => {
  const friend = await signUp('ต้น'), gang = await share(min, 'แก๊ง', 'friends', friend)
  const trip = await put(friend, 'ของต้น', { group_id: gang })
  const page = await device(browser, min)
  await open(page, `/t/${trip.id}/edit`)
  await expect(title(page)).toHaveValue('ของต้น')
  await expect(page.getByRole('radio')).toHaveCount(1)
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toBeChecked()
  await title(page).fill('แก้โดยเจ้าของกลุ่ม')
  await saveEdit(page).click()
  await expect(heading(page)).toHaveText('แก้โดยเจ้าของกลุ่ม')
  const theirs = await device(browser, friend)
  await open(theirs, `/t/${trip.id}/edit`)
  await expect(theirs.getByRole('radio')).toHaveCount(2)
  await page.context().close()
  await theirs.context().close()
})

test('a name or title that turns the direction of writing leaves the words beside it alone', async ({ browser }) => {
  const gang = await share(min, '\u202eแก๊ง', 'sky'), trip = await put(min, '\u202eทริป', { group_id: gang })
  const page = await device(browser, min)
  await open(page, '/')
  await button(page, 'ดูเป็นรายการ').click()
  await expect(page.locator('.list small bdi')).toHaveText(/แก๊ง/)
  await open(page, `/t/${trip.id}`)
  await button(page, 'ตัวเลือกของทริป').click()
  await button(page, 'ลบทริป').click()
  await expect(page.locator('.question bdi')).toHaveText(/ทริป/)
  await page.context().close()
})

// ---------- reading
test('unreachable: the last copy shows with a notice, trips of the device are untouched, and trying again works', async ({ browser }) => {
  await put(min, 'เคยโหลดแล้ว')
  const page = await device(browser, min, { trips: DEVICE })
  await open(page)
  await expect(page.getByText('เคยโหลดแล้ว').first()).toBeVisible()
  await page.route(`${API}/**`, route => route.fulfill({ status: 540, body: 'Project paused' }))
  await page.reload()
  await expect(page.getByText('เคยโหลดแล้ว').first()).toBeVisible()
  await expect(page.locator('.notices')).toContainText('เชื่อมต่อไม่ได้ กำลังแสดงข้อมูลล่าสุดที่โหลดไว้')
  expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)
  await put(min, 'ใหม่')
  await page.unroute(`${API}/**`)
  await pause(page)
  await button(page, 'ลองใหม่').click()
  await expect(page.getByText('ใหม่').first()).toBeVisible()
  await expect(page.getByText('เชื่อมต่อไม่ได้')).toHaveCount(0)
  await page.context().close()
})

for (const [status, body] of [[402, '{"message":"exceed_storage_size_quota"}'], [403, '<html>a proxy</html>'], [404, '{"code":"PGRST202","message":"x"}'], [418, 'x']] as const) {
  test(`an answer that says nothing about rights keeps the last copy: ${status}`, async ({ browser }) => {
    await put(min, 'เคยโหลดแล้ว')
    const page = await device(browser, min)
    await open(page)
    await expect(page.getByText('เคยโหลดแล้ว').first()).toBeVisible()
    await page.route(`${API}/**`, route => route.fulfill({ status, body, headers: { 'access-control-allow-origin': '*' } }))
    await front(page)
    await expect(page.locator('.notices')).toContainText('เชื่อมต่อไม่ได้ กำลังแสดงข้อมูลล่าสุดที่โหลดไว้')
    await expect(page.getByText('เคยโหลดแล้ว').first()).toBeVisible()
    expect(await keys(page)).toEqual(expect.arrayContaining(['account.book', 'account.session']))
    await page.context().close()
  })
}

test('what was typed is refused, and then the connection goes: the last copy stays', async ({ browser }) => {
  await put(min, 'เคยโหลดแล้ว')
  const page = await device(browser, min)
  await add(page, 'ยาวไป')
  await page.route(TRIPS, route => (route.request().method() === 'POST' ? route.fulfill({ status: 400, json: { code: '23514', message: 'x' }, headers: { 'access-control-allow-origin': '*' } }) : route.abort()))
  await saveNew(page).click()
  await expect(failure(page)).toContainText('หรือข้อมูลยาวเกินไป')
  await front(page)
  await page.waitForTimeout(300)
  expect(await keys(page)).toContain('account.book')
  await page.context().close()
})

test('a tab opened without a connection gets the sign-in code once the connection is back', async ({ browser }) => {
  await put(min, 'กลับมาแล้ว')
  const page = await device(browser, min)
  await page.route('**/assets/account*.js', route => route.abort())
  await open(page)
  await expect(page.locator('.notices')).toContainText('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง หรือโหลดหน้านี้ใหม่')
  await page.unroute('**/assets/account*.js')
  await pause(page)
  await button(page, 'ลองใหม่').click()
  await expect(page.getByText('กลับมาแล้ว').first()).toBeVisible()
  await page.context().close()
})

test('signed in without the code file: a save says that reloading may help, and the reload keeps the trip typed', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible() // the copy is kept
  await page.route('**/assets/account*.js', route => route.fulfill({ status: 404 }))
  await open(page)
  await expect(page.locator('.notices')).toContainText('หรือโหลดหน้านี้ใหม่ กำลังแสดงข้อมูลล่าสุดที่โหลดไว้')
  await to(page, '/account/move')
  await expect(page.locator('.small')).toContainText('หรือโหลดหน้านี้ใหม่')
  await open(page, '/add/TH-55')
  await fill(page, 'ก่อนโหลดใหม่')
  await saveNew(page).click()
  await expect(failure(page)).toContainText('หรือโหลดหน้านี้ใหม่')
  await page.reload()
  await expect(title(page)).toHaveValue('ก่อนโหลดใหม่')
  await expect(page.locator('.save')).toBeVisible()
  await page.waitForTimeout(300) // the code is missed once more
  await page.unroute('**/assets/account*.js')
  await page.reload() // what the first one kept outlasts the next
  await expect(title(page)).toHaveValue('ก่อนโหลดใหม่')
  await pause(page)
  await saveNew(page).click()
  await expect(said(page)).toHaveText('วางทริป ก่อนโหลดใหม่ ที่น่านแล้ว')
  expect(await titles(min)).toEqual(['ก่อนโหลดใหม่'])
  await open(page, '/add/TH-55')
  await expect(title(page)).toHaveValue('')
  await page.context().close()
})

test('what a reload kept is gone with a sign-out', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await expect(button(page, 'บัญชีของ มิน')).toBeVisible()
  await page.route('**/assets/account*.js', route => route.fulfill({ status: 404 }))
  await open(page, '/add/TH-55')
  await fill(page, 'ของมินที่พิมพ์ค้าง')
  await saveNew(page).click()
  await expect(failure(page)).toContainText('หรือโหลดหน้านี้ใหม่')
  await page.unroute('**/assets/account*.js')
  await page.reload()
  await expect(title(page)).toHaveValue('ของมินที่พิมพ์ค้าง')
  await to(page, '/account')
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await page.reload()
  expect(await kept(page)).not.toContain('ของมินที่พิมพ์ค้าง')
  await page.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(min.session))}; localStorage['account.user'] = '${min.id}'`)
  await open(page, '/add/TH-55')
  await expect(title(page)).toHaveValue('')
  await page.context().close()
})

test('while trips and groups load, or cannot be loaded, nothing says that they are gone or were never there', async ({ browser }) => {
  const trip = await put(min, 'มีอยู่แล้ว')
  const never = /ยังไม่เคยไป|ไม่มีแล้ว|ไม่มีกลุ่ม|ยังไม่มีกลุ่ม|ไม่พบ|แตะจังหวัดแรก|รอสีจากคุณ|เพิ่มทริปแรก|0 จาก 77|ชั้นแรก|ชั้นที่ 1|0 ทริป/
  for (const path of ['/', '/p/TH-55', `/t/${trip.id}`, `/t/${trip.id}/edit`, '/add', '/add/TH-55', '/account']) {
    const page = await device(browser, min)
    const { release, asked } = await hold(page)
    await page.route(`${API}/rest/v1/groups?**`, async route => { await asked; await route.fallback() })
    await open(page, path)
    await asked
    if (path === '/add') {
      await page.getByRole('searchbox').fill('น่าน')
      await page.keyboard.press('Enter')
    }
    const text = page.locator('.screen:not([inert])')
    await expect(text.first()).toBeVisible()
    expect(await text.last().innerText(), path).not.toMatch(never)
    await expect(text.last(), path).toContainText('กำลังโหลด')
    release()
    await expect(page.getByText(/^กำลังโหลด/)).toHaveCount(0)
    await page.context().close()
  }
  const page = await device(browser, min)
  await open(page)
  await button(page, 'ดูเป็นรายการ').click()
  await expect(heading(page)).toHaveText('ทริปทั้งหมด')
  await page.route(`${API}/rest/**`, route => route.abort())
  await page.evaluate(`delete localStorage['account.book']`)
  await page.reload()
  await expect(page.locator('.screen:not([inert])').last()).toContainText('โหลดทริปในบัญชีไม่ได้')
  expect(await page.locator('.screen:not([inert])').last().innerText()).not.toMatch(never)
  for (const path of ['/', '/p/TH-55', `/t/${trip.id}`]) {
    await open(page, path)
    await expect(page.locator('.screen:not([inert])').last()).toContainText('โหลดทริปในบัญชีไม่ได้')
    expect(await page.locator('.screen:not([inert])').last().innerText()).not.toMatch(never)
  }
  await open(page, '/account')
  await button(page, 'ออกจากระบบ').click() // also from here
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await page.context().close()
})

test('an open form survives the reading of the same groups, and groups that come', async ({ browser }) => {
  const page = await device(browser, min)
  await add(page, 'ร่าง')
  await share(min, 'มาใหม่', 'orange')
  await front(page)
  await expect(page.getByRole('radio')).toHaveCount(2)
  await expect(title(page)).toHaveValue('ร่าง')
  await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked()
  const frames = await map(page).evaluate(c => (c as unknown as { frames: number }).frames)
  await page.waitForTimeout(300)
  const read = page.waitForResponse(r => r.url().includes('/rest/v1/trips'))
  await front(page)
  await read
  await page.waitForTimeout(500)
  expect(await map(page).evaluate(c => (c as unknown as { frames: number }).frames)).toBe(frames) // the same content draws nothing anew
  await page.context().close()
})

test('more trips than one answer holds are all there, in the order they were added', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends')
  const many = (n: number, group: string, name: string) => Array.from({ length: n }, (_, i) => row(min, `${name} ${i}`, { group_id: group }))
  await call(min, 'POST', '/rest/v1/trips', many(990, gang, 'แก๊ง'))
  await call(min, 'POST', '/rest/v1/trips', many(30, min.home, 'เดี่ยว'))
  await put(min, 'สุดท้าย')
  const page = await device(browser, min)
  await open(page)
  await expect(page.locator('.groups b')).toHaveText([/^31 /, /^990 /])
  await expect(page.locator('.recent a').first().or(page.locator('.newest')).first()).toContainText('สุดท้าย')
  await page.context().close()
})

test('text of others is only text, and rows that cannot be read are counted and kept in the backup', async ({ browser }) => {
  const nasty = '<img src=x onerror="window.hit=1">'
  const gang = await share(min, nasty, 'purple')
  await put(min, nasty, { group_id: gang, note: nasty, people: [nasty], stops: ['javascript:alert(1)'] })
  await put(min, 'ที่ไหนไม่รู้', { tile_id: 'XX-1' })
  const page = await device(browser, min)
  await open(page)
  await expect(page.locator('.notices')).toContainText('อ่าน 1 รายการในบัญชีไม่ได้ ข้อมูลยังเก็บอยู่ในบัญชี')
  await count(page, 0)
  await page.getByRole('link', { name: nasty }).first().click()
  await expect(page.locator('.sheet h1, .chips span').filter({ hasText: nasty }).first()).toBeVisible()
  expect(await page.evaluate('window.hit')).toBeUndefined()
  await expect(page.locator('main img')).toHaveCount(0)
  await open(page, '/account')
  const saved = page.waitForEvent('download')
  await button(page, 'ดาวน์โหลดทริป').click()
  const file = JSON.parse(await readFile(await (await saved).path(), 'utf8'))
  expect(file.trips.map((t: { title: string }) => t.title)).toEqual([nasty])
  expect(file.unreadable).toHaveLength(1)
  expect(file.unreadable[0]).toContain('ที่ไหนไม่รู้')
  await page.context().close()
})

// ---------- the account screen
test('the name can be changed, a blank one is refused', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page, '/account')
  const name = page.getByLabel('ชื่อของคุณ'), rename = button(page, 'บันทึกชื่อ')
  await expect(name).toHaveValue('มิน')
  await expect(name).toHaveAttribute('maxlength', '40')
  await name.fill('มินนี่')
  await rename.click()
  await expect(page.getByRole('status').filter({ hasText: 'เปลี่ยนชื่อแล้ว' })).toBeVisible()
  expect(await call(min, 'GET', `/rest/v1/profiles?select=name&id=eq.${min.id}`)).toEqual([{ name: 'มินนี่' }])
  await name.fill('\u2800')
  await rename.click()
  await expect(page.getByRole('alert')).toHaveText('ใช้ชื่อนี้ไม่ได้ ลองชื่ออื่น')
  await name.fill('ค้าง')
  await page.route(`${API}/rest/v1/profiles?**`, route => route.abort())
  await rename.click()
  await expect(page.getByRole('alert')).toHaveText('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง ถ้าเน็ตหลุดไปนาน อาจต้องรอถึงหนึ่งนาที')
  await expect(name).toHaveValue('ค้าง')
  await page.unroute(`${API}/rest/v1/profiles?**`)
  await open(page)
  await expect(button(page, 'บัญชีของ มินนี่')).toBeVisible()
  await page.context().close()
})

test('the backup of an account can be read into the device of another person, and moved into their account', async ({ browser }) => {
  const friend = await signUp('ต้น')
  const groups = [await share(min, 'บ้านเรา', 'family'), await share(friend, 'แก๊งดำน้ำ', 'sky', min)]
  await put(min, 'หนึ่ง')
  await put(min, 'สอง', { group_id: groups[0] })
  await put(friend, 'สาม', { group_id: groups[1] })
  const page = await device(browser, min)
  await open(page, '/account')
  const saved = page.waitForEvent('download')
  await button(page, 'ดาวน์โหลดทริป').click()
  const path = await (await saved).path(), file = JSON.parse(await readFile(path, 'utf8'))
  expect(file).toMatchObject({ app: 'trip-tracker', version: 1, unreadable: [] })
  expect(file.trips.map((t: Record<string, string>) => [t.title, t.group, t.groupName])).toEqual([['หนึ่ง', 'solo', 'ส่วนตัว'], ['สอง', 'family', 'บ้านเรา'], ['สาม', 'friends', 'แก๊งดำน้ำ']])
  expect(JSON.stringify(file)).not.toContain(min.id)
  const pim = await signUp('พิม'), other = await device(browser, pim)
  await open(other, '/account')
  const chooser = other.waitForEvent('filechooser')
  await button(other, 'นำเข้าจากไฟล์').click()
  await (await chooser).setFiles(path)
  await expect(other.getByText('เพิ่ม 3 ทริป')).toBeVisible()
  expect(await other.evaluate('JSON.parse(localStorage.trips).map(t => t.groupName)')).toEqual(['ส่วนตัว', 'บ้านเรา', 'แก๊งดำน้ำ'])
  await pause(other)
  await button(other, 'ย้ายขึ้นบัญชี').click()
  await button(other, 'ย้าย 3 ทริป').click()
  await expect(other.locator('.result')).toContainText('ย้ายขึ้นบัญชีแล้ว 3 ทริป')
  expect(await titles(pim)).toEqual(['สอง', 'สาม', 'หนึ่ง'])
  await other.context().close()
  await page.context().close()
})

test('hidden groups stay with their account, and an empty account has its own words', async ({ browser }) => {
  const page = await device(browser, min, { trips: DEVICE })
  await open(page)
  await expect(button(page, 'เพิ่มทริปแรก')).toBeVisible()
  await expect(button(page, 'นำเข้าทริปจากไฟล์')).toHaveCount(0)
  await page.getByRole('checkbox', { name: /ส่วนตัว/ }).uncheck()
  await button(page, 'บัญชีของ มิน').click()
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  const tab = await page.context().newPage() // the first one is not loaded anew
  await tab.goto('/manifest.webmanifest')
  await tab.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(min.session))}; localStorage['account.user'] = '${min.id}'`)
  await expect(page.getByRole('checkbox', { name: /ส่วนตัว/ })).toBeChecked()
  await page.context().close()
})
