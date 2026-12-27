import { type Browser, expect, type Page, test } from '@playwright/test'
import { API, button, call, codeFor, device, front, google, heading, hold, keys, kept, open, ownApp, pause, type Person, put, rpc, share, signUp, stranger, to } from './people.ts'

// What a person meets who is sent a link into a group.
const OTHERS = 'ลิงก์นี้ใช้ได้เฉพาะคนที่มีบัญชีแล้ว อีเมลนี้ยังไม่มีบัญชี ต้องสมัครผ่านลิงก์เชิญจากเจ้าของแอป' // told by a link that lets nobody sign up
const DEAD = 'ลิงก์นี้ใช้ไม่ได้', JOIN = 'เข้าร่วมกลุ่ม', LATER = 'ไว้ทีหลัง'
const path = (token: string) => `/i?openExternalBrowser=1#${token}`
const alert = (page: Page) => page.locator('.invitation').getByRole('alert')
const members = async (group: string): Promise<string[]> => (await call(min, 'GET', `/rest/v1/members?select=user_id&group_id=eq.${group}`)).map((m: { user_id: string }) => m.user_id)
const isIn = async (who: Person) => (await members(gang)).includes(who.id)
const DEVICE = JSON.stringify([{ id: 'd1', title: 'ทริปในเครื่อง', tileId: 'TH-10', group: 'family', start: '2024-01-01', end: '2024-01-02', people: [], stops: [], note: '' }])
const EXPIRE = `{ const s = JSON.parse(localStorage['account.session']); localStorage['account.session'] = JSON.stringify({ ...s, expires_at: 1, refresh_token: 'gone' }) }`
async function show(page: Page, link = token) {
  await open(page, path(link))
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
}

let min: Person, ton: Person, gang: string, token: string
test.beforeEach(async () => {
  [min, ton] = await Promise.all([signUp('มิน'), signUp('ต้น')])
  gang = await share(min, 'แก๊งดำน้ำ', 'sky')
  await rpc(min, 'revoke_invites', { group_id: gang })
  token = await rpc(min, 'create_invite', { group_id: gang })
  await put(min, 'ทริปเก่าของแก๊ง', { group_id: gang })
})

test('signed out: who invites, into what, how many are there, and what joining means; nothing else, and the token goes nowhere', async ({ page }) => {
  const seen: string[] = []
  page.on('request', r => {
    if (!r.url().includes('/rest/v1/rpc/')) seen.push(r.postData() ?? '')
    seen.push(r.url(), JSON.stringify(r.headers()))
  })
  page.on('console', m => seen.push(m.text()))
  await show(page)
  const text = page.locator('.invitation')
  for (const words of ['สมาชิก 1 คน', 'ทริปเก่า', 'ต้องเข้าสู่ระบบด้วย Google ก่อน']) await expect(text).toContainText(words)
  await expect(text).not.toContainText('อีเมล')
  await expect(text).not.toContainText('ทริปเก่าของแก๊ง')
  await expect(page).toHaveURL('/i')
  await expect(page).toHaveTitle('คำชวนเข้ากลุ่ม · Trip Tracker')
  expect(await page.evaluate('JSON.stringify(localStorage)')).not.toContain(token)
  await page.reload()
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
  await page.route(`${API}/**`, route => route.abort())
  await page.reload()
  await expect(alert(page)).toContainText('ตรวจอินเทอร์เน็ต')
  seen.push(await page.locator('body').innerText(), await page.title())
  await page.unroute(`${API}/**`)
  await button(page, 'ลองใหม่').click()
  await expect(button(page, JOIN)).toBeVisible()
  await pause(page)
  await button(page, LATER).click()
  await expect(page).toHaveURL('/')
  await expect(heading(page)).toHaveText('Trip Tracker')
  expect(await kept(page)).not.toContain(token)
  expect(seen.filter(s => s.includes(token))).toEqual([])
  expect(await members(gang)).toEqual([min.id])
  expect(await keys(page)).toEqual([])
})

