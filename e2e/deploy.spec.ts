import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { map } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const pause = (page: Page) => page.waitForTimeout(550) // sooner it would be the second tap of a double one
const TRIP = { id: 't1', title: 'เดินช้าๆ', tileId: 'TH-55', group: 'solo', start: '2025-01-01', end: '2025-01-02', people: ['นิด'], stops: ['ปัว'], note: 'ฝน' }
const seed = (page: Page) => page.addInitScript(`localStorage.trips ??= ${JSON.stringify(JSON.stringify([TRIP, { ...TRIP, id: 't2', group: 'family' }]))}`)
async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** Everything the browser complains about, a broken security policy above all. */
function complaints(page: Page) {
  const found: string[] = []
  page.on('console', m => ['error', 'warning'].includes(m.type()) && found.push(m.text()))
  page.on('pageerror', e => found.push(e.message))
  return found
}

test('every screen, a download and an import work under the security headers', async ({ page }) => {
  const found = complaints(page)
  await seed(page)
  await open(page)
  await expect(page).toHaveTitle('Trip Tracker')
  await button(page, 'ดูเป็นรายการ').click()
  await expect(page).toHaveTitle('รายการ · Trip Tracker')
  await pause(page)
  const saved = page.waitForEvent('download')
  await button(page, 'ดาวน์โหลดทริป').click()
  const chooser = page.waitForEvent('filechooser'), file = await (await saved).path()
  await button(page, 'นำเข้าจากไฟล์').click()
  await (await chooser).setFiles(file)
  await expect(page.getByText('ข้าม 2 ทริป')).toBeVisible()
  await page.getByRole('link', { name: /เดินช้าๆ/ }).first().click()
  await expect(page).toHaveTitle('เดินช้าๆ · Trip Tracker')
  await page.goBack()
  await page.getByRole('checkbox', { name: /ส่วนตัว/ }).click()
  await page.goBack()
  await expect(heading(page)).toHaveText('Trip Tracker')

  await open(page, '/p/TH-55')
  await expect(page).toHaveTitle('น่าน · Trip Tracker')
  await expect(page.locator('.sky .stack')).toHaveCount(0) // the layers have landed
  await open(page, '/p/TH-50')
  await expect(page).toHaveTitle('เชียงใหม่ · Trip Tracker')
  await open(page, '/t/nope')
  await expect(page).toHaveTitle('ไม่พบทริปนี้ · Trip Tracker')

  await open(page, '/add')
  await expect(page).toHaveTitle('เพิ่มทริป · Trip Tracker')
  await page.getByRole('searchbox').fill('กระบี่')
  await page.keyboard.press('Enter')
  await pause(page)
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(page).toHaveTitle('เพิ่มทริป · Trip Tracker')
  await page.getByLabel('ชื่อทริป').fill('ทะเล')
  await page.getByLabel('วันไป').fill('2025-01-23')
  await pause(page)
  await button(page, 'วางหมุด').click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page).toHaveTitle('Trip Tracker')
  await page.waitForTimeout(1500) // the drop
  expect(found).toEqual([])
})

