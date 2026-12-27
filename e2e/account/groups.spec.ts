import { readFile } from 'node:fs/promises'
import { type Browser, expect, type Page, type Route, test } from '@playwright/test'
import { API, button, call, device, front, heading, hold, kept, keys, open, pause, type Person, put, rpc, share, signUp, titles, to } from './people.ts'

// The page of a group. The invitation is in invite.spec.ts.
const RPC = (name: string) => `${API}/rest/v1/rpc/${name}`
const alert = (page: Page) => page.locator('.screen:not([inert])').getByRole('alert')
const screen = (page: Page) => page.locator('.screen:not([inert])')
const said = (page: Page) => page.locator('.group').getByRole('status')
const question = (page: Page) => page.locator('dialog[open]')
const SHUT = (name: string) => `กลุ่ม${name}ไม่เปิดให้คุณแล้ว`
const OFFLINE = 'ตรวจอินเทอร์เน็ต'
type Group = { id: string; name: string; color: string; owner: string }
const shared = (who: Person): Promise<Group[]> => call(who, 'GET', '/rest/v1/groups?select=id,name,color,owner&private=eq.false&order=created_at')
const people = async (who: Person, group: string): Promise<string[]> => (await call(who, 'GET', `/rest/v1/members?select=user_id&group_id=eq.${group}`)).map((m: { user_id: string }) => m.user_id).sort()
const refused = (job: Promise<unknown>) => expect(job).rejects.toThrow(/ 403 .*42501/)
/** Loses one request, or its answer. */
async function lose(page: Page, url: string, method: string, answered: boolean) {
  await page.route(url, async route => {
    if (route.request().method() !== method) return route.fallback()
    if (answered) await route.fetch()
    await route.abort('connectionreset')
    await page.unroute(url)
  })
}
async function show(browser: Browser, who: Person, group: string) {
  const page = await device(browser, who)
  await page.addInitScript(`window.shared = []; navigator.share = async d => { window.shared.push(d.url) }`)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, `/g/${group}`)
  await expect(page.locator('.group')).toBeVisible()
  return page
}
const clipboard = (page: Page) => page.evaluate<string>('navigator.clipboard.readText()')
const links = (page: Page) => page.locator('.links')
const copy = (page: Page) => button(page, 'คัดลอกลิงก์'), send = (page: Page) => button(page, 'แชร์ลิงก์')
const tokenOf = (link: string) => new URL(link).hash.slice(1)

let min: Person, ton: Person
test.beforeEach(async () => {
  [min, ton] = await Promise.all([signUp('มิน'), signUp('ต้น')])
})

// ---------- making and changing
test('a group is made from the map with a name and one of five colours, and its page opens', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page)
  await button(page, 'สร้างกลุ่ม').click()
  await expect(page).toHaveURL('/g/new')
  await expect(heading(page)).toHaveText('สร้างกลุ่ม')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByRole('radio')).toHaveCount(5)
  for (const name of ['ชมพู', 'เหลือง', 'ส้ม', 'ม่วง', 'ฟ้า']) await expect(page.getByRole('radio', { name, exact: true })).toHaveCount(1)
  await pause(page)
  await button(page, 'สร้างกลุ่ม').click()
  await expect(alert(page)).toContainText('ตั้งชื่อกลุ่มก่อน')
  await page.getByLabel('ชื่อกลุ่ม').fill('  แก๊ง   ดำน้ำ ')
  await page.locator('.group label', { hasText: 'ฟ้า' }).click()
  await button(page, 'สร้างกลุ่ม').click()
  await expect(heading(page)).toHaveText('แก๊ง ดำน้ำ')
  await expect(page).toHaveTitle('แก๊ง ดำน้ำ · Trip Tracker')
  const [made, ...more] = await shared(min)
  expect(more).toEqual([])
  expect(made).toMatchObject({ name: 'แก๊ง ดำน้ำ', color: 'sky', owner: min.id })
  await expect(page).toHaveURL(`/g/${made.id}`)
  await expect(page.locator('.members li')).toHaveText(/มิน \(คุณ\).*เจ้าของ/)
  await page.goBack()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('checkbox', { name: /แก๊ง ดำน้ำ/ })).toBeChecked()
  await page.context().close()
})

for (const answered of [false, true]) {
  test(`the connection is lost while a group is made, ${answered ? 'after' : 'before'} the server acted: again, and there is one`, async ({ browser }) => {
    const page = await device(browser, min)
    await open(page, '/g/new')
    await page.getByLabel('ชื่อกลุ่ม').fill(' \u200eแก๊ง\u200b  เรา')
    await lose(page, RPC('create_group'), 'POST', answered)
    await button(page, 'สร้างกลุ่ม').click()
    await expect(alert(page)).toContainText(OFFLINE)
    expect(await shared(min)).toHaveLength(answered ? 1 : 0)
    await button(page, 'สร้างกลุ่ม').click()
    await expect(heading(page)).toHaveText('แก๊ง เรา')
    expect(await shared(min)).toHaveLength(1)
    await page.context().close()
  })
}

test('a group that is there already is not taken for a new one: its people would see what is meant for others', async ({ browser }) => {
  const old = await share(min, 'เพื่อน', 'friends', ton)
  const page = await device(browser, min)
  await open(page, '/g/new')
  await page.getByLabel('ชื่อกลุ่ม').fill('เพื่อน')
  await button(page, 'สร้างกลุ่ม').click()
  await expect(alert(page)).toContainText('คุณมีกลุ่มชื่อและสีนี้อยู่แล้ว')
  await expect(page).toHaveURL('/g/new')
  await page.locator('.group label', { hasText: 'ส้ม' }).click()
  await button(page, 'สร้างกลุ่ม').click()
  await expect(page).toHaveURL(/\/g\/[0-9a-f-]{36}$/)
  expect(page.url()).not.toContain(old)
  expect((await shared(min)).map(g => g.color)).toEqual(['friends', 'orange'])
  await page.context().close()
})

