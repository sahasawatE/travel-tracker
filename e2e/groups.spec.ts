import { readdirSync, readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { GROUPS_PORT } from '../playwright.config.ts'
import { camera, map } from './helpers.ts'

// Groups an account may have, over the sample trips, whose groups are friends, family and solo.
const TEN = [
  { id: 'friends', name: 'เพื่อนมัธยมปลายห้องหกทับสอง', color: 'orange', private: false },
  { id: 'family', name: 'ครอบครัวฝั่งคุณแม่ที่ขอนแก่น', color: 'purple', private: false },
  { id: 'solo', name: 'แก๊งปั่นจักรยานเสาร์อาทิตย์', color: 'sky', private: false },
  { id: 'g4', name: 'ส่วนตัว', color: 'solo', private: true },
  { id: 'g5', name: 'ชมรมดำน้ำตื้นและคนรักทะเลอันดามัน', color: 'sky', private: false },
  { id: 'g6', name: 'เพื่อนร่วมงานแผนกบัญชีและการเงิน', color: 'family', private: false },
  { id: 'g7', name: 'ทริปไหว้พระกับคุณยายและคุณป้า', color: 'friends', private: false },
  { id: 'g8', name: 'เพื่อนบ้านในซอยสุขสันต์', color: 'orange', private: false },
  { id: 'g9', name: 'ทีมฟุตบอลโรงเรียนเก่าของเรา', color: 'purple', private: false },
  { id: 'g10', name: 'ญาติฝั่งคุณพ่อจากนครศรีธรรมราช', color: 'family', private: false },
]

async function openWith(page: Page, groups: typeof TEN, path = '/?demo') {
  await page.addInitScript(`window.testGroups = ${JSON.stringify(groups)}`)
  await page.goto(`http://localhost:${GROUPS_PORT}${path}`)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** The groups change while the app runs, as when another member adds or removes one. */
const change = (page: Page, groups: typeof TEN) => page.evaluate(`window.setTestGroups(${JSON.stringify(groups)})`)
const pageWidth = (page: Page) => page.evaluate('document.documentElement.scrollWidth')
/** The chip that has the focus. clear: all of it lies where the row is neither cut off nor faded. */
const atFocus = async (page: Page) => page.evaluate(`(() => {
  const chip = document.activeElement.closest('label'), row = chip.parentElement, a = chip.getBoundingClientRect(), b = row.getBoundingClientRect(), s = getComputedStyle(row)
  const pad = side => parseFloat(s['scrollPadding' + side]) || 0
  return { name: chip.querySelector('span').textContent, clear: a.left >= b.left + pad('Left') - 1 && a.right <= b.right - pad('Right') + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom - pad('Bottom') + 1 }
})()`)

for (const screen of ['home', 'list']) {
  test(`${screen}: ten long group names scroll inside their row on a 360px phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await openWith(page, TEN)
    if (screen === 'list') await page.getByRole('button', { name: 'ดูเป็นรายการ' }).click()
    const row = page.locator(`.${screen} .chips`)
    await expect(row.locator('label')).toHaveCount(10)
    expect(await pageWidth(page)).toBe(360)
    expect(await row.evaluate(e => e.scrollWidth > 2 * e.clientWidth)).toBe(true)
    await expect(row).toHaveCSS('mask-image', /gradient/) // the row fades out where it goes on
    for (const chip of await row.locator('label').all()) {
      const { width, height } = (await chip.boundingBox())!
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
      expect(width).toBeLessThanOrEqual(220)
    }
    const before = (await row.locator('label').first().boundingBox())!
    await row.evaluate(e => { e.scrollLeft = 200 })
    expect((await row.locator('label').first().boundingBox())!.x).toBeCloseTo(before.x - 200, 0)
    expect(await pageWidth(page)).toBe(360)
  })
}

test('the keyboard brings each group into full view, there and back, and switches only that one', async ({ page }) => {
  await openWith(page, TEN)
  const boxes = page.getByRole('checkbox')
  await boxes.first().focus()
  for (const { name } of TEN) {
    expect(await atFocus(page)).toEqual({ name, clear: true })
    if (name !== TEN[9].name) await page.keyboard.press('Tab')
  }
  await page.keyboard.press('Space')
  await expect(boxes.last()).not.toBeChecked()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(9)
  for (const { name } of TEN.toReversed().slice(1)) {
    await page.keyboard.press('Shift+Tab')
    expect(await atFocus(page)).toEqual({ name, clear: true })
  }
})

test('a press on a chip that is half out of view switches it', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await openWith(page, TEN)
  const row = page.locator('.chips'), at = (await row.boundingBox())!, x = at.x + at.width - 24, y = at.y + 22
  const id = await page.evaluate(`document.elementFromPoint(${x}, ${y}).closest('label').querySelector('span').textContent`) as string
  if (hasTouch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(page.getByRole('checkbox', { name: id })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(9)
})

test('on a wide screen ten groups leave room for the rest of the panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openWith(page, TEN)
  const row = page.locator('.chips'), panel = (await page.locator('.home .sheet').boundingBox())!
  expect(await row.evaluate(e => e.scrollHeight > e.clientHeight && e.scrollWidth === e.clientWidth)).toBe(true)
  expect((await row.boundingBox())!.y + (await row.boundingBox())!.height).toBeLessThanOrEqual(panel.y)
  const add = page.getByRole('button', { name: 'เพิ่มทริป' })
  await expect(add).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'ดูเป็นรายการ' })).toBeInViewport({ ratio: 1 })
})

test('the form wraps the groups, locks only the private one, and saves the chosen one', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await openWith(page, TEN, '/add/TH-55?demo')
  const cards = page.locator('.group-cards label')
  await expect(cards).toHaveCount(10)
  const boxes = await cards.evaluateAll(all => all.map(e => e.getBoundingClientRect()).map(b => ({ left: b.left, right: b.right, top: b.top, height: b.height })))
  expect(new Set(boxes.map(b => Math.round(b.top))).size).toBe(4) // three in a row
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(0)
    expect(b.right).toBeLessThanOrEqual(360)
    expect(b.height).toBeGreaterThanOrEqual(44)
  }
  expect(await cards.evaluateAll(all => all.filter(e => e.scrollWidth > e.clientWidth).length)).toBe(0)
  expect(await pageWidth(page)).toBe(360)
  await expect(page.locator('.group-cards .lock')).toHaveCount(1)
  await expect(cards.filter({ has: page.locator('.lock') })).toHaveText('ส่วนตัว')

  await page.getByRole('radio', { name: TEN[4].name }).check()
  await page.getByLabel('ชื่อทริป').fill('ทะเลใส')
  await page.getByLabel('วันไป').fill('2025-12-20')
  await page.getByRole('button', { name: 'วางหมุด' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'วางทริป ทะเลใส' })).toBeAttached()
  await expect(page.getByRole('checkbox', { name: TEN[4].name }).locator('..')).toContainText('1')
  await page.getByRole('link', { name: 'ทะเลใส' }).first().click()
  await expect(page.locator('.badge')).toHaveText(TEN[4].name)
  await camera(page)
  expect(await pageWidth(page)).toBe(360)
})

test('two groups in one colour are switched apart', async ({ page }) => {
  await openWith(page, TEN.slice(0, 3).map((g, i) => ({ ...g, name: ['หนึ่ง', 'สอง', 'สาม'][i], color: 'sky' })))
  await page.getByRole('checkbox', { name: 'หนึ่ง' }).uncheck()
  await expect(page.getByText('2 กลุ่ม 10 ทริป')).toBeVisible()
  await expect(page.getByText('9 จาก 77 จังหวัด')).toBeVisible()
})

test('with one group the trips of unknown ones are left out everywhere', async ({ page }) => {
  await openWith(page, TEN.slice(0, 1))
  await expect(page.getByRole('checkbox')).toHaveCount(1)
  await expect(page.getByText('5 จาก 77 จังหวัด')).toBeVisible()
  for (const [path, title] of [['/t/sample-9?demo', KEPT], ['/t/sample-9/edit?demo', KEPT], ['/t/other?demo', 'ไม่พบทริปนี้'], ['/p/TH-10?demo', 'กรุงเทพฯ'], ['/t/sample-1?demo', 'หนาวแรกบนดอย']]) {
    await page.goto(`http://localhost:${GROUPS_PORT}${path}`)
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(title)
  }
  await page.goto(`http://localhost:${GROUPS_PORT}/p/TH-10?demo`)
  await expect(page.getByText('ยังไม่เคยไป').last()).toBeVisible() // not "hidden": no switch would show them
})

// ---------- groups that come and go. Here the trips are stored, not samples
const LOCAL = [
  { id: 'friends', name: 'แก๊งเพื่อน', color: 'friends', private: false },
  { id: 'family', name: 'ครอบครัว', color: 'family', private: false },
  { id: 'solo', name: 'ส่วนตัว', color: 'solo', private: true },
]
const SHARED = LOCAL.slice(0, 2), KEPT = 'เปิดทริปนี้ไม่ได้', GONE = 'กลุ่มที่เลือกไว้ไม่มีแล้ว'
const trip = (n: number, group: string) => ({ id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-55', group, start: `2025-0${n}-01`, end: `2025-0${n}-02`, people: [], stops: [], note: '' })
async function openStored(page: Page, trips: unknown[], groups: typeof TEN, path = '/') {
  await page.goto(`http://localhost:${GROUPS_PORT}/`)
  await page.evaluate(`localStorage.setItem('trips', ${JSON.stringify(JSON.stringify(trips))})`)
  await openWith(page, groups, path)
}
const stored = async (page: Page) => JSON.parse(await page.evaluate(`localStorage.getItem('trips')`) ?? '[]') as { group: string; title: string }[]
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const picked = (page: Page) => page.getByRole('radio', { checked: true })
const inGroups = (page: Page) => page.evaluate(`!!document.activeElement.closest('fieldset')?.querySelector('.group-cards')`)

for (const chosen of ['by hand', 'by default']) {
  test(`a new trip whose group, chosen ${chosen}, is gone is not saved to another one`, async ({ page }) => {
    const before = [trip(1, 'solo')]
    await openStored(page, before, LOCAL, '/add/TH-50')
    if (chosen === 'by hand') await page.getByRole('radio', { name: 'ส่วนตัว' }).check()
    await expect(picked(page)).toHaveAccessibleName('ส่วนตัว')
    await page.getByLabel('ชื่อทริป').fill('ลับมาก')
    await page.getByLabel('วันไป').fill('2025-12-20')
    await change(page, SHARED)
    await expect(picked(page)).toHaveCount(0)
    await expect(page.getByRole('alert')).toContainText(GONE)
    await page.getByRole('button', { name: 'วางหมุด' }).click()
    await expect.poll(() => inGroups(page)).toBe(true)
    await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 })
    await expect(page).toHaveURL(/add/)
    expect(await stored(page)).toEqual(before)

    await page.getByRole('radio', { name: 'ครอบครัว' }).check()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await page.getByRole('button', { name: 'วางหมุด' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'วางทริป ลับมาก' })).toBeAttached()
    expect(await stored(page)).toMatchObject([before[0], { title: 'ลับมาก', group: 'family' }])
  })
}