test('the whole way of somebody new: press, sign in, joined, the group opens, and the trips of the device are offered', async ({ page }) => {
  await page.addInitScript(`localStorage.trips ??= ${JSON.stringify(DEVICE)}`)
  await google(page, ton)
  const urls: string[] = []
  page.on('request', r => urls.push(r.url()))
  await show(page)
  await expect(page.locator('.home')).not.toBeVisible()
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
  await expect(page.locator('.members li')).toHaveCount(2)
  await expect(page.getByText('เข้ากลุ่มแล้ว')).toBeVisible()
  await expect(page.getByText('มี 1 ทริปอยู่ในเครื่องนี้ ยังไม่ได้ย้ายขึ้นบัญชี').first()).toBeVisible()
  await expect(button(page, 'ย้ายขึ้นบัญชี')).toBeVisible()
  expect(await isIn(ton)).toBe(true)
  expect(await kept(page)).not.toContain(token)
  expect(urls.filter(u => u.includes(token))).toEqual([])
  expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)
  await page.goBack()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('checkbox', { name: /แก๊งดำน้ำ/ })).toBeChecked()
  await expect(page.locator('.notices')).toContainText('มี 1 ทริปอยู่ในเครื่องนี้')
})

test('signed in: opening joins nobody, pressing does; later leads to the map', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  await expect(page.locator('.invitation')).toContainText('ต้น')
  await page.reload()
  await expect(button(page, JOIN)).toBeVisible()
  await pause(page)
  await button(page, LATER).click()
  await expect(page).toHaveURL('/')
  expect(await isIn(ton)).toBe(false)
  await show(page)
  await pause(page)
  await button(page, JOIN).dblclick()
  await expect(page).toHaveURL(`/g/${gang}`)
  await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
  expect(await members(gang)).toHaveLength(2)
  await page.context().close()
})

test('a wrong, a cut, an expired and a revoked link say the same, signed in or not', async ({ browser, page }) => {
  const revoked = await rpc(min, 'create_invite', { group_id: gang })
  await rpc(min, 'revoke_invites', { group_id: gang })
  const old = await rpc(min, 'create_invite', { group_id: gang })
  const { execFileSync } = await import('node:child_process')
  execFileSync('pnpm', ['exec', 'supabase', 'db', 'query', `update public.invites set expires_at = now() where token_hash = sha256('${old}')`], { stdio: 'ignore', env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } })
  const mine = await device(browser, ton), texts: string[] = []
  for (const p of [page, mine]) for (const link of [revoked, old, 'x'.repeat(43), revoked.slice(0, 20), '%E0%A4%A', '']) {
    await p.goto('/account') // a new page for each: only the part after # changes
    await open(p, path(link))
    await expect(heading(p)).toHaveText(DEAD)
    await expect(button(p, JOIN)).toHaveCount(0)
    texts.push(await p.locator('.invitation').innerText())
    expect(await p.evaluate('JSON.stringify(sessionStorage)')).not.toContain(link || 'token')
    await expect(p).toHaveURL('/i')
  }
  expect(new Set(texts).size).toBe(1)
  await button(page, 'ไปที่แผนที่').click()
  await expect(page).toHaveURL('/')
  await mine.context().close()
})

test('who is in the group already goes straight to it: the owner and a member', async ({ browser }) => {
  await rpc(ton, 'join_group', { token })
  for (const who of [min, ton]) {
    const page = await device(browser, who)
    await open(page, path(token))
    await expect(page).toHaveURL(`/g/${gang}`)
    await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
    await expect(page.getByText('เข้ากลุ่มแล้ว')).toHaveCount(0)
    expect(await kept(page)).not.toContain(token)
    await page.context().close()
  }
  expect(await members(gang)).toHaveLength(2)
})

test('a link works for more than one person; whoever is removed cannot come back by it, only by a new one', async ({ browser }) => {
  const pim = await signUp('พิม')
  for (const who of [ton, pim]) {
    const page = await device(browser, who)
    await show(page)
    await button(page, JOIN).click()
    await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
    await page.context().close()
  }
  expect(await members(gang)).toHaveLength(3)
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  const page = await device(browser, ton)
  await open(page, path(token))
  await expect(heading(page)).toHaveText(DEAD)
  await page.goto('/account')
  await show(page, await rpc(min, 'create_invite', { group_id: gang }))
  await button(page, JOIN).click()
  await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
  expect(await isIn(ton)).toBe(true)
  await page.context().close()
})