test('nor one with nobody else in it', async ({ browser }) => {
  await share(min, 'เพื่อน', 'friends')
  const page = await device(browser, min)
  await open(page, '/g/new')
  await page.getByLabel('ชื่อกลุ่ม').fill('เพื่อน')
  await button(page, 'สร้างกลุ่ม').click()
  await expect(alert(page)).toContainText('คุณมีกลุ่มชื่อและสีนี้อยู่แล้ว')
  await expect(page).toHaveURL('/g/new')
  await page.context().close()
})

test('put out, and the connection goes with the refusal: nothing of the group stays on the page or on the device', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton)
  await put(min, 'ลับของแก๊ง', { group_id: gang })
  const page = await device(browser, ton)
  await open(page, '/add/TH-10')
  await page.getByLabel('ชื่อทริป').fill('ช้าไป')
  await page.getByLabel('วันไป').fill('2025-01-23')
  await page.locator('label', { has: page.getByRole('radio', { name: 'แก๊ง' }) }).click()
  expect(await kept(page)).toContain('ลับของแก๊ง')
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await page.route(`${API}/rest/v1/**`, route => (route.request().method() === 'GET' ? route.abort() : route.fallback()))
  await button(page, 'วางหมุด').click()
  await expect.poll(() => kept(page)).not.toContain('ลับของแก๊ง')
  await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '/'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page.getByText('ลับของแก๊ง')).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: /แก๊ง/ })).toHaveCount(0)
  await page.context().close()
})

test('after a lost answer only the same name and colour are said to be safe', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page, '/g/new')
  await page.getByLabel('ชื่อกลุ่ม').fill('แก๊ง')
  await lose(page, RPC('create_group'), 'POST', true)
  await button(page, 'สร้างกลุ่ม').click()
  await expect(alert(page)).toContainText('ใช้ชื่อและสีเดิม กลุ่มจะไม่ซ้ำ')
  await page.context().close()
})

// ---------- the answer comes when the person is elsewhere
const title = (page: Page) => page.getByLabel('ชื่อทริป')
async function elsewhere(page: Page) {
  await to(page, '/add/TH-10')
  await title(page).fill('กำลังพิมพ์')
}
async function undisturbed(page: Page, words: string) {
  await expect(page.locator('main > [role=status]')).toHaveText(words)
  await page.waitForTimeout(700) // leaving for the map would take up to half a second
  await expect(page).toHaveURL('/add/TH-10')
  await expect(title(page)).toHaveValue('กำลังพิมพ์')
  await expect(page.locator('.shut')).toHaveCount(0)
}
test('left while a group is made: it is there and is told, and the person stays where they are', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page, '/g/new')
  await page.getByLabel('ชื่อกลุ่ม').fill('แก๊ง')
  const answer = await hold(page, RPC('create_group'))
  await button(page, 'สร้างกลุ่ม').click()
  await answer.asked
  await elsewhere(page)
  answer.release()
  await undisturbed(page, 'สร้างกลุ่ม แก๊ง แล้ว')
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toHaveCount(1)
  await page.context().close()
})

test('left while a group is made, back again and the same once more: there is one', async ({ browser }) => {
  const page = await device(browser, min)
  await open(page, '/g/new')
  const answer = await hold(page, RPC('create_group'))
  for (const path of ['/', '/g/new']) {
    await page.getByLabel('ชื่อกลุ่ม').fill('แก๊ง')
    await button(page, 'สร้างกลุ่ม').click()
    await answer.asked
    if (path === '/') for (const next of [path, '/g/new']) await to(page, next)
    await pause(page)
  }
  answer.release()
  await expect(heading(page)).toHaveText('แก๊ง')
  expect(await shared(min)).toHaveLength(1)
  await page.context().close()
})

test('left while a group is deleted: it is gone and is told, and the person stays where they are', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends'), page = await show(browser, min, gang)
  await page.getByText('ลบกลุ่มนี้').click()
  await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
  const answer = await hold(page, RPC('delete_group'))
  await button(page, 'ลบกลุ่ม').click()
  await answer.asked
  await elsewhere(page)
  answer.release()
  await undisturbed(page, 'ลบกลุ่ม แก๊ง แล้ว')
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toHaveCount(0)
  await page.context().close()
})

test('left while leaving a group: it is gone and is told, and the person stays where they are', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  const answer = await hold(page, RPC('remove_member'))
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await answer.asked
  await elsewhere(page)
  answer.release()
  await undisturbed(page, 'ออกจากกลุ่ม แก๊ง แล้ว')
  await expect(page.getByRole('radio', { name: 'แก๊ง' })).toHaveCount(0)
  await page.context().close()
})

test('left, and it fails: that is told as well', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  await lose(page, RPC('remove_member'), 'POST', false)
  const answer = await hold(page, RPC('remove_member'))
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await answer.asked
  await elsewhere(page)
  answer.release()
  await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
  await expect(page).toHaveURL('/add/TH-10')
  await readNotice(page, 'แก๊ง')
  await page.context().close()
})

/** On the map the failure is there to read, until it is closed. */
async function readNotice(page: Page, group: string) {
  await to(page, '/')
  const notice = page.locator('.notice', { hasText: OFFLINE })
  await expect(notice).toContainText(`กลุ่ม ${group} ยังไม่รู้ว่า`)
  await pause(page)
  await notice.getByRole('button', { name: 'ปิด' }).click()
  await expect(notice).toHaveCount(0)
  await expect(heading(page)).toBeFocused()
}

for (const [what, rpcName, start] of [
  ['made', 'create_group', async (page: Page) => {
    await to(page, '/g/new')
    await page.getByLabel('ชื่อกลุ่ม').fill('ใหม่')
    await button(page, 'สร้างกลุ่ม').click()
  }],
  ['deleted', 'delete_group', async (page: Page) => {
    await page.getByText('ลบกลุ่มนี้').click()
    await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
    await button(page, 'ลบกลุ่ม').click()
  }],
  ['rid of a member', 'remove_member', async (page: Page) => {
    await button(page, 'เอา ต้น ออกจากกลุ่ม').click()
    await pause(page)
    await question(page).getByRole('button', { name: 'เอาออก' }).click()
  }],
] as const) {
  test(`left while a group is ${what}, and it fails: the map shows it`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, min, gang)
    await lose(page, RPC(rpcName), 'POST', false)
    const answer = await hold(page, RPC(rpcName))
    await start(page)
    await answer.asked
    await elsewhere(page)
    answer.release()
    await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
    await readNotice(page, what === 'made' ? 'ใหม่' : 'แก๊ง')
    await page.context().close()
  })
}