test('an edited trip whose group is gone stays as it was until another group is chosen', async ({ page }) => {
  const before = [trip(1, 'solo'), trip(2, 'friends')]
  await openStored(page, before, LOCAL, '/t/t1/edit')
  await page.getByLabel('ชื่อทริป').fill('ชื่อใหม่')
  await change(page, SHARED)
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('ชื่อใหม่')
  await expect(picked(page)).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText(GONE)
  await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
  await expect.poll(() => inGroups(page)).toBe(true)
  expect(await stored(page)).toEqual(before)
  await change(page, LOCAL)
  await expect(picked(page)).toHaveAccessibleName('ส่วนตัว')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'บันทึกการแก้ไข' }).click()
  await expect(heading(page)).toHaveText('ชื่อใหม่')
  expect(await stored(page)).toEqual([{ ...before[0], title: 'ชื่อใหม่' }, before[1]])
})

test('without any group every screen still opens, and nothing can be saved', async ({ page }) => {
  const errors: Error[] = [], before = [trip(1, 'solo')]
  page.on('pageerror', e => errors.push(e))
  for (const [path, title] of [['/', 'Trip Tracker'], ['/p/TH-55', 'น่าน'], ['/t/t1', KEPT], ['/t/t1/edit', KEPT], ['/add', 'ไปจังหวัดไหนมา']]) {
    await openStored(page, before, [], path)
    await expect(heading(page), path).toHaveText(title)
  }
  await openStored(page, before, [], '/add/TH-55')
  await page.getByLabel('ชื่อทริป').fill('ไม่มีกลุ่ม')
  await page.getByLabel('วันไป').fill('2025-12-20')
  await expect(page.getByRole('alert')).toHaveText('ยังไม่มีกลุ่มให้เลือก')
  await page.getByRole('button', { name: 'วางหมุด' }).click()
  await expect.poll(() => inGroups(page)).toBe(true)
  expect(await stored(page)).toEqual(before)
  await openStored(page, before, LOCAL, '/t/t1/edit')
  await change(page, [])
  await expect(page.getByRole('alert')).toBeVisible()
  await page.goto(`http://localhost:${GROUPS_PORT}/`)
  await page.getByRole('button', { name: 'ดูเป็นรายการ' }).click()
  await change(page, [])
  await expect(heading(page)).toHaveText('ทริปทั้งหมด')
  expect(errors).toEqual([])
})