// ---------- not listed
test('Google says yes and the list says no: the invitation says what is missing, and goes on once there is a link of the owner of the app', async ({ page }) => {
  let listed = false // or the owner has made a link: the server lets everybody in then
  await page.route(`${API}/auth/v1/authorize?**`, route => {
    const q = new URL(route.request().url()).searchParams, no = 'error=server_error&error_code=&error_description=email_not_allowed'
    return route.fulfill({ status: 302, headers: { location: q.get('redirect_to') + (listed ? `?code=${codeFor(ton, q.get('code_challenge')!)}` : `?${no}#${no}&sb=`) } })
  })
  await show(page)
  await button(page, JOIN).click()
  await expect(alert(page)).toHaveText(OTHERS)
  await expect(page).toHaveURL('/i')
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
  expect(await members(gang)).toHaveLength(1)
  await page.reload() // later, in the same tab
  await expect(button(page, JOIN)).toBeVisible()
  await expect(alert(page)).toHaveCount(0)
  await page.goto('/account')
  await show(page) // or through the same link
  listed = true
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  expect(await isIn(ton)).toBe(true)
})

test('cancelled at Google: told on the invitation, which stays', async ({ page }) => {
  await page.route(`${API}/auth/v1/authorize?**`, route => route.fulfill({ status: 302, headers: { location: `${new URL(route.request().url()).searchParams.get('redirect_to')}?error=access_denied` } }))
  await show(page)
  await button(page, JOIN).click()
  await expect(alert(page)).toContainText('ยกเลิกที่หน้าของ Google')
  await expect(alert(page)).not.toContainText('เจ้าของแอป')
  await expect(button(page, JOIN)).toBeVisible()
})

// ---------- without an account
const NONE = 'อีเมลนี้ยังไม่มีบัญชี ต้องสมัครผ่านลิงก์เชิญจากเจ้าของแอป', RPC = `${API}/rest/v1/rpc`
const signedOut = async (page: Page) => {
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  await expect(page.locator('.sign-in').getByRole('alert')).toHaveText(NONE)
  await expect.poll(() => keys(page)).toEqual([])
}
/** Until the reading has said that there is no account. */
const refused = (page: Page) => page.waitForResponse(r => r.url().endsWith('/ensure_account') && r.status() === 403)