for (const [what, rpcName, again] of [
  ['made', 'create_group', async (page: Page) => {
    await to(page, '/g/new')
    await page.getByLabel('ชื่อกลุ่ม').fill('ใหม่')
    await button(page, 'สร้างกลุ่ม').click()
    await expect(heading(page)).toHaveText('ใหม่')
  }],
  ['rid of a member', 'remove_member', async (page: Page, gang: string) => {
    await to(page, `/g/${gang}`)
    await button(page, 'เอา ต้น ออกจากกลุ่ม').click()
    await pause(page)
    await question(page).getByRole('button', { name: 'เอาออก' }).click()
    await expect(button(page, 'เอา ต้น ออกจากกลุ่ม')).toHaveCount(0)
  }],
] as const) {
  test(`left while a group is ${what}, it fails, and again it works: no failure stays`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, min, gang)
    if (what === 'made') {
      await to(page, '/g/new')
      await page.getByLabel('ชื่อกลุ่ม').fill('ใหม่')
    }
    await lose(page, RPC(rpcName), 'POST', false)
    const answer = await hold(page, RPC(rpcName))
    if (what === 'made') await button(page, 'สร้างกลุ่ม').click()
    else {
      await button(page, 'เอา ต้น ออกจากกลุ่ม').click()
      await pause(page)
      await question(page).getByRole('button', { name: 'เอาออก' }).click()
    }
    await answer.asked
    await elsewhere(page)
    answer.release()
    await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
    await pause(page)
    await again(page, gang)
    await to(page, '/')
    await expect(heading(page)).toHaveText('Trip Tracker')
    await expect(page.locator('.notice', { hasText: OFFLINE })).toHaveCount(0)
    await page.context().close()
  })
}

for (const [what, rpcName, owner, start] of [
  ['leaving', 'remove_member', false, async (page: Page) => {
    await button(page, 'ออกจากกลุ่ม').click()
    await pause(page)
    await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  }],
  ['deleting', 'delete_group', true, async (page: Page) => {
    await page.getByText('ลบกลุ่มนี้').click()
    await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
    await button(page, 'ลบกลุ่ม').click()
  }],
  ['removing a member', 'remove_member', true, async (page: Page) => {
    await button(page, 'เอา ต้น ออกจากกลุ่ม').click()
    await pause(page)
    await question(page).getByRole('button', { name: 'เอาออก' }).click()
  }],
] as const) {
  test(`left and back again while ${what}, and it fails: told once`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, owner ? min : ton, gang)
    await lose(page, RPC(rpcName), 'POST', false)
    const answer = await hold(page, RPC(rpcName))
    await start(page)
    await answer.asked
    await to(page, '/add/TH-10')
    await to(page, `/g/${gang}`)
    await expect(heading(page)).toHaveText('แก๊ง')
    answer.release()
    await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
    await expect(page.locator('.group').getByRole('alert')).toHaveCount(0)
    await readNotice(page, 'แก๊ง')
    await page.context().close()
  })
}

const GROUPS = `${API}/rest/v1/groups?**`
/** The owner renames, the answer is held back and will be lost. */
async function rename(page: Page) {
  await lose(page, GROUPS, 'PATCH', false)
  const answer = await hold(page, GROUPS)
  await page.getByLabel('ชื่อกลุ่ม', { exact: true }).fill('ชื่อใหม่')
  await button(page, 'บันทึก').click()
  await answer.asked
  return answer
}

test('left while a group is renamed, and it fails: the map shows it; again it works, and no failure stays', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, min, gang)
  const answer = await rename(page)
  await elsewhere(page)
  answer.release()
  await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
  await to(page, '/')
  const notice = page.locator('.notice', { hasText: OFFLINE })
  await expect(notice).toContainText('กลุ่ม แก๊ง ยังไม่รู้ว่า')
  await pause(page)
  await to(page, `/g/${gang}`)
  await page.getByLabel('ชื่อกลุ่ม', { exact: true }).fill('ชื่อใหม่')
  await button(page, 'บันทึก').click()
  await expect(heading(page)).toHaveText('ชื่อใหม่')
  await to(page, '/')
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(notice).toHaveCount(0)
  await page.context().close()
})

test('left and back again while renaming, and it fails: told once', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, min, gang)
  const answer = await rename(page)
  await to(page, '/add/TH-10')
  await to(page, `/g/${gang}`)
  await expect(heading(page)).toHaveText('แก๊ง')
  answer.release()
  await expect(page.locator('main > [role=status]')).toContainText(OFFLINE)
  await expect(page.locator('.group').getByRole('alert')).toHaveCount(0)
  await readNotice(page, 'แก๊ง')
  await page.context().close()
})

test('a rename that fails while the page is open is told there only', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends'), page = await show(browser, min, gang)
  const answer = await rename(page)
  answer.release()
  await expect(page.locator('.group').getByRole('alert')).toContainText(OFFLINE)
  await to(page, '/')
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page.locator('.notice', { hasText: OFFLINE })).toHaveCount(0)
  await page.context().close()
})

test('left while leaving, the answer is lost but it is done: no failure stays on the map', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  await lose(page, RPC('remove_member'), 'POST', true)
  const answer = await hold(page, RPC('remove_member'))
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await answer.asked
  await elsewhere(page)
  answer.release()
  await expect(page.locator('main > [role=status]')).toHaveText('ออกจากกลุ่ม แก๊ง แล้ว')
  await to(page, '/')
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page.locator('.notice', { hasText: OFFLINE })).toHaveCount(0)
  await page.context().close()
})

test('leaving failed, and the owner puts the person out later: that is told', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  await lose(page, RPC('remove_member'), 'POST', false)
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await expect(question(page).getByRole('alert')).toContainText(OFFLINE)
  await page.waitForTimeout(500) // it looks whether it was done nevertheless
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await front(page)
  await expect(page.locator('.shut')).toContainText(SHUT('แก๊ง'))
  await page.context().close()
})