test('a new group is switched on, and only hidden groups that exist are counted', async ({ page }) => {
  await openStored(page, [trip(1, 'friends'), trip(2, 'family'), trip(3, 'solo')], LOCAL)
  await page.getByRole('checkbox', { name: 'แก๊งเพื่อน' }).uncheck()
  await change(page, [...LOCAL, { ...TEN[3], name: 'กลุ่มใหม่' }])
  await expect(page.getByRole('checkbox', { name: 'กลุ่มใหม่' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'แก๊งเพื่อน' })).not.toBeChecked()
  await expect(page.getByText('ซ่อนอีก 1 กลุ่มไว้อยู่')).toBeVisible()
  await change(page, SHARED) // as many as were on before
  await expect(page.getByText('ซ่อนอีก 1 กลุ่มไว้อยู่')).toBeVisible()
  await expect(page.getByText('ครอบครัว 1 ทริป')).toBeVisible()
  await change(page, LOCAL.slice(1))
  await expect(page.locator('.filtered')).toHaveCount(0)
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(2)
})

test('trips of unknown groups are counted on home and not called missing', async ({ page }) => {
  await openStored(page, [trip(1, 'solo'), trip(2, 'solo'), trip(3, 'friends')], LOCAL)
  await expect(page.locator('.notice')).toHaveCount(0)
  await change(page, SHARED)
  await expect(page.locator('.notice')).toContainText('2 ทริป')
  await page.goto(`http://localhost:${GROUPS_PORT}/t/t1`)
  await change(page, SHARED)
  await expect(heading(page)).toHaveText(KEPT)
  await expect(page).toHaveTitle(`${KEPT} · Trip Tracker`)
  await expect(page.locator('.small')).not.toContainText(/ไม่พบ|ลิงก์|ไม่มีข้อมูลนี้ในเครื่อง/)
  await change(page, LOCAL)
  await expect(heading(page)).toHaveText('ทริปที่ 1')
})

