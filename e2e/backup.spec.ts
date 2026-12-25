import { readFile, writeFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { map } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const section = (page: Page) => page.getByRole('region', { name: 'สำรองข้อมูล' })
const trip = (n: number, over: object = {}) => ({
  id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-55', group: 'solo', start: '2025-01-01', end: '2025-01-02', people: [] as string[], stops: [], note: '', ...over,
})
const file = (trips: unknown[], over: object = {}) => JSON.stringify({ app: 'trip-tracker', version: 1, exportedAt: '2026-12-24T00:00:00.000Z', trips, unreadable: [], ...over })
const stored = (page: Page) => page.evaluate(() => (globalThis as unknown as { localStorage: Record<string, string> }).localStorage.trips as string | undefined)

async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** Fills the storage once: a reload finds what the app left there. */
async function openWith(page: Page, trips: unknown[], path = '/') {
  await page.goto('/')
  await page.evaluate(`localStorage.setItem('trips', ${JSON.stringify(JSON.stringify(trips))})`)
  await open(page, path)
}
/** No person is quicker with the next button; the app takes a second tap on one spot for a double one. */
async function press(page: Page, name: string) {
  await button(page, name).click()
  await page.waitForTimeout(550)
}
const openList = (page: Page) => press(page, 'ดูเป็นรายการ')
const openImport = (page: Page) => press(page, 'นำเข้าทริปจากไฟล์') // on the empty home
async function pick(page: Page, content: string | Buffer, name = 'trips.json') {
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'นำเข้าจากไฟล์').click()
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(content) })
}
const confirm = (page: Page) => button(page, 'ได้ไฟล์แล้ว')
const marker = (page: Page) => page.evaluate(`localStorage.getItem('trips.downloaded')`)
async function download(page: Page) {
  const saved = page.waitForEvent('download')
  await button(page, 'ดาวน์โหลดทริป').click()
  const d = await saved
  return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }
}
/** A share sheet that takes files. It answers with the error of that name, or takes the file. */
const shareSheet = (page: Page, error?: string) => page.addInitScript(`
  window.shared = []
  navigator.canShare = data => data.files.length > 0
  navigator.share = async data => {
    window.shared.push(data.files[0].name)
    ${error ? `throw new DOMException('', '${error}')` : ''}
  }`)
const shared = (page: Page) => page.evaluate<string[]>('window.shared')