test('leaving failed and so did the look after it, then the owner puts the person out: that is told, and not as leaving', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  const books = `${API}/rest/v1/**`, cut = (route: Route) => route.abort()
  await page.route(books, cut) // nothing arrives, neither the leaving nor the look
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await expect(question(page).getByRole('alert')).toContainText(OFFLINE)
  await page.waitForTimeout(500)
  await page.unroute(books, cut)
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await front(page)
  await expect(page.locator('.shut')).toContainText(SHUT('แก๊ง'))
  await expect(page.locator('main > [role=status]')).not.toContainText('ออกจากกลุ่ม')
  await page.context().close()
})

test('left in one tab and joined again in another: being put out later is told', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('checkbox', { name: /แก๊ง/ })).toHaveCount(0)
  await rpc(ton, 'join_group', { token: await rpc(min, 'create_invite', { group_id: gang }) })
  await front(page)
  await expect(page.getByRole('checkbox', { name: /แก๊ง/ })).toBeVisible()
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await front(page)
  await expect(page.locator('.shut')).toContainText(SHUT('แก๊ง'))
  await page.context().close()
})

// ---------- what is kept
test('a copy that the version before has kept: its trips show without a connection, and the group waits for its people', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton)
  await put(min, 'ในเครื่อง', { group_id: gang })
  for (const who of [min, ton]) {
    const page = await show(browser, who, gang)
    await expect(page.locator('.members li')).toHaveCount(2)
    await expect.poll(() => keys(page)).toContain('account.book')
    // the only difference to what a85c17b writes, compared with its build; put there on the way in, when no answer to the page before can write over it
    await page.addInitScript(`{ const book = JSON.parse(localStorage['account.book']); for (const g of book.groups) delete g.members; localStorage['account.book'] = JSON.stringify(book) }`)
    await page.route(`${API}/**`, route => route.abort())
    await page.reload()
    await expect(heading(page)).toHaveText('แก๊ง')
    await expect(screen(page)).toContainText('ต้องต่ออินเทอร์เน็ตเพื่อดูรายชื่อสมาชิก')
    await expect(screen(page)).toContainText('1 ทริป')
    await expect(screen(page)).not.toContainText(/สมาชิก \d|\d คน/)
    await expect(page.getByText('ลบกลุ่มนี้')).toHaveCount(0)
    await expect(button(page, 'เอาออก')).toHaveCount(0)
    await to(page, '/add/TH-55')
    await expect(page.getByLabel('ชื่อทริป')).toBeVisible()
    await to(page, '/')
    await expect(page.getByRole('link', { name: /ในเครื่อง/ }).first()).toBeVisible()
    await to(page, `/g/${gang}`)
    await expect(button(page, 'ลองใหม่')).toBeVisible()
    await page.waitForTimeout(700) // its own try has failed
    for (let press = 0; press < 2; press++) { // each says that it was tried
      await button(page, 'ลองใหม่').click()
      await expect(alert(page)).toContainText('ยังเชื่อมต่อไม่ได้')
      await expect(button(page, 'ลองใหม่')).toBeFocused()
    }
    await page.unroute(`${API}/**`)
    await button(page, 'ลองใหม่').click()
    await expect(page.locator('.members li')).toHaveCount(2)
    await expect(heading(page)).toBeFocused() // the button has gone
    await expect(page.getByText('ลบกลุ่มนี้')).toHaveCount(who === min ? 1 : 0)
    await page.context().close()
  }
})

test('text fields have room for a tone mark above a vowel', async ({ browser }) => {
  const gang = await share(min, 'น้ำ ปิ่น', 'friends'), page = await show(browser, min, gang)
  for (const path of [`/g/${gang}`, '/g/new', '/account', '/add/TH-55', '/add']) {
    await to(page, path)
    await expect(screen(page).locator('input:not([type=radio])').first()).toBeVisible()
    const found = await page.evaluate<[number, number][]>(`[...document.querySelectorAll('.screen:not([inert]) input:is([type=text], [type=search], :not([type]))')].map(e => [parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize), e.offsetHeight])`)
    expect(found.length).toBeGreaterThan(0)
    for (const [line, height] of found) {
      expect(line, path).toBeGreaterThanOrEqual(1.7) // measured with this font: less cuts the mark of น้ำ
      expect(height, path).toBeLessThanOrEqual(50)
    }
  }
  await page.context().close()
})

test('ten groups are enough', async ({ browser }) => {
  for (let i = 0; i < 9; i++) await share(min, `กลุ่ม ${i}`, 'sky')
  const page = await device(browser, min)
  await open(page, '/g/new')
  await page.getByLabel('ชื่อกลุ่ม').fill('อีกกลุ่ม')
  await button(page, 'สร้างกลุ่ม').click()
  await expect(alert(page)).toContainText('มีครบ 10 กลุ่มแล้ว')
  await page.context().close()
})

test('the owner renames and recolours, also after a lost answer; a blank name is refused', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, min, gang)
  await page.getByLabel('ชื่อกลุ่ม', { exact: true }).fill('ก๊วน')
  await page.locator('.group label', { hasText: 'ม่วง' }).click()
  await lose(page, `${API}/rest/v1/groups?**`, 'PATCH', true)
  await button(page, 'บันทึก').click()
  await expect(alert(page)).toContainText(OFFLINE)
  await button(page, 'บันทึก').click()
  await expect(heading(page)).toHaveText('ก๊วน')
  expect(await shared(ton)).toMatchObject([{ name: 'ก๊วน', color: 'purple' }])
  await page.getByLabel('ชื่อกลุ่ม', { exact: true }).fill('\u2800')
  await button(page, 'บันทึก').click()
  await expect(alert(page)).toContainText('ตั้งชื่อกลุ่มก่อน')
  await page.context().close()
})

