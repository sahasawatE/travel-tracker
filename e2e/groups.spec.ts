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
  for (const [path, title] of [['/t/sample-9?demo', 'ไม่พบทริปนี้'], ['/t/sample-9/edit?demo', 'ไม่พบทริปนี้'], ['/p/TH-10?demo', 'กรุงเทพฯ'], ['/t/sample-1?demo', 'หนาวแรกบนดอย']]) {
    await page.goto(`http://localhost:${GROUPS_PORT}${path}`)
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(title)
  }
  await page.goto(`http://localhost:${GROUPS_PORT}/p/TH-10?demo`)
  await expect(page.getByText('ยังไม่เคยไป').last()).toBeVisible() // not "hidden": no switch would show them
})

test('the app people get takes no groups from a test', async ({ page }) => {
  for (const file of readdirSync('dist/assets').filter(f => f.endsWith('.js'))) expect(readFileSync(`dist/assets/${file}`, 'utf8'), file).not.toContain('testGroups')
  await page.addInitScript(`window.testGroups = ${JSON.stringify(TEN)}`)
  await page.goto('/?demo')
  await expect(page.getByRole('checkbox')).toHaveCount(3)
})