test('a trip whose group is off does not give its name away in the title', async ({ page }) => {
  await seed(page)
  await open(page)
  await page.getByRole('checkbox', { name: /ส่วนตัว/ }).click()
  await page.evaluate(`history.pushState({ depth: 1 }, '', '/t/t1'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(heading(page)).toHaveText('ทริปนี้ซ่อนอยู่')
  await expect(page).toHaveTitle('ทริปนี้ซ่อนอยู่ · Trip Tracker')
})

test('the frame meter works under the security headers', async ({ page }) => {
  const found = complaints(page)
  await page.goto('/?perf')
  await expect(page.getByRole('status')).toContainText('กำลังวัด 1 จาก 7')
  await expect(page.getByRole('status')).toHaveCSS('position', 'fixed') // its inline styles
  expect(found).toEqual([])
})

test('the page before the script has its look, and a foreign script does not run', async ({ page }) => {
  await page.route('**/*.js', route => route.abort())
  await page.goto('/')
  await expect(page.getByText('กำลังเปิด Trip Tracker')).toHaveCSS('border-radius', '14px')
  const found = complaints(page) // also shows that a broken policy is noticed
  await page.evaluate(`{
    const inline = document.createElement('script'), style = document.createElement('style')
    inline.textContent = 'window.ran = true'
    style.textContent = 'body { opacity: 0 }'
    document.head.append(inline, style)
  }`)
  await expect.poll(() => found.filter(f => f.includes('Content Security Policy')).length).toBe(2)
  expect(await page.evaluate('window.ran')).toBeUndefined()
})

test('the headers of a page, a hashed file and a drawing', async ({ request }) => {
  const asset = `/assets/${readdirSync('dist/assets')[0]}`
  for (const path of ['/', '/p/TH-55', '/t/any.thing', '/add', asset, '/landmarks/nan.svg', '/manifest.webmanifest']) {
    const r = await request.get(path), h = r.headers()
    expect(r.status(), path).toBe(200)
    expect(h['content-security-policy'], path).toContain("default-src 'none'")
    expect(h['content-security-policy'], path).toContain("frame-ancestors 'none'")
    expect(h, path).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' })
    expect(h['permissions-policy'], path).toContain('geolocation=()')
  }
})

test('no rule sets how long a file is kept: a missing one could be remembered as missing', async ({ request }) => {
  expect(readFileSync('vercel.json', 'utf8')).not.toMatch(/cache-control|immutable/i)
  for (const path of ['/', `/assets/${readdirSync('dist/assets')[0]}`, '/assets/index-old.js']) {
    expect((await request.get(path)).headers()['cache-control'], path).toBe('public, max-age=0, must-revalidate') // Vercel's own default
  }
})

test('any address of the app opens the page, a missing file does not', async ({ request }) => {
  for (const path of ['/p/TH-55', '/t/abc', '/t/a.b', '/add', '/add/TH-55', '/some/where', '/assetsish']) {
    const r = await request.get(path)
    expect(r.headers()['content-type'], path).toContain('text/html')
    expect(await r.text(), path).toContain('<div id="root">')
  }
  for (const path of ['/assets/index-old.js', '/assets/', '/landmarks/nope.svg']) {
    const r = await request.get(path)
    expect(r.status(), path).toBe(404)
    expect(r.headers()['content-type'], path).not.toContain('html')
  }
})

test('the page can go to a home screen: manifest, icons, colour', async ({ page, request }) => {
  await page.goto('/')
  const cdp = await page.context().newCDPSession(page)
  const { url, errors, data } = await cdp.send('Page.getAppManifest')
  expect(url).toMatch(/\/manifest\.webmanifest$/)
  expect(errors).toEqual([])
  const manifest = JSON.parse(data!)
  expect(manifest).toMatchObject({ lang: 'th', start_url: '/', display: 'standalone', theme_color: '#2444c4' })
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#2444c4')
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /ทริป/)
  const linked = await page.locator('link[rel=icon], link[rel=apple-touch-icon]').evaluateAll(links => links.map(l => (l as unknown as { href: string }).href))
  expect(linked).toHaveLength(2)
  for (const src of [...linked, ...manifest.icons.map((i: { src: string }) => i.src)]) expect((await request.get(src)).headers()['content-type'], src).toMatch(/^image\//)
  const png = await (await request.get('/apple-touch-icon.png')).body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180])
})

test('the security policy lets the page reach the project of the build and no other host', () => {
  const policy = JSON.parse(readFileSync('vercel.json', 'utf8')).headers.flatMap((h: { headers: { key: string; value: string }[] }) => h.headers).find((h: { key: string }) => h.key === 'Content-Security-Policy').value
  const env = existsSync('.env.production') ? readFileSync('.env.production', 'utf8') : ''
  const url = /^VITE_SUPABASE_URL=(\S+)$/m.exec(env)?.[1], key = /^VITE_SUPABASE_PUBLISHABLE_KEY=(\S+)$/m.exec(env)?.[1]
  expect(/connect-src ([^;]+)/.exec(policy)?.[1]).toBe(url)
  if (env) expect(key).toMatch(/^sb_publishable_/) // never a secret one
  if (url) expect(url).toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co$/)
})