test('trips go into a file and come back on a new device, also after a reload', async ({ page, browser }) => {
  const trips = [trip(1, { extra: 'ค' }), trip(2)]
  await openWith(page, trips)
  await openList(page)
  await expect(section(page)).toContainText('ทริปอยู่ในเครื่องนี้เท่านั้น')
  for (const name of ['ดาวน์โหลดทริป', 'นำเข้าจากไฟล์']) expect((await button(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const { name, text } = await download(page)
  expect(name).toMatch(/^trip-tracker-\d{4}-\d\d-\d\d\.json$/)
  expect(JSON.parse(text)).toMatchObject({ app: 'trip-tracker', version: 1, trips, unreadable: [] })
  await expect(section(page).getByRole('status')).toHaveText('เริ่มดาวน์โหลด 2 ทริปแล้ว ตรวจว่ามีไฟล์ในเครื่อง')
  expect(await marker(page)).toBeNull() // a link does not tell whether the file was saved
  expect((await confirm(page).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await confirm(page).click()
  await expect(section(page).getByRole('status')).toHaveText('สำรองแล้ว 2 ทริป')
  await expect(confirm(page)).toHaveCount(0)
  await expect(section(page).getByRole('heading')).toBeFocused()
  expect(await marker(page)).toMatch(/^#/) // stands for the trips in the file

  const other = await (await browser.newContext()).newPage()
  await open(other)
  await openImport(other)
  await expect(heading(other)).toHaveText('ทริปทั้งหมด')
  await expect(section(other).getByRole('heading')).toBeFocused()
  await pick(other, text)
  await expect(section(other).getByRole('status')).toHaveText('เพิ่ม 2 ทริป ข้าม 0 ทริปที่มีอยู่แล้ว')
  await expect(other.getByRole('listitem')).toHaveCount(2)
  await pick(other, text) // the same file again
  await expect(section(other).getByRole('status')).toHaveText('เพิ่ม 0 ทริป ข้าม 2 ทริปที่มีอยู่แล้ว')
  await button(other, 'ย้อนกลับ').click()
  await open(other)
  expect(JSON.parse((await stored(other))!)).toEqual(trips)
  await expect(heading(other)).toHaveText('Trip Tracker')
  await expect(other.getByText('1 จาก 77 จังหวัด')).toBeVisible()
  await other.context().close()
})

test('the answer comes into view below a long list', async ({ page }) => {
  await openWith(page, Array.from({ length: 20 }, (_, i) => trip(i)))
  await openList(page)
  await pick(page, file([trip(20), trip(21)]))
  await expect(section(page).getByRole('status')).toBeInViewport({ ratio: 1 })
  await pick(page, '{oops')
  await expect(section(page).getByRole('alert')).toBeInViewport({ ratio: 1 })
})

test('imported trips show even when their group was off, and what cannot be read is counted and kept', async ({ page }) => {
  await openWith(page, [trip(1, { group: 'family' })])
  await openList(page)
  await page.getByRole('checkbox', { name: /ส่วนตัว/ }).click()
  await pick(page, file([trip(2), { id: 'broken' }], { unreadable: ['{old'] }))
  await expect(section(page).getByRole('status')).toHaveText('เพิ่ม 1 ทริป ข้าม 0 ทริปที่มีอยู่แล้ว อ่านไม่ได้ 2 รายการ เก็บข้อมูลเดิมไว้ในเครื่องนี้แล้ว')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  const next = JSON.parse((await download(page)).text)
  expect(next.unreadable.sort()).toEqual(['[{"id":"broken"}]', '{old'])
})

test('trips edited or deleted since the file was made: the deleted come back, the edited only on request and once', async ({ page }) => {
  const now = [trip(1, { title: 'แก้แล้ว' }), trip(2, { title: 'แก้แล้ว' })], old = file([trip(1), trip(2), trip(3)])
  await openWith(page, now)
  await openList(page)
  await expect(section(page)).toContainText('รวมทริปที่ลบไปแล้ว')
  const copies = button(page, 'เพิ่มฉบับในไฟล์แยกไว้')
  await expect(copies).toHaveCount(0)
  for (const [added, skipped] of [[1, 0], [0, 1]]) { // choosing the file again changes nothing
    await pick(page, old)
    await expect(section(page).getByRole('status')).toHaveText(`เพิ่ม ${added} ทริป ข้าม ${skipped} ทริปที่มีอยู่แล้ว 2 ทริปในไฟล์ต่างจากในเครื่องนี้ ยังไม่ได้เพิ่ม`)
    expect(JSON.parse((await stored(page))!)).toEqual([...now, trip(3)])
  }
  expect((await copies.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.evaluate(`{ window.real = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } }`)
  await copies.click()
  await expect(section(page).getByRole('alert')).toContainText('พื้นที่ในเครื่องเต็ม')
  await page.evaluate('Storage.prototype.setItem = real')
  await copies.click() // still there to try again
  await expect(section(page).getByRole('status')).toHaveText('เพิ่มฉบับในไฟล์แยกไว้แล้ว 2 ทริป')
  await expect(copies).toHaveCount(0)
  await expect(section(page).getByRole('heading')).toBeFocused()
  await expect(page.getByRole('listitem')).toHaveCount(5)
  const all = JSON.parse((await stored(page))!)
  expect(all).toEqual([...now, trip(3), { ...trip(1), id: 't1~2' }, { ...trip(2), id: 't2~2' }])
  await pick(page, old)
  await expect(section(page).getByRole('status')).toHaveText('เพิ่ม 0 ทริป ข้าม 3 ทริปที่มีอยู่แล้ว')
  await expect(copies).toHaveCount(0)
  expect(JSON.parse((await stored(page))!)).toEqual(all)
})

for (const [what, content, message] of [
  ['no JSON', 'สวัสดี', 'อ่านไฟล์นี้ไม่ได้ ไฟล์อาจเสียหาย'],
  ['another app', '{"trips":[]}', 'ไฟล์นี้ไม่ใช่ไฟล์สำรองของ Trip Tracker'],
  ['a higher version', file([trip(2)], { version: 2 }), 'ไฟล์นี้มาจาก Trip Tracker รุ่นใหม่กว่า'],
]) {
  test(`a file is refused without a change: ${what}`, async ({ page }) => {
    await openWith(page, [trip(1)])
    await openList(page)
    await pick(page, content)
    await expect(section(page).getByRole('alert')).toContainText(message)
    await expect(section(page).getByRole('alert')).toContainText('ทริปในเครื่องนี้ไม่เปลี่ยนแปลง')
    expect(await stored(page)).toBe(JSON.stringify([trip(1)]))
    await pick(page, file([trip(2)])) // another try works and takes the message away
    await expect(section(page).getByRole('status')).toContainText('เพิ่ม 1 ทริป')
    await expect(section(page).getByRole('alert')).toHaveCount(0)
  })
}

test('a file is read up to 64 MB', async ({ page }, info) => {
  await openWith(page, [trip(1)])
  await openList(page)
  const path = info.outputPath('trips.json')
  for (const [size, answer] of [[64 * 1024 * 1024 + 1, 'ไฟล์ใหญ่เกิน 64 MB'], [20 * 1024 * 1024, 'เพิ่ม 1 ทริป']] as const) {
    await writeFile(path, file([trip(2)]).padEnd(size))
    const chooser = page.waitForEvent('filechooser')
    await button(page, 'นำเข้าจากไฟล์').click()
    await (await chooser).setFiles(path)
    await expect(section(page)).toContainText(answer)
  }
})

test('a full storage refuses the whole import', async ({ page }) => {
  await openWith(page, [trip(1)])
  await openList(page)
  await pick(page, file([trip(2), trip(3, { note: 'x'.repeat(6_000_000) })], { unreadable: ['{old'] })) // browsers keep about 5 million characters
  await expect(section(page).getByRole('alert')).toContainText('พื้นที่ในเครื่องเต็ม')
  expect(await stored(page)).toBe(JSON.stringify([trip(1)]))
  expect(await page.evaluate('localStorage.length')).toBe(1)
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('with nothing to save there is no file, and a blocked storage is said', async ({ page }) => {
  await open(page)
  await openImport(page)
  await button(page, 'ดาวน์โหลดทริป').click()
  await expect(section(page).getByRole('alert')).toHaveText('ยังไม่มีทริปให้ดาวน์โหลด')
  await page.goBack() // a reload would stay in the list
  await page.addInitScript(`Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError') } })`)
  await open(page)
  await openImport(page)
  await button(page, 'ดาวน์โหลดทริป').click()
  await expect(section(page).getByRole('alert')).toContainText('เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้')
  await pick(page, file([trip(1)]))
  await expect(section(page).getByRole('alert')).toContainText('นำเข้าไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้')
})

test('the demo can be downloaded, import is off and says why', async ({ page }) => {
  await open(page, '/?demo')
  await openList(page)
  await expect(button(page, 'นำเข้าจากไฟล์')).toBeDisabled()
  await expect(section(page)).toContainText('นำเข้าไม่ได้ขณะดูทริปตัวอย่าง')
  expect(JSON.parse((await download(page)).text).trips).toHaveLength(18)
  await expect(section(page).getByRole('status')).toContainText('เริ่มดาวน์โหลด 18 ทริปแล้ว')
  await expect(confirm(page)).toHaveCount(0) // nothing to remember
  expect(await page.evaluate('localStorage.length')).toBe(0)
})

test('on a touch device the file goes to the share sheet, once', async ({ page, hasTouch }) => {
  test.skip(!hasTouch)
  await shareSheet(page)
  await openWith(page, [trip(1)])
  await openList(page)
  await button(page, 'ดาวน์โหลดทริป').click()
  await expect(section(page).getByRole('status')).toHaveText('สำรองแล้ว 1 ทริป')
  await expect(confirm(page)).toHaveCount(0)
  expect(await marker(page)).toMatch(/^#/)
  expect(await shared(page)).toEqual([expect.stringMatching(/^trip-tracker-.*\.json$/)])
})

test('a desktop with a share sheet downloads all the same', async ({ page, hasTouch }) => {
  test.skip(!!hasTouch)
  await shareSheet(page)
  await openWith(page, [trip(1)])
  await openList(page)
  await download(page)
  expect(await shared(page)).toEqual([])
})

test('a share sheet that fails is replaced by a download', async ({ page, hasTouch }) => {
  test.skip(!hasTouch)
  await shareSheet(page, 'NotAllowedError')
  await openWith(page, [trip(1)])
  await openList(page)
  expect(JSON.parse((await download(page)).text).trips).toHaveLength(1)
  await expect(confirm(page)).toBeVisible()
  expect(await marker(page)).toBeNull()
})

test('storage that lasts is asked for once a trip is saved, whatever the answer', async ({ page }) => {
  await page.addInitScript(`window.asked = 0; navigator.storage.persist = async () => { window.asked++; throw new Error('no') }`)
  const errors: Error[] = []
  page.on('pageerror', e => errors.push(e))
  await open(page, '/add/TH-55')
  await page.getByLabel('ชื่อทริป').fill('น่าน')
  await page.getByLabel('วันไป').fill('2025-01-23')
  await page.waitForTimeout(550) // sooner it would be the second tap of a double one
  expect(await page.evaluate('window.asked')).toBe(0)
  await button(page, 'วางหมุด').click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  expect(await page.evaluate('window.asked')).toBe(1)
  expect(errors).toEqual([])
})

test.describe('in Safari', () => {
  const REMINDER = 'Safari อาจลบทริปในเครื่องนี้'
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' })

  test('home reminds of trips that are in no file yet, until they are downloaded', async ({ page, hasTouch }) => {
    await shareSheet(page, hasTouch ? 'AbortError' : undefined)
    await openWith(page, [trip(1)])
    const notice = page.locator('.notice')
    await expect(notice).toContainText(REMINDER)
    for (const b of await notice.getByRole('button').all()) {
      const box = (await b.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    await notice.getByRole('button', { name: 'สำรองข้อมูล' }).click()
    await expect(section(page).getByRole('heading')).toBeFocused()
    await expect(section(page).getByRole('heading')).toBeInViewport()

    if (hasTouch) { // a share sheet that was closed is no backup
      await button(page, 'ดาวน์โหลดทริป').click()
      await expect(section(page).getByRole('status')).toHaveText('ยังไม่ได้บันทึกไฟล์')
      await expect(section(page).getByRole('alert')).toHaveCount(0)
      await page.goBack()
      await expect(notice).toBeVisible()
      await expect(notice.getByRole('button', { name: 'สำรองข้อมูล' })).toBeFocused()
      await page.evaluate('navigator.share = async () => {}')
      await notice.getByRole('button', { name: 'สำรองข้อมูล' }).click()
      await button(page, 'ดาวน์โหลดทริป').click()
    } else {
      await download(page)
      await page.goBack() // not confirmed: it may have been refused
      await expect(notice).toBeVisible()
      await notice.getByRole('button', { name: 'สำรองข้อมูล' }).click()
      await download(page)
      await confirm(page).click()
    }
    await expect(section(page).getByRole('status')).toContainText('สำรองแล้ว 1 ทริป')
    await page.goBack()
    await expect(heading(page)).toHaveText('Trip Tracker')
    await expect(notice).toHaveCount(0)

    await open(page)
    await expect(notice).toHaveCount(0)
    await openWith(page, [trip(1), trip(2)]) // one more since then
    await expect(notice).toContainText(REMINDER)
  })

  /** As another tab does. */
  const elsewhere = (page: Page, trips: unknown[]) => page.evaluate(`localStorage.trips = ${JSON.stringify(JSON.stringify(trips))}`)

  test('trips added in another tab before the download are in the file, and no reminder is left', async ({ page }) => {
    await openWith(page, [trip(1)])
    await openList(page)
    await elsewhere(page, [trip(1), trip(2)])
    expect(JSON.parse((await download(page)).text).trips).toHaveLength(2)
    await confirm(page).click()
    await expect(page.getByRole('listitem')).toHaveCount(2)
    await page.goBack()
    await expect(heading(page)).toHaveText('Trip Tracker')
    await expect(page.locator('.notice')).toHaveCount(0)
  })

  test('a trip added in another tab after the download is not in the file: the reminder stays', async ({ page }) => {
    await openWith(page, [trip(1)])
    await openList(page)
    await download(page)
    await elsewhere(page, [trip(1), trip(2)])
    await confirm(page).click()
    await expect(section(page).getByRole('status')).toHaveText('สำรองแล้ว 1 ทริป')
    expect(await marker(page)).toMatch(/^#/)
    await page.goBack()
    await expect(page.locator('.notice')).toContainText(REMINDER)
  })

  test('a trip edited since the download brings the reminder back, and the marker of an earlier version does not', async ({ page }) => {
    await openWith(page, [trip(1), trip(2)])
    await expect(page.locator('.notice')).toContainText(REMINDER)
    await page.evaluate(`localStorage.setItem('trips.downloaded', 't2')`) // the id of the last trip
    await open(page)
    await expect(page.locator('.notice')).toHaveCount(0)
    await open(page, '/t/t1/edit')
    await page.getByLabel('ชื่อทริป').fill('ชื่อใหม่')
    await button(page, 'บันทึกการแก้ไข').click()
    await expect(heading(page)).toHaveText('ชื่อใหม่')
    await open(page)
    await expect(page.locator('.notice')).toContainText(REMINDER)
  })

  test('the reminder can be closed until the next visit', async ({ page }) => {
    await openWith(page, [trip(1)])
    await page.locator('.notice').getByRole('button', { name: 'ปิด' }).click()
    await expect(page.locator('.notice')).toHaveCount(0)
    await expect(heading(page)).toBeFocused()
    await open(page)
    await expect(page.locator('.notice')).toContainText(REMINDER)
  })

  test('no reminder without trips, in the demo, or in the app on the home screen, which Safari spares', async ({ page }) => {
    await open(page)
    await expect(page.locator('.notice')).toHaveCount(0)
    await open(page, '/?demo')
    await expect(page.getByText(REMINDER)).toHaveCount(0)
    await page.addInitScript(`const real = matchMedia; window.matchMedia = q => q.includes('standalone') ? { matches: true } : real(q)`)
    await openWith(page, [trip(1)])
    await expect(page.locator('.notice')).toHaveCount(0)
  })
})

for (const [browser, userAgent] of [
  ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'],
  ['Chrome on an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1'],
]) {
  test.describe(browser, () => {
    test.use({ userAgent })
    test('shows no reminder about Safari', async ({ page }) => {
      await openWith(page, [trip(1)])
      await expect(page.locator('.notice')).toHaveCount(0)
    })
  })
}