test.describe('with a link of the owner of the app', () => {
  let end: () => void, new_: Person
  test.beforeEach(async () => {
    end = ownApp(min)
    new_ = await stranger('ใหม่')
  })
  test.afterEach(() => end())

  test('somebody new presses, signs in, and has an account and the group; a second tab harms nothing', async ({ page }) => {
    const other = await page.context().newPage()
    await open(other)
    await google(page, new_)
    await show(page)
    const join = await hold(page, `${RPC}/join_group`), heard = [refused(page), refused(other)]
    await button(page, JOIN).click()
    await Promise.all([join.asked, ...heard])
    await expect(other.locator('.sign-in').getByRole('alert')).toHaveText(NONE)
    await page.waitForTimeout(500)
    await expect(page.locator('.invitation')).toContainText('กำลังเข้าร่วมกลุ่ม')
    await expect(alert(page)).toHaveCount(0)
    join.release()
    await expect(page).toHaveURL(`/g/${gang}`)
    await expect(page.getByText('เข้ากลุ่มแล้ว')).toBeVisible()
    expect(await isIn(new_)).toBe(true)
    await page.goBack()
    await expect(button(page, 'บัญชีของ ใหม่')).toBeVisible()
    await expect(page.locator('.groups label')).toHaveCount(2) // and a private one
    await front(other)
    await expect(button(other, 'บัญชีของ ใหม่')).toBeVisible()
  })

  test('the connection is lost while joining: it says so, a look at the account ends nothing, and pressing again works', async ({ page }) => {
    await google(page, new_)
    await page.route(`${RPC}/join_group`, route => route.abort())
    await show(page)
    await button(page, JOIN).click()
    await expect(alert(page)).toContainText('กดอีกครั้ง')
    const heard = refused(page)
    await front(page)
    await heard
    await page.waitForTimeout(300)
    await expect(alert(page)).toContainText('กดอีกครั้ง')
    await page.unroute(`${RPC}/join_group`)
    await button(page, JOIN).click()
    await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
    expect(await isIn(new_)).toBe(true)
  })

  test('left while joining: joined all the same, and told', async ({ page }) => {
    await google(page, new_)
    await show(page)
    const join = await hold(page, `${RPC}/join_group`), heard = refused(page)
    await button(page, JOIN).click()
    await Promise.all([join.asked, heard])
    await to(page, '/')
    await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
    await page.waitForTimeout(300)
    join.release()
    await expect(page.locator('main > [role=status]')).toHaveText('เข้ากลุ่ม แก๊งดำน้ำ แล้ว')
    await expect(button(page, 'บัญชีของ ใหม่')).toBeVisible()
    expect(await isIn(new_)).toBe(true)
  })

  test('left while joining, and it fails: signed out', async ({ page }) => {
    await google(page, new_)
    await show(page)
    const join = await hold(page, `${RPC}/join_group`), heard = refused(page)
    await button(page, JOIN).click()
    await Promise.all([join.asked, heard])
    await to(page, '/')
    await rpc(min, 'revoke_invites', { group_id: gang })
    join.release()
    await signedOut(page)
  })

  for (const way of [LATER, 'ย้อนกลับ', 'ไปที่แผนที่']) {
    test(`signed in and not joined: signed out on the map, by ${way}`, async ({ browser }) => {
      const page = await device(browser, new_)
      await open(page)
      await signedOut(page)
      await page.evaluate(`localStorage['account.session'] = ${JSON.stringify(JSON.stringify(new_.session))}; localStorage['account.user'] = '${new_.id}'`)
      if (way === 'ไปที่แผนที่') await open(page, path('x'.repeat(43)))
      else await show(page)
      await pause(page)
      await button(page, way).click()
      await expect(page).toHaveURL('/')
      await signedOut(page)
      await page.context().close()
    })
  }
})

test('without an account and with the link of somebody else: told on the invitation, signed out, and another person can take it', async ({ page }) => {
  const new_ = await stranger('ใหม่')
  await google(page, new_)
  await show(page)
  await button(page, JOIN).click()
  await expect(alert(page)).toHaveText(OTHERS)
  await expect(page).toHaveURL('/i')
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
  await expect.poll(() => keys(page)).toEqual([])
  expect(await members(gang)).toEqual([min.id])
  await page.unroute(`${API}/auth/v1/authorize?**`)
  await google(page, ton)
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  expect(await isIn(ton)).toBe(true)
})

for (const from of ['/', '/p/TH-55', '/account', '/account/move']) {
  test(`without an account and without a link: told, signed out, and the trips of the device stay: ${from}`, async ({ page }) => {
    await page.addInitScript(`localStorage.trips ??= ${JSON.stringify(DEVICE)}`)
    await google(page, await stranger('ใหม่'))
    await open(page, from)
    await button(page, 'เข้าสู่ระบบด้วย Google').click()
    await expect(page.locator('.sign-in').getByRole('alert')).toHaveText(NONE)
    await expect.poll(() => keys(page)).toEqual(['trips'])
    await expect(page).toHaveURL(from === '/account' ? '/' : from)
    expect(await page.evaluate('localStorage.trips')).toBe(DEVICE)
    await page.unroute(`${API}/auth/v1/authorize?**`)
    await google(page, ton) // another address of the same person, say
    await button(page, 'เข้าสู่ระบบด้วย Google').click()
    await expect(page.locator('.sign-in')).toHaveCount(0)
    await expect.poll(() => keys(page)).toContain('account.book')
  })
}