// ---------- who may do what
test('a member sees the people and no control of the owner, and the database refuses each of them', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), page = await show(browser, ton, gang)
  await expect(page.locator('.members li')).toHaveText([/มิน.*เจ้าของ/, /ต้น \(คุณ\)/])
  await expect(screen(page).getByRole('button')).toHaveText(['', 'ออกจากกลุ่ม']) // the first leads back
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await refused(rpc(ton, 'create_invite', { group_id: gang }))
  await refused(rpc(ton, 'count_invites', { group_id: gang }))
  await refused(rpc(ton, 'revoke_invites', { group_id: gang }))
  await refused(rpc(ton, 'remove_member', { group_id: gang, user_id: min.id }))
  await refused(rpc(ton, 'delete_group', { group_id: gang, trips: [], people: [min.id, ton.id] }))
  expect(await call(ton, 'PATCH', `/rest/v1/groups?id=eq.${gang}`, { name: 'x' })).toEqual([])
  expect(await call(ton, 'DELETE', `/rest/v1/groups?id=eq.${gang}`)).toEqual([])
  await page.context().close()
})

test('a page that takes a member for the owner gets nothing done, in their group or in one of others', async ({ browser }) => {
  const pim = await signUp('พิม'), gang = await share(min, 'แก๊ง', 'friends', ton, pim)
  await put(min, 'ของมิน', { group_id: gang })
  const forged = async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    return route.fulfill({ response, json: (await response.json()).map((g: Group) => ({ ...g, owner: ton.id })) })
  }
  const asOwner = async () => {
    const page = await device(browser, ton)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.route(`${API}/rest/v1/groups?**`, forged)
    await open(page, `/g/${gang}`)
    await expect(copy(page)).toBeVisible()
    return page
  }
  const tries: [string, (page: Page) => Promise<void>][] = [
    ['create_invite', page => copy(page).click()],
    ['groups?', async page => {
      await page.getByLabel('ชื่อกลุ่ม', { exact: true }).fill('ยึดแล้ว')
      await button(page, 'บันทึก').click()
    }],
    ['remove_member', async page => {
      await button(page, 'เอา พิม ออกจากกลุ่ม').click()
      await question(page).getByRole('button', { name: 'เอาออก' }).click()
    }],
    ['delete_group', async page => {
      await page.getByText('ลบกลุ่มนี้').click()
      await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
      await button(page, 'ลบกลุ่ม').click()
    }],
  ]
  for (const [url, attempt] of tries) {
    const page = await asOwner(), answer = page.waitForResponse(r => r.url().includes(url) && r.request().method() !== 'GET' && r.request().method() !== 'OPTIONS')
    await attempt(page)
    const response = await answer
    if (url === 'groups?') expect(await response.json()).toEqual([])
    else expect(response.status(), url).toBe(403)
    await expect(alert(page).first(), url).toBeVisible()
    await page.unrouteAll({ behavior: 'ignoreErrors' }) // it may be looking again whether it was done
    await page.context().close()
  }
  expect(await shared(min)).toMatchObject([{ id: gang, name: 'แก๊ง' }])
  expect(await people(min, gang)).toHaveLength(3)
  expect(await rpc(min, 'count_invites', { group_id: gang })).toBe(1)
  expect(await titles(min)).toEqual(['ของมิน'])

  const foreign = await share(min, 'ของมินคนเดียว', 'sky')
  for (const [name, args] of [['create_invite', {}], ['count_invites', {}], ['revoke_invites', {}], ['remove_member', { user_id: min.id }], ['remove_member', { user_id: ton.id }], ['delete_group', { trips: [], people: [min.id] }]] as const)
    await refused(rpc(ton, name, { group_id: foreign, ...args }))
  expect(await people(min, foreign)).toEqual([min.id])
})

test('the private group has a page without invitation, leaving or deletion', async ({ browser }) => {
  const page = await show(browser, min, min.home)
  await expect(heading(page)).toHaveText('ส่วนตัว')
  await expect(screen(page)).toContainText('เห็นเฉพาะคุณ')
  await expect(screen(page).getByRole('button')).toHaveText([''])
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await page.context().close()
})

test('a group of others and one that does not exist say the same', async ({ browser }) => {
  const foreign = await share(ton, 'ความลับ', 'sky'), page = await device(browser, min), texts: string[] = []
  for (const id of [foreign, crypto.randomUUID(), 'x']) {
    await open(page, `/g/${id}`)
    await expect(heading(page)).toHaveText('เปิดกลุ่มนี้ไม่ได้')
    texts.push(await screen(page).innerText())
    expect(await page.title()).not.toContain('ความลับ')
  }
  expect(new Set(texts).size).toBe(1)
  await page.context().close()
})

// ---------- links
test('every press makes another link, all of them work, the number is told, and one press ends them', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends') // share has made one
  const page = await show(browser, min, gang)
  await expect(links(page)).toContainText('ลิงก์ที่ยังใช้ได้ 1 ลิงก์')
  const invite = page.locator('.invite')
  for (const words of ['ใครมีลิงก์', '7 วัน', 'ทริปเก่า', 'ลิงก์จากกลุ่มของเจ้าของแอปใช้สมัครได้ด้วย', 'ใช้ได้เฉพาะคนที่มีบัญชีแล้ว']) await expect(invite).toContainText(words)
  await copy(page).click()
  await expect(said(page).filter({ hasText: 'คัดลอกลิงก์แล้ว' })).toBeVisible()
  const first = await clipboard(page)
  expect(first).toMatch(/^http:\/\/localhost:4175\/i\?openExternalBrowser=1#[\w-]{43}$/)
  await copy(page).click()
  await expect.poll(() => clipboard(page)).not.toBe(first)
  await expect(links(page)).toContainText('ลิงก์ที่ยังใช้ได้ 3 ลิงก์')
  await send(page).click()
  await expect(links(page)).toContainText('ลิงก์ที่ยังใช้ได้ 4 ลิงก์')
  const [third] = await page.evaluate<string[]>('window.shared'), all = [first, await clipboard(page), third]
  expect(new Set(all).size).toBe(3)
  for (const link of all) expect(await rpc(null, 'invite_info', { token: tokenOf(link) })).toEqual([{ group_name: 'แก๊ง', inviter: 'มิน', member_count: 1 }])
  await button(page, 'ยกเลิกลิงก์ทั้งหมด').click()
  await expect(links(page)).toContainText('ไม่มีลิงก์ที่ยังใช้ได้')
  await expect(button(page, 'ยกเลิกลิงก์ทั้งหมด')).toHaveCount(0)
  for (const link of all) expect(await rpc(null, 'invite_info', { token: tokenOf(link) })).toEqual([])
  expect(await kept(page)).not.toContain(tokenOf(first))
  await page.context().close()
})

