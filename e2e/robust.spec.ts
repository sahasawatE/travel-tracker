import { expect, type Page, test } from '@playwright/test'
import { map } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const trip = (n: number, over: object = {}) => ({
  id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-55', group: 'solo', start: '2025-01-01', end: '2025-01-02', people: [] as string[], stops: [], note: '', ...over,
})
const seed = (page: Page, trips: unknown[]) => page.addInitScript(`localStorage.setItem('trips', ${JSON.stringify(JSON.stringify(trips))})`)
async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
const BLOCKED = `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError') } })`

test('without checkVisibility, as before Safari 17.4, back from a trip and from the form leads home', async ({ page }) => {
  await page.addInitScript('delete Element.prototype.checkVisibility')
  await seed(page, [trip(1)])
  await open(page)

  const card = page.getByRole('link', { name: /ทริปที่ 1/ }).first() // the newest trip
  await card.click()
  await expect(heading(page)).toHaveText('ทริปที่ 1')
  await page.goBack()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(card).toBeFocused()

  const add = page.getByRole('button', { name: 'เพิ่มทริป' })
  await add.click()
  await expect(heading(page)).toHaveText('ไปจังหวัดไหนมา')
  await page.goBack()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(add).toBeFocused()
})

test('when the script cannot be loaded, the page says what to do', async ({ page }) => {
  await page.route('**/*.js', route => route.abort())
  await page.goto('/')
  await expect(page.getByText('กำลังเปิด Trip Tracker')).toBeVisible()
  await expect(page.getByText('โหลดหน้านี้อีกครั้ง')).toBeVisible()
})

test('a render error shows a message and a way back, and leaves the trips alone', async ({ page }) => {
  await seed(page, [trip(1)])
  await page.addInitScript(`Object.defineProperty(History.prototype, 'state', { get() { throw new Error('forced by the test') } })`)
  await page.goto('/p/TH-55')
  await expect(page.getByRole('alert')).toContainText('เกิดข้อผิดพลาด')
  for (const target of [page.getByRole('button', { name: 'โหลดใหม่' }), page.getByRole('link', { name: 'กลับไปที่แผนที่' })]) {
    const box = (await target.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  await expect(page.getByRole('link', { name: 'กลับไปที่แผนที่' })).toHaveAttribute('href', '/')
  expect(await page.evaluate<string>(`localStorage.getItem('trips')`)).toBe(JSON.stringify([trip(1)]))
})

test('blocked storage is said on home', async ({ page }) => {
  await page.addInitScript(BLOCKED)
  await open(page)
  await expect(page.locator('.notice')).toHaveText('เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้ ทริปที่เพิ่มจะบันทึกไม่ได้')
})

test('the demo says its trips are samples and additions are not kept, also with storage blocked', async ({ page }) => {
  await page.addInitScript(BLOCKED)
  await open(page, '/?demo')
  await expect(page.locator('.notice')).toHaveText('นี่คือทริปตัวอย่าง ทริปที่เพิ่มจะไม่ถูกเก็บไว้')
})

test('home has no notice otherwise', async ({ page }) => {
  await open(page)
  await expect(page.locator('.notice')).toHaveCount(0)
})

test('the form shows the eight most recent names, the chosen ones always, and the rest on request', async ({ page }) => {
  const names = Array.from({ length: 12 }, (_, i) => `เพื่อน${i + 1}`)
  await seed(page, names.map((name, i) => trip(i, { people: [name] }))) // the last one added is the most recent
  await open(page, '/add/TH-55')
  const people = page.getByRole('group', { name: 'ไปกับใคร' }), chips = people.getByRole('checkbox')
  const all = people.getByRole('button', { name: 'ดูทั้งหมด' })
  await expect(chips).toHaveCount(8)
  await expect(people.getByRole('checkbox', { name: 'เพื่อน12' })).toBeVisible()
  await expect(people.getByRole('checkbox', { name: 'เพื่อน4', exact: true })).toHaveCount(0)
  expect((await all.boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await all.click()
  await expect(chips).toHaveCount(12)
  await expect(all).toHaveCount(0)
  await expect(people.getByRole('checkbox', { name: 'เพื่อน4', exact: true })).toBeFocused() // the first one it brought
  await people.getByRole('checkbox', { name: 'เพื่อน1', exact: true }).check()

  // away and back: the form starts over, what was written stays
  await page.waitForTimeout(550) // sooner it would be the second tap of a double one
  await page.getByRole('button', { name: /ย้อนกลับ|ปิด/ }).click()
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await page.getByRole('searchbox').fill('น่าน')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(550)
  await page.getByRole('button', { name: 'ใช้จังหวัดนี้' }).click()
  await expect(chips).toHaveCount(9) // the chosen one stays among the recent ones
  await expect(people.getByRole('checkbox', { name: 'เพื่อน1', exact: true })).toBeChecked()
})