test('the open trip loses its group: the focus goes to the title of what is shown, also back', async ({ page }) => {
  await openStored(page, [trip(1, 'solo')], LOCAL, '/t/t1')
  await page.getByRole('button', { name: 'ตัวเลือกของทริป' }).focus()
  await change(page, SHARED)
  await expect(heading(page)).toHaveText(KEPT)
  await expect(heading(page)).toBeFocused()
  await change(page, LOCAL)
  await expect(heading(page)).toHaveText('ทริปที่ 1')
  await expect(heading(page)).toBeFocused()
})

test.describe('in Safari', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' })
  const REMINDER = 'Safari อาจลบทริปในเครื่องนี้'

  test('the backup and its reminder are about all stored trips, also those of unknown groups', async ({ page }) => {
    const trips = [trip(1, 'friends'), trip(2, 'solo')]
    await openStored(page, trips.slice(1), SHARED)
    await expect(page.getByText(REMINDER)).toBeVisible() // though no trip is shown
    await expect(page.locator('.notice').first()).toContainText('1 ทริป')
    await openStored(page, trips, SHARED)
    await page.getByRole('button', { name: 'สำรองข้อมูล' }).click()
    await page.evaluate('navigator.share = undefined')
    const saved = page.waitForEvent('download')
    await page.getByRole('button', { name: 'ดาวน์โหลดทริป' }).click()
    expect(JSON.parse(readFileSync(await (await saved).path(), 'utf8')).trips).toEqual(trips)
    await page.getByRole('button', { name: 'ได้ไฟล์แล้ว' }).click()
    for (const groups of [SHARED, LOCAL]) {
      await openWith(page, groups)
      await expect(page.getByText('จาก 77 จังหวัด')).toBeVisible()
      await expect(page.getByText(REMINDER)).toHaveCount(0)
    }
  })
})