// ---------- only the person who pressed
async function asksAgain(page: Page, who: Person) {
  await expect(page.locator('.invitation')).toContainText(who.name)
  await expect(button(page, JOIN)).toBeVisible()
  await page.waitForTimeout(500)
  expect(await isIn(who)).toBe(false)
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  expect(await isIn(who)).toBe(true)
}
const pressed = (browser: Browser, who: Person) => device(browser, who).then(async page => {
  await show(page)
  await expect.poll(() => keys(page)).toContain('account.book') // else that reading notices it
  await page.evaluate(EXPIRE)
  await button(page, JOIN).click()
  await expect(alert(page)).toContainText('เข้าสู่ระบบอีกครั้ง')
  return page
})

test('the session had ended: the same person signs in, and the join they pressed is finished', async ({ browser }) => {
  const page = await pressed(browser, ton)
  await google(page, ton)
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  expect(await isIn(ton)).toBe(true)
  await page.context().close()
})

test('the session had ended, and somebody else signs in: they are asked', async ({ browser }) => {
  const pim = await signUp('พิม'), page = await pressed(browser, ton)
  await google(page, pim)
  await button(page, JOIN).click()
  await asksAgain(page, pim)
  expect(await isIn(ton)).toBe(false)
  await page.context().close()
})

test('pressed signed out, and somebody signs in in another tab before the answer of Google: asked again', async ({ page }) => {
  await page.addInitScript(`addEventListener('storage', e => e.stopImmediatePropagation())`) // a page that is asleep behind Google; one that is awake forgets the press at once
  await google(page, ton, async () => {
    const other = await page.context().newPage()
    await other.goto('/')
    await other.evaluate(`localStorage['account.user'] = ${JSON.stringify(min.id)}`)
    await other.close()
  })
  await show(page)
  await button(page, JOIN).click()
  await asksAgain(page, ton)
})

test('pressed long ago: asked again', async ({ page }) => {
  await page.addInitScript(`if (location.search.includes('code=')) { const now = Date.now; Date.now = () => now() + 11 * 60_000 }`)
  await google(page, ton)
  await show(page)
  await button(page, JOIN).click()
  await asksAgain(page, ton)
})

test('pressed for one group, and the tab holds a link into another by then: asked again', async ({ page }) => {
  const other = await share(min, 'ครอบครัว', 'family'), second = await rpc(min, 'create_invite', { group_id: other })
  await page.addInitScript(`if (location.search.includes('code=')) sessionStorage['account.invite'] = ${JSON.stringify(second)}`)
  await google(page, ton)
  await show(page)
  await button(page, JOIN).click()
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มครอบครัว')
  await expect(button(page, JOIN)).toBeVisible()
  await page.waitForTimeout(500)
  expect(await call(ton, 'GET', '/rest/v1/groups?select=id&private=is.false')).toEqual([])
})

test('a join that could not be finished after the sign-in is not tried again by coming back to the invitation', async ({ page }) => {
  await google(page, ton)
  await page.route(`${API}/rest/v1/rpc/join_group`, route => route.abort())
  await show(page)
  await button(page, JOIN).click()
  await expect(alert(page)).toContainText('กดอีกครั้ง')
  await page.unroute(`${API}/rest/v1/rpc/join_group`)
  for (const to of ['/', '/i']) await page.evaluate(`history.pushState({ depth: 1, from: '/' }, '', '${to}'); dispatchEvent(new PopStateEvent('popstate'))`)
  await asksAgain(page, ton)
})

test('pressed, then back from Google, then signed in another way: asked again', async ({ page }) => {
  await page.route(`${API}/auth/v1/authorize?**`, route => route.fulfill({ contentType: 'text/html', body: '<p>Google' }))
  await show(page)
  await button(page, JOIN).click()
  await expect(page.getByText('Google', { exact: true })).toBeVisible()
  await page.goBack()
  await expect(button(page, JOIN)).toBeVisible()
  await page.unroute(`${API}/auth/v1/authorize?**`)
  await google(page, ton)
  await page.evaluate(`history.pushState({ depth: 1, from: '/i' }, '', '/account'); dispatchEvent(new PopStateEvent('popstate'))`)
  await pause(page)
  await button(page, 'เข้าสู่ระบบด้วย Google').click()
  await expect(page).toHaveURL('/i')
  await asksAgain(page, ton)
})