test('sharing and copying are refused: the link is there to be selected, and the next press uses it up', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends'), page = await show(browser, min, gang)
  await page.evaluate(`navigator.share = async () => { throw new DOMException('no', 'NotAllowedError') }; navigator.clipboard.write = navigator.clipboard.writeText = async () => { throw new DOMException('no', 'NotAllowedError') }`)
  await send(page).click()
  const box = page.getByLabel('ลิงก์ชวน')
  await expect(box).toHaveValue(/^http:\/\/localhost:4175\/i\?openExternalBrowser=1#[\w-]{43}$/)
  await expect(alert(page)).toContainText('แชร์ไม่ได้')
  const link = await box.inputValue()
  await copy(page).click()
  await expect(alert(page)).toContainText('คัดลอกไม่ได้')
  await expect(box).toHaveValue(link)
  await box.focus()
  expect(await box.evaluate(e => (e as unknown as { selectionEnd: number }).selectionEnd)).toBe(link.length)
  expect(await rpc(min, 'count_invites', { group_id: gang })).toBe(2)
  await page.evaluate(`navigator.share = async d => { window.shared.push(d.url) }`)
  await send(page).click()
  await expect(box).toHaveCount(0)
  expect(await page.evaluate('window.shared')).toEqual([link])
  await expect(alert(page)).toHaveCount(0)
  await page.evaluate(`navigator.share = async () => { throw new DOMException('no', 'AbortError') }`)
  await send(page).click()
  await expect(said(page).filter({ hasText: 'ยังไม่ได้ส่งลิงก์' })).toBeVisible()
  await expect(alert(page)).toHaveCount(0)
  await page.context().close()
})

test('a browser that cannot share offers only copying', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends'), page = await device(browser, min)
  await page.addInitScript('delete Navigator.prototype.share')
  await open(page, `/g/${gang}`)
  await expect(copy(page)).toBeVisible()
  await expect(send(page)).toHaveCount(0)
  await page.context().close()
})

test('twenty live links are the limit, and the page says what to do', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends')
  for (let i = 0; i < 19; i++) await rpc(min, 'create_invite', { group_id: gang })
  const page = await show(browser, min, gang)
  await copy(page).click()
  await expect(alert(page)).toContainText('ครบ 20 ลิงก์แล้ว')
  await expect(alert(page)).toContainText('ยกเลิกลิงก์ทั้งหมด')
  await button(page, 'ยกเลิกลิงก์ทั้งหมด').click()
  await expect(links(page)).toContainText('ไม่มีลิงก์')
  await copy(page).click()
  await expect(links(page)).toContainText('ลิงก์ที่ยังใช้ได้ 1 ลิงก์')
  await page.context().close()
})

for (const answered of [false, true]) {
  const when = `${answered ? 'after' : 'before'} the server acted`
  test(`the connection is lost at a link and at its end, ${when}: it says so, and again works`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends'), page = await show(browser, min, gang)
    await expect(links(page)).toContainText('1 ลิงก์')
    await lose(page, RPC('create_invite'), 'POST', answered)
    await copy(page).click()
    await expect(alert(page)).toContainText(OFFLINE)
    await expect(links(page)).toContainText(`${answered ? 2 : 1} ลิงก์`)
    await copy(page).click()
    await expect(said(page).filter({ hasText: 'คัดลอกลิงก์แล้ว' })).toBeVisible()
    await lose(page, RPC('revoke_invites'), 'POST', answered)
    await button(page, 'ยกเลิกลิงก์ทั้งหมด').click()
    await expect(alert(page)).toContainText(OFFLINE)
    if (!answered) await button(page, 'ยกเลิกลิงก์ทั้งหมด').click()
    await expect(links(page)).toContainText('ไม่มีลิงก์ที่ยังใช้ได้')
    expect(await rpc(min, 'count_invites', { group_id: gang })).toBe(0)
    await page.context().close()
  })

  test(`the connection is lost while a member is removed, ${when}: again, and only that one is out`, async ({ browser }) => {
    const pim = await signUp('พิม'), gang = await share(min, 'แก๊ง', 'friends', ton, pim), page = await show(browser, min, gang)
    await button(page, 'เอา ต้น ออกจากกลุ่ม').click()
    await lose(page, RPC('remove_member'), 'POST', answered)
    await question(page).getByRole('button', { name: 'เอาออก' }).click()
    await expect(question(page).getByRole('alert')).toContainText(OFFLINE)
    await question(page).getByRole('button', { name: 'เอาออก' }).click()
    await expect(question(page)).toHaveCount(0)
    await expect(page.locator('.members li')).toHaveCount(2)
    expect(await people(min, gang)).toEqual([min.id, pim.id].sort())
    await page.context().close()
  })

  test(`the connection is lost while leaving, ${when}: again, and only this group is left`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends', ton), other = await share(min, 'อีกแก๊ง', 'sky', ton), page = await show(browser, ton, gang)
    await button(page, 'ออกจากกลุ่ม').click()
    await lose(page, RPC('remove_member'), 'POST', answered)
    await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
    if (!answered) {
      await expect(question(page).getByRole('alert')).toContainText(OFFLINE)
      await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
    } // else a look finds that it is done
    await expect(page).toHaveURL('/')
    expect((await shared(ton)).map(g => g.id)).toEqual([other])
    await expect(page.getByText('ไม่เปิดให้คุณแล้ว')).toHaveCount(0)
    await page.context().close()
  })

  test(`the connection is lost while a group is deleted, ${when}: again, and only this group is gone`, async ({ browser }) => {
    const gang = await share(min, 'แก๊ง', 'friends'), other = await share(min, 'อีกแก๊ง', 'sky'), page = await show(browser, min, gang)
    await page.getByText('ลบกลุ่มนี้').click()
    await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
    await lose(page, RPC('delete_group'), 'POST', answered)
    await button(page, 'ลบกลุ่ม').click()
    if (!answered) {
      await expect(alert(page)).toContainText(OFFLINE)
      await button(page, 'ลบกลุ่ม').click()
    }
    await expect(page).toHaveURL('/')
    expect((await shared(min)).map(g => g.id)).toEqual([other])
    await expect(page.getByText('ไม่เปิดให้คุณแล้ว')).toHaveCount(0)
    await page.context().close()
  })
}