// ---------- names that need room
const WIDE = ['ฌฌฌฌฌฌฌฌ', 'ญญญญญญญญ', 'ณณณณณณณณ']
test('three short names in wide letters scroll on a 320px phone, and the row fades only while it is too long', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await openWith(page, LOCAL.map((g, i) => ({ ...g, name: WIDE[i] })))
  const row = page.locator('.home .chips'), last = row.locator('label').last()
  await expect(row).toHaveCSS('mask-image', /gradient/)
  await last.locator('input').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  expect(await atFocus(page)).toEqual({ name: WIDE[2], clear: true })
  expect(await pageWidth(page)).toBe(320)
  await change(page, LOCAL.map((g, i) => ({ ...g, name: WIDE[i].slice(2) }))) // these would fit only below their boxes
  for (const chip of await row.locator('label').all()) {
    const [box, name] = [(await chip.locator('input').boundingBox())!, (await chip.locator('span').boundingBox())!]
    expect(name.x).toBeGreaterThan(box.x + box.width)
  }
  await change(page, LOCAL)
  await expect(row).toHaveCSS('mask-image', 'none')
  expect(await row.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  await change(page, [{ ...LOCAL[0], name: TEN[4].name }]) // one long name wraps: nothing to scroll to
  expect(await row.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  await expect(row).toHaveCSS('mask-image', 'none')
  await change(page, TEN)
  await expect(row).toHaveCSS('mask-image', /gradient/)
})

test('each trip of a province names its group, long names within the card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const trips = [trip(1, 'friends'), trip(2, 'friends'), trip(3, 'solo')]
  await openStored(page, trips, [{ ...LOCAL[0], name: TEN[4].name }, LOCAL[2]], '/p/TH-55')
  await expect(page.getByRole('link', { name: 'ส่วนตัว' })).toHaveCount(1)
  await expect(page.getByRole('link', { name: TEN[4].name })).toHaveCount(2)
  for (const card of await page.locator('.province li a').all()) {
    const name = card.locator('small span'), a = (await card.boundingBox())!, b = (await name.boundingBox())!
    expect(b.x + b.width).toBeLessThanOrEqual(a.x + a.width - 13)
    expect(b.height).toBeLessThan(24) // one line
    const long = (await name.textContent())! === TEN[4].name
    expect(await name.evaluate(e => e.scrollWidth > e.clientWidth), 'cut off').toBe(long)
    await expect(name).toHaveCSS('text-overflow', 'ellipsis')
  }
  expect(await pageWidth(page)).toBe(390)
})

test('the app people get takes no groups from a test', async ({ page }) => {
  for (const file of readdirSync('dist/assets').filter(f => f.endsWith('.js'))) expect(readFileSync(`dist/assets/${file}`, 'utf8'), file).not.toMatch(/testGroups/i)
  await page.addInitScript(`window.testGroups = ${JSON.stringify(TEN)}`)
  await page.goto('/?demo')
  await expect(page.getByRole('checkbox')).toHaveCount(3)
})
