import { expect, type Page, test } from '@playwright/test'
import { PROJECT, SIGN_IN_PORT } from '../playwright.config.ts'
import { map, tapTile } from './helpers.ts'

// The app with a project that does not exist: everything a person who is not signed in can meet. The rest is in account/.
const SITE = `http://localhost:${SIGN_IN_PORT}`
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const google = (page: Page) => button(page, 'เข้าสู่ระบบด้วย Google')
const problem = (page: Page) => page.locator('.sign-in').getByRole('alert')
const pause = (page: Page) => page.waitForTimeout(550) // sooner it would be the second tap of a double one
const keys = (page: Page) => page.evaluate<string[]>('Object.keys(localStorage).sort()')
const TRIP = { id: 't1', title: 'เดินช้าๆ', tileId: 'TH-55', group: 'solo', start: '2025-01-01', end: '2025-01-02', people: [], stops: [], note: '' }
const RAW = JSON.stringify([TRIP])
const seed = (page: Page) => page.addInitScript(`localStorage.trips ??= ${JSON.stringify(RAW)}`)
/** Somebody who has an account and the last copy of it, but whose session has ended. */
const known = (page: Page, trips: object[] = [TRIP]) => page.addInitScript(([user, book]) => {
  localStorage['account.user'] ??= user
  localStorage['account.book'] ??= book
}, ['me', JSON.stringify({ me: { id: 'me', name: 'มิน' }, groups: [{ id: 'g1', name: 'ส่วนตัว', color: 'solo', private: true, owner: 'me' }], trips: trips.map(t => ({ ...t, group: 'g1', createdBy: 'me', updatedAt: '', sourceId: 't' })), unreadable: [] })])
const to = (page: Page, path: string, from = '/') => page.evaluate(`history.pushState({ depth: 1, from: ${JSON.stringify(from)} }, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)
const raw = (page: Page) => page.evaluate('localStorage.trips')
async function open(page: Page, path = '/', site = SITE) {
  await page.goto(site + path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
function requests(page: Page) {
  const urls: string[] = []
  page.on('request', r => urls.push(r.url()))
  return urls
}
/** Stands in for the sign-in server: sends the browser back with answer, as it does after Google. */
async function answerWith(page: Page, answer: string) {
  const asked: URL[] = []
  await page.route(`${PROJECT}/auth/v1/authorize?**`, route => {
    const url = new URL(route.request().url())
    asked.push(url)
    return route.fulfill({ status: 302, headers: { location: url.searchParams.get('redirect_to') + answer } })
  })
  return asked
}

for (const path of ['/', '/p/TH-55', '/t/t1', '/t/t1/edit', '/add', '/add/TH-10', '/account', '/account/move', '/nowhere']) {
  test(`signed out there is only the way in, nothing is asked of another host and the sign-in code is not loaded: ${path}`, async ({ page, hasTouch }) => {
    const urls = requests(page)
    await seed(page)
    await open(page, path)
    await expect(google(page)).toBeVisible()
    await expect(page).toHaveTitle('เข้าสู่ระบบ · Trip Tracker')
    await expect(page.locator('.sign-in')).toContainText('ยังไม่มีบัญชี เปิดลิงก์เชิญจากเจ้าของแอปก่อน')
    await expect(page.getByRole('button')).toHaveCount(1) // none to go back or on, and none of the map
    expect(await page.content()).not.toContain('เดินช้าๆ')
    await tapTile(page, 'TH-55', hasTouch)
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(`document.activeElement === document.body || !!document.activeElement.closest('.sign-in')`)).toBe(true)
    }
    await expect(page).toHaveURL(SITE + path)
    await expect(google(page)).toBeVisible()
    expect(urls.filter(u => !u.startsWith(SITE) && !u.startsWith('data:'))).toEqual([])
    expect(urls.filter(u => /\/assets\/account/.test(u))).toEqual([])
    expect(await keys(page)).toEqual(['trips'])
    expect(await raw(page)).toBe(RAW)
  })
}

test('the address of a group asks to sign in and leads back to it; the sign-in code is not loaded before', async ({ page }) => {
  const urls = requests(page), group = '/g/0b6a3ed0-0000-4000-8000-000000000000'
  await open(page, group)
  await expect(google(page)).toBeVisible()
  await expect(page).toHaveTitle('เข้าสู่ระบบ · Trip Tracker')
  expect(urls.filter(u => /\/assets\/account/.test(u))).toEqual([])
  const asked = await answerWith(page, '?error=access_denied')
  await google(page).click()
  await expect(problem(page)).toContainText('ยกเลิก')
  expect(new URL(asked[0].searchParams.get('redirect_to')!).pathname).toBe(group)
})

test('an invitation whose server does not answer says so, keeps the link out of the address, and later leads to the way in', async ({ page }) => {
  await seed(page)
  const urls = requests(page), token = 'k'.repeat(43)
  await open(page, `/i?openExternalBrowser=1#${token}`)
  await expect(page.locator('.invitation').getByRole('alert')).toContainText('ตรวจอินเทอร์เน็ต')
  await expect(page).toHaveURL(`${SITE}/i`)
  expect(urls.filter(u => u.includes(token) || !u.startsWith(SITE) && !u.startsWith(PROJECT) && !u.startsWith('data:'))).toEqual([])
  await button(page, 'ไว้ทีหลัง').click()
  await expect(page).toHaveURL(`${SITE}/`)
  await expect(google(page)).toBeVisible()
  await expect(problem(page)).toHaveCount(0)
  expect(await keys(page)).toEqual(['trips'])
  expect(await raw(page)).toBe(RAW)
})