// ---------- connection
for (const answered of [false, true]) {
  test(`the connection is lost while joining, ${answered ? 'after' : 'before'} the server acted: again, and joined once`, async ({ browser }) => {
    const page = await device(browser, ton)
    await show(page)
    await page.route(`${API}/rest/v1/rpc/join_group`, async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      if (answered) await route.fetch()
      await route.abort('connectionreset')
      await page.unroute(`${API}/rest/v1/rpc/join_group`)
    })
    await button(page, JOIN).click()
    await expect(alert(page)).toContainText('ตรวจอินเทอร์เน็ต')
    expect(await isIn(ton)).toBe(answered)
    await button(page, JOIN).click()
    await expect(page).toHaveURL(`/g/${gang}`)
    expect(await members(gang)).toHaveLength(2)
    await page.context().close()
  })
}

test('joined, but the trips cannot be read: no word of a group that is not open, and trying again shows it', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  await expect.poll(() => keys(page)).toContain('account.book')
  await page.route(`${API}/rest/v1/trips?**`, route => route.abort())
  await button(page, JOIN).click()
  await expect(page).toHaveURL(`/g/${gang}`)
  await expect(page.locator('.screen:not([inert])')).toContainText('ตรวจอินเทอร์เน็ต')
  await expect(page.getByText('เปิดกลุ่มนี้ไม่ได้')).toHaveCount(0)
  await page.unroute(`${API}/rest/v1/trips?**`)
  await pause(page)
  await button(page, 'ลองใหม่').click()
  await expect(heading(page)).toHaveText('แก๊งดำน้ำ')
  await page.context().close()
})

test('the link ends between looking and pressing', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  await rpc(min, 'revoke_invites', { group_id: gang })
  await button(page, JOIN).click()
  await expect(heading(page)).toHaveText(DEAD)
  expect(await isIn(ton)).toBe(false)
  expect(await kept(page)).not.toContain(token)
  await page.context().close()
})

test('the code cannot be loaded: it says so, the link is not lost, and trying again works', async ({ page }) => {
  await page.route('**/assets/account*.js', route => route.abort())
  await open(page, path(token))
  await expect(page.locator('.screen:not([inert])')).toContainText('หรือโหลดหน้านี้ใหม่')
  await page.reload() // as the text says: the invitation is still there
  await expect(page.locator('.screen:not([inert])')).toContainText('หรือโหลดหน้านี้ใหม่')
  await page.unroute('**/assets/account*.js')
  await pause(page)
  await button(page, 'ลองใหม่').click()
  await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
  await expect(page).toHaveURL('/i')
})

for (const [how, stall] of [['does not come', false], ['takes too long', true]] as const) {
  test(`the code ${how} on the way back from Google: it says so, the invitation stays, and trying again works`, async ({ page }) => {
    if (stall) await page.addInitScript(`{ const later = setTimeout; window.setTimeout = (job, ms, ...rest) => later(job, ms === 15000 ? 300 : ms, ...rest) }`)
    await show(page)
    let free = () => {}, first = true
    await google(page, ton, async () => {
      if (!first) return
      first = false
      await page.route('**/assets/account*.js', async route => {
        if (stall) await new Promise<void>(done => { free = done })
        await route.abort()
      })
    })
    await button(page, JOIN).click()
    await expect(page.locator('.screen:not([inert])')).toContainText('หรือโหลดหน้านี้ใหม่')
    await expect(page).toHaveURL('/i')
    free()
    await page.unroute('**/assets/account*.js')
    await pause(page)
    await button(page, 'ลองใหม่').click()
    await expect(heading(page)).toHaveText('มินชวนคุณเข้ากลุ่มแก๊งดำน้ำ')
    expect(await isIn(ton)).toBe(false)
    await button(page, JOIN).click()
    await expect(page).toHaveURL(`/g/${gang}`)
    expect(await isIn(ton)).toBe(true)
  })
}