// ---------- removing, leaving, deleting
test('removing one of two people with the same name: the right one goes, their trips stay, and the links end', async ({ browser }) => {
  const twin = await signUp('ต้น'), gang = await share(min, 'แก๊ง', 'friends', ton)
  const token = await rpc(min, 'create_invite', { group_id: gang })
  await rpc(twin, 'join_group', { token })
  await put(twin, 'ทริปของแฝด', { group_id: gang })
  await put(twin, 'อีกทริปของแฝด', { group_id: gang })
  const page = await show(browser, min, gang)
  await expect(page.locator('.members li')).toHaveCount(3)
  await expect(page.locator('.members small').first()).toContainText('เข้ากลุ่ม')
  await button(page, 'เอา ต้น ออกจากกลุ่ม').nth(1).click()
  await expect(question(page)).toContainText('2 ทริปที่ต้นเพิ่มไว้จะยังอยู่ในกลุ่ม')
  await expect(question(page)).toContainText('ลิงก์ชวนทั้งหมด')
  await expect(question(page).getByRole('button', { name: 'ยกเลิก' })).toBeFocused()
  await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
  expect(await people(min, gang)).toHaveLength(3)
  await pause(page)
  await button(page, 'เอา ต้น ออกจากกลุ่ม').nth(1).click()
  await pause(page)
  await question(page).getByRole('button', { name: 'เอาออก' }).click()
  await expect(page.locator('.members li')).toHaveCount(2)
  await expect(heading(page)).toBeFocused()
  expect(await people(min, gang)).toEqual([min.id, ton.id].sort())
  expect(await titles(min)).toEqual(['ทริปของแฝด', 'อีกทริปของแฝด'])
  expect(await titles(twin)).toEqual([])
  expect(await rpc(null, 'invite_info', { token })).toEqual([])
  await expect(links(page)).toContainText('ไม่มีลิงก์ที่ยังใช้ได้')
  await page.context().close()
})

test('who leaves is told how many of their trips stay behind, can take a file, and sees the group no more', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton)
  await put(ton, 'ของต้น 1', { group_id: gang })
  await put(ton, 'ของต้น 2', { group_id: gang })
  await put(min, 'ของมิน', { group_id: gang })
  const page = await show(browser, ton, gang)
  await expect(screen(page)).toContainText('2 ทริปที่คุณเพิ่มไว้')
  const saved = page.waitForEvent('download')
  await button(page, 'ดาวน์โหลดทริป').click()
  expect(JSON.parse(await readFile(await (await saved).path(), 'utf8')).trips).toHaveLength(3)
  await button(page, 'ออกจากกลุ่ม').click()
  await expect(question(page)).toContainText('2 ทริปที่คุณเพิ่มไว้จะอยู่กับกลุ่มต่อ')
  await expect(question(page)).toContainText('คุณจะไม่เห็น แก้ หรือลบไม่ได้อีก')
  await pause(page)
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('checkbox')).toHaveCount(1)
  await expect(page.getByText('ไม่เปิดให้คุณแล้ว')).toHaveCount(0) // that is for whom it comes unasked
  expect(await kept(page)).not.toContain('ของมิน')
  expect(await titles(min)).toEqual(['ของต้น 1', 'ของต้น 2', 'ของมิน'])
  await page.goBack()
  await expect(page.locator('.group')).toHaveCount(0)
  await page.context().close()
})

test('a group is deleted only with the name typed, and with what the owner has been shown', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง ดำน้ำ', 'friends', ton)
  await put(min, 'หนึ่ง', { group_id: gang })
  await put(min, 'อ่านไม่ได้', { group_id: gang, tile_id: 'XX-1' })
  await put(min, 'ส่วนตัวของมิน')
  const page = await show(browser, min, gang), typed = page.getByLabel(/^พิมพ์ชื่อกลุ่ม/), del = button(page, 'ลบกลุ่ม')
  await page.getByText('ลบกลุ่มนี้').click()
  await expect(page.locator('.danger-zone')).toContainText('2 ทริป')
  await expect(page.locator('.danger-zone')).toContainText('2 คน')
  await expect(del).toBeDisabled()
  await typed.fill('แก๊ง')
  await expect(del).toBeDisabled()
  await typed.fill('แก๊ง ดำน้ำ')
  await put(ton, 'เพิ่งเพิ่ม', { group_id: gang })
  await del.click()
  await expect(alert(page)).toContainText('ยังไม่ได้ลบ')
  await expect(page.locator('.danger-zone')).toContainText('3 ทริป')
  await expect(typed).toHaveValue('')
  expect(await titles(min)).toHaveLength(4)
  const pim = await signUp('พิม')
  await rpc(pim, 'join_group', { token: await rpc(min, 'create_invite', { group_id: gang }) })
  await typed.fill('แก๊ง ดำน้ำ')
  await del.click()
  await expect(page.locator('.danger-zone')).toContainText('3 คน')
  const theirs = await device(browser, ton)
  await open(theirs)
  await expect(theirs.getByRole('checkbox', { name: /แก๊ง ดำน้ำ/ })).toBeVisible()
  await typed.fill('แก๊ง ดำน้ำ')
  await del.click()
  await expect(page).toHaveURL('/')
  expect(await shared(min)).toEqual([])
  expect(await titles(min)).toEqual(['ส่วนตัวของมิน'])
  await front(theirs)
  await expect(theirs.locator('.shut')).toContainText(SHUT('แก๊ง ดำน้ำ'))
  const close = theirs.locator('.shut').getByRole('button', { name: 'ปิด' }), at = (await close.boundingBox())!, around = (await theirs.locator('.shut').boundingBox())!
  expect(Math.min(at.width, at.height)).toBeGreaterThanOrEqual(44)
  expect(at.y + at.height).toBeLessThanOrEqual(around.y + around.height) // all of it is in the banner
  await close.click()
  await expect(theirs.locator('.shut')).toHaveCount(0)
  await expect(heading(theirs)).toBeFocused()
  await expect(theirs.getByRole('checkbox', { name: /แก๊ง ดำน้ำ/ })).toHaveCount(0)
  await theirs.context().close()
  await page.context().close()
})