test('without a project there is no button, and its address shows the map', async ({ page, baseURL }) => {
  await open(page, '/', baseURL)
  await expect(button(page, 'เพิ่มทริปแรก')).toBeVisible()
  await expect(button(page, 'เข้าสู่ระบบ')).toHaveCount(0)
  await open(page, `/i#${'k'.repeat(43)}`, baseURL)
  await expect(heading(page)).toHaveText('Trip Tracker')
  await open(page, '/account?code=x', baseURL)
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(google(page)).toHaveCount(0)
})

test('the sample trips have no account', async ({ page }) => {
  await open(page, '/?demo')
  await expect(button(page, 'ดูเป็นรายการ')).toBeVisible()
  await expect(page.locator('#account')).toHaveCount(0)
  await open(page, '/account?demo')
  await expect(google(page)).toHaveCount(0)
})

test('the screen and the button of the account fit, also on a small phone', async ({ page, browser }) => {
  await seed(page)
  const mine = await browser.newPage({ viewport: page.viewportSize() })
  await known(mine)
  for (const width of [320, page.viewportSize()!.width]) {
    for (const p of [page, mine]) {
      await p.setViewportSize({ width, height: page.viewportSize()!.height })
      await open(p)
      expect(await p.evaluate('document.documentElement.scrollWidth')).toBe(width)
    }
    await expect(page.getByText('ทุกทริปที่เคยไป อยู่บนแผนที่เดียวกัน')).toBeVisible()
    await expect(page.getByRole('textbox')).toHaveCount(0) // no e-mail
    await expect(google(page)).toBeInViewport({ ratio: 1 })
    expect((await google(page).boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const box = (await button(mine, 'บัญชีของ มิน').boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    await expect(mine.getByText('1 จาก 77 จังหวัด')).toBeInViewport({ ratio: 1 })
  }
  await button(mine, 'บัญชีของ มิน').click()
  await expect(mine).toHaveURL(`${SITE}/account`)
  await expect(heading(mine)).toBeFocused()
  await pause(mine)
  await button(mine, 'ย้อนกลับ').click()
  await expect(button(mine, 'บัญชีของ มิน')).toBeFocused()
  await mine.close()
})

test('Google is asked with PKCE and the page the person came from; a cancelled sign-in keeps what was typed', async ({ page }) => {
  await seed(page)
  await known(page)
  await open(page, '/add/TH-10')
  await page.getByLabel('ชื่อทริป').fill('พิมพ์ค้างไว้')
  await to(page, '/account', '/add/TH-10')
  const asked = await answerWith(page, '?error=access_denied&error_code=x&error_description=%3Cb%3EFOREIGN%3C%2Fb%3E#error=access_denied&error_description=FOREIGN')
  await google(page).click()
  await expect(problem(page)).toHaveText('ยังไม่ได้เข้าสู่ระบบ เพราะยกเลิกที่หน้าของ Google')
  await expect(page.getByText('FOREIGN')).toHaveCount(0)
  await expect(page).toHaveURL(`${SITE}/account`) // nothing of the answer stays in the address
  const q = asked[0].searchParams
  expect(q.get('provider')).toBe('google')
  expect(q.get('redirect_to')).toBe(`${SITE}/add/TH-10`)
  expect(q.get('code_challenge')).toMatch(/^[\w-]{43}$/)
  expect(q.get('code_challenge_method')).toBe('s256')
  expect(q.get('prompt')).toBe('select_account') // else a shared phone goes on with the last person
  expect(q.get('scopes')).toBeNull()
  await pause(page)
  await button(page, 'ย้อนกลับ').click()
  await expect(page).toHaveURL(`${SITE}/add/TH-10`)
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('พิมพ์ค้างไว้')
  expect(await raw(page)).toBe(RAW)
})

test('an error of the server is told from a cancelled sign-in', async ({ page }) => {
  await open(page, '/account')
  await answerWith(page, '#error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange')
  await google(page).click()
  await expect(problem(page)).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')
  await expect(page).toHaveURL(`${SITE}/account`)
})

// as the sign-in server sends it, see supabase/migrations: in both places, without a code
const REFUSED = 'error=server_error&error_code=&error_description=email_not_allowed', NOT_LISTED = 'อีเมลนี้ยังไม่มีบัญชี ต้องสมัครผ่านลิงก์เชิญจากเจ้าของแอป'
for (const answer of [`?${REFUSED}#${REFUSED}&sb=`, `?${REFUSED}`, `#${REFUSED}&sb=`]) {
  test(`whose address is not allowed is told, and may choose another account: ${answer}`, async ({ page }) => {
    await seed(page)
    await open(page, '/add/TH-10')
    const asked = await answerWith(page, answer)
    for (const times of [1, 2]) {
      await google(page).click()
      await expect.poll(() => asked.length).toBe(times)
      await expect(problem(page)).toHaveText(NOT_LISTED)
      expect(asked[times - 1].searchParams.get('prompt')).toBe('select_account')
      expect(asked[times - 1].searchParams.get('redirect_to')).toBe(`${SITE}/add/TH-10`) // the page that was opened first
      await expect(page).toHaveURL(`${SITE}/account`)
      await expect(page.locator('body')).not.toContainText('email_not_allowed')
    }
    expect(await keys(page)).toEqual(['trips'])
    expect(await raw(page)).toBe(RAW)
  })
}

test('a refusal that nobody here asked for says nothing about an address', async ({ page }) => {
  await open(page, `/?${REFUSED}`)
  await expect(problem(page)).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')
})

for (const from of ['//evil.example/x', 'https://evil.example/', '/\\evil.example', 'javascript:alert(1)', 7]) {
  test(`only an address of this site is returned to: ${from}`, async ({ page }) => {
    await open(page)
    await page.evaluate(`history.pushState({ depth: 1, from: ${JSON.stringify(from)} }, '', '/account'); dispatchEvent(new PopStateEvent('popstate'))`)
    const asked = await answerWith(page, '?error=access_denied')
    await google(page).click()
    await expect(problem(page)).toBeVisible()
    expect(new URL(asked[0].searchParams.get('redirect_to')!).origin).toBe(SITE)
  })
}

test('a code from elsewhere signs nobody in and is not sent on', async ({ page }) => {
  const urls = requests(page)
  await seed(page)
  await open(page, '/t/t1?code=5f0a')
  await expect(problem(page)).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')
  await expect(page).toHaveURL(`${SITE}/account`)
  expect(urls.filter(u => u.startsWith(PROJECT))).toEqual([])
  await page.goBack()
  await expect(page).toHaveURL(`${SITE}/t/t1`)
  await expect(google(page)).toBeVisible()
  expect(await raw(page)).toBe(RAW)
  expect((await keys(page)).filter(k => k !== 'trips')).toEqual([])
})

test('when the sign-in code cannot be loaded the screen says so', async ({ page }) => {
  await open(page, '/account')
  await page.route('**/assets/account*.js', route => route.abort())
  await google(page).click()
  await expect(problem(page)).toHaveText('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง หรือโหลดหน้านี้ใหม่')
  await expect(google(page)).toBeEnabled()
})

/** The form of a new trip, in a tab whose code file is gone: a release has taken its place. */
async function miss(page: Page) {
  await known(page)
  await page.route('**/assets/account*.js', route => route.fulfill({ status: 404 }))
  await open(page, '/add/TH-10')
  await button(page, 'วางหมุด').waitFor()
}
/** What a reload at this moment would keep. */
const wouldKeep = (page: Page) => page.evaluate<string | null>(`dispatchEvent(new PageTransitionEvent('pagehide')), sessionStorage.getItem('account.typed')`)

test('a reload where the code was never missed keeps nothing', async ({ page }) => {
  await known(page)
  await page.route('**/assets/account*.js', () => {}) // on its way
  await open(page, '/add/TH-10')
  await page.getByLabel('ชื่อทริป').fill('ทะเล')
  expect(await wouldKeep(page)).toBeNull()
  await page.reload()
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('')
  expect(await page.evaluate('sessionStorage.length')).toBe(0)
})

test('a tab without the code keeps only what was typed or changed', async ({ page }) => {
  await miss(page)
  expect(await wouldKeep(page)).toBeNull()
  await to(page, '/t/t1/edit')
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('เดินช้าๆ')
  expect(await wouldKeep(page)).toBeNull() // opened, and nothing changed
  await page.getByLabel('ชื่อทริป').fill('แก้แล้ว')
  expect(await wouldKeep(page)).toContain('แก้แล้ว')
})

test('the reload of a tab without the code leaves the sign-in of another tab alone', async ({ page }) => {
  await miss(page)
  await page.getByLabel('ชื่อทริป').fill('พิมพ์ค้างไว้')
  await page.evaluate(`localStorage['account.session-code-verifier'] = '"x"'`) // the other tab is at Google
  await page.reload()
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('พิมพ์ค้างไว้')
  expect(await keys(page)).toContain('account.session-code-verifier')
})

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
test.describe('in the browser of LINE', () => {
  test.use({ userAgent: `${PHONE} Safari Line/15.2.1` })
  test('the page is offered in the browser of the phone', async ({ page }) => {
    await open(page)
    await expect(page.getByText('LINE เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้')).toBeVisible()
    await expect(google(page)).toHaveCount(0)
    const link = page.getByRole('link', { name: 'เปิดในเบราว์เซอร์' })
    await expect(link).toHaveAttribute('href', `${SITE}/account?openExternalBrowser=1`)
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  })
})
for (const [app, agent] of [['Facebook', `${PHONE} Mobile/22B83 [FBAN/FBIOS;FBAV/490.0.0]`], ['Facebook', `${PHONE} [FB_IAB/FB4A;FBAV/490.0.0]`], ['Instagram', `${PHONE} Mobile/22B83 Instagram 360.0.0`]]) {
  test.describe(`in the browser of ${app}: ${agent.slice(-24)}`, () => {
    test.use({ userAgent: agent })
    test('the link can be copied', async ({ page }) => {
      await page.addInitScript(`navigator.clipboard.writeText = async t => { if (window.refuse) throw new Error('no'); window.copied = t }`)
      await open(page)
      await expect(page.getByText('แอปนี้เปิดหน้าเข้าสู่ระบบของ Google ไม่ได้')).toBeVisible()
      await expect(google(page)).toHaveCount(0)
      await button(page, 'คัดลอกลิงก์').click()
      await expect(page.getByText('คัดลอกแล้ว เปิด Safari หรือ Chrome แล้ววางลิงก์')).toBeVisible()
      expect(await page.evaluate('copied')).toBe(`${SITE}/account`)
      await page.evaluate('window.refuse = true')
      await button(page, 'คัดลอกลิงก์').click()
      await expect(page.locator('.sign-in')).toContainText(`${SITE}/account`) // to be copied by hand
    })
  })
}

const MANY = Array.from({ length: 77 }, (_, i) => ({ ...TRIP, id: `t${i}`, tileId: `TH-${i + 10}` }))
test('the title keeps to one line, with the button and without it', async ({ page, baseURL }) => {
  await known(page, MANY)
  await page.addInitScript(`localStorage.trips ??= ${JSON.stringify(JSON.stringify(MANY))}`)
  for (const width of [320, 390, 900, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const [url, buttons] of [[`${SITE}/`, 1], [`${baseURL}/`, 0], [`${SITE}/?demo`, 0]] as const) {
      await page.goto(url)
      await expect(page.locator('#account')).toHaveCount(buttons)
      expect((await heading(page).boundingBox())!.height, `${url} at ${width}`).toBeLessThan(40)
      expect(await page.evaluate('document.documentElement.scrollWidth')).toBe(width)
    }
  }
})

test('many companions of the newest trip do not lie over the button', async ({ page }) => {
  await known(page, [{ ...TRIP, people: ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'] }])
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    await open(page)
    await expect(page.getByText('+3')).toBeVisible()
    await button(page, 'บัญชีของ มิน').click()
    await expect(page).toHaveURL(`${SITE}/account`)
  }
})

test('a browser without the newest functions of addresses can sign in', async ({ page }) => {
  await page.addInitScript('delete URL.canParse; delete URLSearchParams.prototype.size')
  const asked = await answerWith(page, '?error=access_denied')
  await open(page, '/account')
  await google(page).click()
  await expect(problem(page)).toHaveText('ยังไม่ได้เข้าสู่ระบบ เพราะยกเลิกที่หน้าของ Google')
  expect(asked).toHaveLength(1)
  await open(page, '/?error=access_denied')
  await expect(page).toHaveURL(`${SITE}/account`)
})

test('the copy of what was typed goes when signing in does not start, and when the person goes back', async ({ page }) => {
  await open(page, '/account')
  await page.route('**/assets/account*.js', route => route.abort())
  await google(page).click()
  await expect(problem(page)).toHaveText('เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง หรือโหลดหน้านี้ใหม่')
  expect(await page.evaluate('sessionStorage.length')).toBe(0)

  await page.unroute('**/assets/account*.js')
  await known(page)
  await open(page, '/add/TH-10')
  await page.getByLabel('ชื่อทริป').fill('ทะเล')
  await to(page, '/account', '/add/TH-10')
  await page.route(`${PROJECT}/auth/v1/authorize?**`, route => route.fulfill({ status: 204 })) // the browser stays on the page
  const asked = page.waitForRequest(/authorize/)
  await google(page).click()
  await asked
  expect(await page.evaluate(`sessionStorage.getItem('account.typed')`)).toContain('ทะเล')
  await button(page, 'ย้อนกลับ').click()
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('ทะเล')
  expect(await page.evaluate('sessionStorage.length')).toBe(0)
})

test('an address that begins with two slashes does not leave the page stuck', async ({ page }) => {
  await page.goto(`${SITE}//x/?code=1`)
  await expect(problem(page)).toHaveText('เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง')
  await page.evaluate(`localStorage['account.session-code-verifier'] = '"x"'`)
  await page.route(`${PROJECT}/**`, route => route.abort())
  await page.goto(`${SITE}//x/?code=1`)
  await expect(problem(page)).toBeVisible()
})

test('an old error is gone when the screen is opened again', async ({ page }) => {
  await known(page)
  await answerWith(page, '?error=access_denied')
  await open(page, '/account')
  await google(page).click()
  await expect(problem(page)).toBeVisible()
  await pause(page)
  await button(page, 'ย้อนกลับ').click()
  await expect(page.locator('.sign-in')).toHaveCount(0)
  await to(page, '/account')
  await expect(google(page)).toBeVisible()
  await expect(problem(page)).toHaveCount(0)
})

test('the button tells that it works, and takes the old error away', async ({ page }) => {
  await open(page, '/?error=access_denied')
  await expect(problem(page)).toBeVisible()
  let go = () => {}
  const gate = new Promise<void>(open => { go = open })
  await page.route('**/assets/account*.js', async route => {
    await gate
    await route.abort()
  })
  await google(page).click()
  await expect(button(page, 'กำลังเปิดหน้าของ Google…')).toBeVisible()
  await expect(problem(page)).toHaveCount(0)
  go()
  await expect(google(page)).toBeVisible()
})

test('coming back from Google with the back button leaves nothing of the way there', async ({ page }) => {
  await page.route(`${PROJECT}/auth/v1/authorize?**`, route => route.fulfill({ contentType: 'text/html', body: 'Google' }))
  await open(page, '/account')
  await google(page).click()
  await expect(page.getByText('Google', { exact: true })).toBeVisible()
  await page.goBack()
  await expect(google(page)).toBeVisible()
  expect(await keys(page)).toEqual([])
  expect(await page.evaluate('sessionStorage.length')).toBe(0)
})

test('leaving the screen while the button still loads does not leave for Google later', async ({ page }) => {
  const asked = await answerWith(page, '?error=access_denied')
  await open(page, '/account')
  let go = () => {}
  const gate = new Promise<void>(open => { go = open })
  await page.route('**/assets/account*.js', async route => {
    await gate
    await route.continue()
  })
  await google(page).click()
  await to(page, '/i') // an invitation in the history of the tab: all else shows this screen
  const loaded = page.waitForResponse('**/assets/account*.js')
  go()
  await (await loaded).finished()
  await page.waitForTimeout(500)
  expect(asked).toEqual([])
  await expect(page).toHaveURL(`${SITE}/i`)
})