test('left while joining: joined and told, and the person stays where they are; later is not offered meanwhile', async ({ browser, page: other }) => {
  const page = await device(browser, ton)
  await show(page)
  await expect(button(page, LATER)).toBeVisible()
  const answer = await hold(page, `${API}/rest/v1/rpc/join_group`)
  await button(page, JOIN).click()
  await answer.asked
  await expect(button(page, LATER)).toHaveCount(0)
  await to(page, '/add/TH-10')
  await page.getByLabel('ชื่อทริป').fill('กำลังพิมพ์')
  answer.release()
  await expect(page.locator('main > [role=status]')).toHaveText('เข้ากลุ่ม แก๊งดำน้ำ แล้ว')
  await page.waitForTimeout(700)
  await expect(page).toHaveURL('/add/TH-10')
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('กำลังพิมพ์')
  await expect(page.getByRole('radio', { name: 'แก๊งดำน้ำ' })).toHaveCount(1)
  expect(await kept(page)).not.toContain(token)
  await page.context().close()

  const pim = await signUp('พิม')
  await google(other, pim) // the join that goes on by itself
  await show(other)
  const second = await hold(other, `${API}/rest/v1/rpc/join_group`)
  await button(other, JOIN).click()
  await second.asked
  await expect(other.locator('.invitation')).toContainText('กำลังเข้าร่วมกลุ่ม')
  await expect(button(other, LATER)).toHaveCount(0)
  second.release()
  await expect(other).toHaveURL(`/g/${gang}`)
})

test('left while joining, and it fails: the map shows it until it is closed', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  await page.route(`${API}/rest/v1/rpc/join_group`, async route => {
    await new Promise(done => setTimeout(done, 1000))
    await route.abort()
  })
  await button(page, JOIN).click()
  await to(page, '/')
  const notice = page.locator('.notice', { hasText: 'แก๊งดำน้ำ' })
  await expect(notice).toContainText('ยังไม่รู้ว่าเข้ากลุ่มแล้วหรือไม่')
  await pause(page)
  await notice.getByRole('button', { name: 'ปิด' }).click()
  await expect(notice).toHaveCount(0)
  await page.context().close()
})

for (const answered of [false, true]) {
  test(`left while joining, the answer is lost ${answered ? 'after' : 'before'} the server acted, and again it works: no failure stays`, async ({ browser }) => {
    const page = await device(browser, ton), join = `${API}/rest/v1/rpc/join_group`
    await show(page)
    await page.route(join, async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      await new Promise(done => setTimeout(done, 1000))
      if (answered) await route.fetch()
      await route.abort()
    })
    await button(page, JOIN).click()
    await to(page, '/')
    const notice = page.locator('.notice', { hasText: 'ยังไม่รู้ว่าเข้ากลุ่มแล้วหรือไม่' })
    await expect(notice).toBeVisible()
    await page.unroute(join)
    await to(page, '/i')
    if (!answered) {
      await pause(page)
      await button(page, JOIN).click()
    }
    await expect(page).toHaveURL(`/g/${gang}`)
    await to(page, '/')
    await expect(heading(page)).toHaveText('Trip Tracker')
    await expect(notice).toHaveCount(0)
    await page.context().close()
  })
}

test('left while joining by a link that has ended meanwhile: that is told', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  const answer = await hold(page, `${API}/rest/v1/rpc/join_group`)
  await button(page, JOIN).click()
  await answer.asked
  await to(page, '/add/TH-10')
  await rpc(min, 'revoke_invites', { group_id: gang })
  answer.release()
  await expect(page.locator('main > [role=status]')).toHaveText('เข้ากลุ่มไม่ได้ ลิงก์นี้ใช้ไม่ได้แล้ว')
  await expect(page).toHaveURL('/add/TH-10')
  await to(page, '/')
  await expect(page.locator('.notice', { hasText: 'ลิงก์นี้ใช้ไม่ได้แล้ว' })).toBeVisible()
  await page.context().close()
})