// ---------- removed while the app is open
test('put out of a group, whatever screen is open says so plainly, and nothing of the group stays', async ({ browser }) => {
  const gang = await share(min, 'แก๊งลับ', 'friends', ton), trip = await put(min, 'ทริปลับ', { group_id: gang }), own = await put(ton, 'ทริปของต้นเอง', { group_id: gang })
  const paths = ['/', '/#list', '/p/TH-55', `/t/${trip.id}`, `/t/${own.id}/edit`, '/add/TH-55', '/account', `/g/${gang}`], pages: Page[] = []
  for (const path of paths) {
    const page = await device(browser, ton)
    await open(page, path === '/#list' ? '/' : path)
    if (path === '/#list') await button(page, 'ดูเป็นรายการ').click()
    await expect.poll(() => kept(page)).toContain('ทริปลับ')
    pages.push(page)
  }
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  for (const [i, page] of pages.entries()) {
    await front(page)
    await expect(page.getByText(SHUT('แก๊งลับ')).first(), paths[i]).toBeVisible()
    await expect(page.getByText(/เชื่อมต่อไม่ได้|ตรวจอินเทอร์เน็ต/), paths[i]).toHaveCount(0)
    await expect(page.getByText('ทริปลับ'), paths[i]).toHaveCount(0)
    expect(await kept(page), paths[i]).not.toMatch(/ทริปลับ|แก๊งลับ/)
    await page.context().close()
  }
})

test('put out of the group and then pressing something in it: a plain message, not one of the connection', async ({ browser }) => {
  const gang = await share(min, 'แก๊งลับ', 'friends', ton), page = await show(browser, ton, gang)
  await button(page, 'ออกจากกลุ่ม').click()
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await pause(page)
  await question(page).getByRole('button', { name: 'ออกจากกลุ่ม' }).click()
  await expect(page).toHaveURL('/') // out is out
  await page.context().close()
})

test('two tabs: what one does to the group the other shows once it comes to the front', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), one = await show(browser, min, gang), two = await one.context().newPage()
  await open(two, `/g/${gang}`)
  await expect(two.locator('.members li')).toHaveCount(2)
  await button(one, 'เอา ต้น ออกจากกลุ่ม').click()
  await pause(one)
  await question(one).getByRole('button', { name: 'เอาออก' }).click()
  await expect(one.locator('.members li')).toHaveCount(1)
  // the other still shows ต้น: pressing there takes nobody else out
  await button(two, 'เอา ต้น ออกจากกลุ่ม').click()
  await pause(two)
  await question(two).getByRole('button', { name: 'เอาออก' }).click()
  await expect(two.locator('.members li')).toHaveCount(1)
  expect(await people(min, gang)).toEqual([min.id])
  await one.getByText('ลบกลุ่มนี้').click()
  await one.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill('แก๊ง')
  await button(one, 'ลบกลุ่ม').click()
  await expect(one).toHaveURL('/')
  await front(two)
  await expect(heading(two)).toHaveText('เปิดกลุ่มนี้ไม่ได้')
  await one.context().close()
})

// ---------- names
test('names of groups and people are only text, and turn nothing around', async ({ browser }) => {
  const nasty = '<img src=x onerror=window.hit=1>', bad = await signUp('"><script>window.hit=1</script>'), gang = await share(min, nasty, 'purple', bad)
  const page = await show(browser, min, gang)
  await expect(heading(page)).toHaveText(nasty)
  await expect(page.locator('.members bdi').nth(1)).toHaveText('"><script>window.hit=1</script>')
  await page.getByRole('button', { name: /^เอา "><script>/ }).click()
  await expect(question(page).locator('bdi').first()).toHaveText('"><script>window.hit=1</script>')
  await question(page).getByRole('button', { name: 'ยกเลิก' }).click()
  await page.getByText('ลบกลุ่มนี้').click()
  await page.getByLabel(/^พิมพ์ชื่อกลุ่ม/).fill(nasty)
  await expect(button(page, 'ลบกลุ่ม')).toBeEnabled()
  expect(await page.evaluate('window.hit')).toBeUndefined()
  await expect(page.locator('main img, main script')).toHaveCount(0)
  const long = await share(min, 'ก'.repeat(40), 'sky')
  await open(page, `/g/${long}`)
  await expect(heading(page)).toHaveText('ก'.repeat(40))
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(page.viewportSize()!.width)
  await page.context().close()
})

test('the people of the group come first under ไปกับใคร, and change with the group', async ({ browser }) => {
  const pim = await signUp('พิม'), gang = await share(min, 'แก๊ง', 'friends', ton, pim)
  await put(min, 'เก่า', { people: ['นิด', 'ต้น'] })
  const page = await device(browser, min)
  await open(page, '/add/TH-55')
  const names = page.locator('.names').first().locator('label')
  await expect(names).toHaveText([/นิด/, /ต้น/]) // of the private group nobody
  await page.locator('.group-cards label').filter({ hasText: 'แก๊ง' }).click()
  await expect(names).toHaveText([/ต้น/, /พิม/, /นิด/])
  await names.filter({ hasText: 'พิม' }).click()
  await page.getByLabel('ชื่อทริป').fill('ไปด้วยกัน')
  await page.getByLabel('วันไป').fill('2025-03-01')
  await button(page, 'วางหมุด').click()
  await expect(page).toHaveURL('/')
  expect(await call(ton, 'GET', '/rest/v1/trips?select=people')).toEqual([{ people: ['พิม'] }])
  expect(gang).toBeTruthy()
  await page.context().close()
})

test('the groups are listed in the account and lead to their pages, as does the group of a trip', async ({ browser }) => {
  const gang = await share(min, 'แก๊ง', 'friends', ton), trip = await put(min, 'ทริป', { group_id: gang }), page = await device(browser, min)
  await open(page, '/account')
  await page.getByRole('link', { name: 'แก๊ง' }).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  await page.goBack()
  await expect(page.getByRole('link', { name: 'แก๊ง' })).toBeFocused()
  await open(page, `/t/${trip.id}`)
  await page.getByRole('link', { name: 'แก๊ง' }).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  await page.context().close()
})