test('signing out takes the invitation out of the tab', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  expect(await kept(page)).toContain(token)
  await to(page, '/account')
  await pause(page)
  await button(page, 'ออกจากระบบ').click()
  await expect(button(page, 'เข้าสู่ระบบด้วย Google')).toBeVisible()
  expect(await kept(page)).not.toContain(token)
  await page.context().close()
})

test('two tabs: joined in one, the other goes to the group as well; a second link in the same tab replaces the first', async ({ browser }) => {
  const one = await device(browser, ton), two = await one.context().newPage()
  await show(one)
  await show(two)
  await button(one, JOIN).click()
  await expect(one).toHaveURL(`/g/${gang}`)
  await button(two, JOIN).click()
  await expect(two).toHaveURL(`/g/${gang}`)
  expect(await members(gang)).toHaveLength(2)
  const other = await share(min, 'อีกกลุ่ม', 'orange'), next = await rpc(min, 'create_invite', { group_id: other })
  await rpc(min, 'remove_member', { group_id: gang, user_id: ton.id })
  await show(two, await rpc(min, 'create_invite', { group_id: gang }))
  await two.evaluate(`location.hash = ${JSON.stringify(next)}`)
  await expect(heading(two)).toHaveText('มินชวนคุณเข้ากลุ่มอีกกลุ่ม')
  await expect(two).toHaveURL('/i')
  await button(two, JOIN).click()
  await expect(heading(two)).toHaveText('อีกกลุ่ม')
  expect(await isIn(ton)).toBe(false)
  await one.context().close()
})

test('signed out in another tab while the invitation is open: it asks to sign in, and joins nobody unasked', async ({ browser }) => {
  const page = await device(browser, ton)
  await show(page)
  const other = await page.context().newPage()
  await other.goto('/')
  await other.evaluate(`['account.user', 'account.session', 'account.book'].forEach(k => localStorage.removeItem(k))`)
  await front(page)
  await expect(page.locator('.invitation')).toContainText('เข้าสู่ระบบด้วย Google')
  await expect(page.locator('.invitation')).not.toContainText('ต้น')
  expect(await isIn(ton)).toBe(false)
  await page.context().close()
})

// ---------- inside other apps, where Google signs nobody in
for (const [app, agent] of [
  ['LINE', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.0.0'],
  ['Facebook', 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36 [FBAN/FB4A;FBAV/500.0]'],
  ['Instagram', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0'],
] as const) {
  test(`in the browser of ${app} it explains the way out, and the token goes along`, async ({ browser }) => {
    const context = await browser.newContext({ userAgent: agent }), page = await context.newPage(), link = `http://localhost:4175${path(token)}`
    await show(page)
    await expect(button(page, JOIN)).toHaveCount(0)
    await expect(page.locator('.invitation')).toContainText('Google ไม่ได้')
    if (app === 'LINE') await expect(page.getByRole('link', { name: 'เปิดในเบราว์เซอร์' })).toHaveAttribute('href', link)
    else {
      await expect(page.getByLabel('ลิงก์ชวน')).toHaveValue(link)
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await button(page, 'คัดลอกลิงก์').click()
      await expect(page.locator('.invitation').getByRole('status')).toContainText('คัดลอกแล้ว')
      expect(await page.evaluate('navigator.clipboard.readText()')).toBe(link)
    }
    await expect(button(page, LATER)).toBeVisible()
    await context.close()
  })
}

test('names in an invitation are only text', async ({ page }) => {
  const nasty = '<img src=x onerror=window.hit=1>', bad = await signUp(nasty), group = await share(bad, nasty, 'purple')
  await open(page, path(await rpc(bad, 'create_invite', { group_id: group })))
  await expect(heading(page)).toHaveText(`${nasty}ชวนคุณเข้ากลุ่ม${nasty}`)
  expect(await page.evaluate('window.hit')).toBeUndefined()
  await expect(page.locator('main img')).toHaveCount(0)
  expect(await page.title()).not.toContain('img')
})
