import { expect, type Page, test } from '@playwright/test'
import { camera, expectInFreeArea, map, riseOf, tapTile } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const more = (page: Page) => button(page, 'ตัวเลือกของทริป')
const save = (page: Page) => button(page, 'บันทึกการแก้ไข')
const title = (page: Page) => page.getByLabel('ชื่อทริป')
const question = (page: Page) => page.getByRole('alertdialog')
const said = (page: Page) => page.locator('main > [role=status]')
const raw = (page: Page) => page.evaluate<string>(`localStorage.getItem('trips')`)
const stored = async (page: Page): Promise<Record<string, unknown>[]> => JSON.parse(await raw(page) ?? '[]')
/** As another tab does. */
const elsewhere = (page: Page, trips: unknown[]) => page.evaluate(`localStorage.trips = ${JSON.stringify(JSON.stringify(trips))}`)

const trip = (n: number, over: object = {}) => ({
  id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-55', group: 'solo', start: `2025-0${n}-01`, end: `2025-0${n}-02`, people: ['มิน'], stops: ['ปัว'], note: 'ฝน', ...over,
})
async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** Fills the storage once: a reload finds what the app left there. */
async function openWith(page: Page, trips: unknown[], path = '/') {
  await page.goto('/')
  await elsewhere(page, trips)
  await open(page, path)
}
/** No person is quicker with the next button; the app takes a second tap on one spot for a double one. */
const pause = (page: Page) => page.waitForTimeout(550)
async function edit(page: Page) {
  await more(page).click()
  await button(page, 'แก้ไข').click()
  await expect(title(page)).toBeVisible()
  await pause(page)
}
async function askToDelete(page: Page) {
  await more(page).click()
  await button(page, 'ลบทริป').click()
  await expect(question(page)).toBeVisible()
}
async function choose(page: Page, name: string) {
  await page.getByRole('searchbox').fill(name)
  await page.keyboard.press('Enter')
  await pause(page)
  await button(page, 'ใช้จังหวัดนี้').click()
}

test('title, dates, province and group are edited, and show on the trip, the map and the list', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1, { photo: 7 }), trip(2)])
  await tapTile(page, 'TH-55', hasTouch)
  await page.getByRole('link', { name: 'ทริปที่ 1' }).click()
  await edit(page)
  await expect(page).toHaveURL('/t/t1/edit')
  await expect(page).toHaveTitle('แก้ไขทริป · Trip Tracker')
  await expect(heading(page)).toBeFocused()
  await expect(title(page)).toHaveValue('ทริปที่ 1')
  await expect(page.getByLabel('วันไป')).toHaveValue('2025-01-01')
  await expect(page.getByLabel('วันกลับ')).toHaveValue('2025-01-02')
  await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'มิน' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'ปัว' })).toBeChecked()
  await expect(page.getByLabel('บันทึก', { exact: true })).toHaveValue('ฝน')

  await title(page).fill('ภูกระดึง')
  await page.getByLabel('วันกลับ').fill('2025-01-05')
  await page.getByRole('radio', { name: 'ครอบครัว' }).check()
  await button(page, 'เปลี่ยน').click()
  await expect(page.getByText('เคยไปแล้ว 1 ทริป ทริปนี้จะเป็นชั้นที่ 2')).toBeVisible() // itself not counted
  await choose(page, 'เลย')
  await expect(page).toHaveURL('/t/t1/edit')
  await expect(title(page)).toHaveValue('ภูกระดึง')
  expect(await stored(page)).toEqual([trip(1, { photo: 7 }), trip(2)]) // nothing yet
  await pause(page)
  await save(page).click()

  await expect(page).toHaveURL('/t/t1')
  await expect(heading(page)).toHaveText('ภูกระดึง')
  await expect(page.getByText('เลย · 1-5 ม.ค. 2568')).toBeVisible()
  await expect(said(page)).toHaveText('บันทึกทริป ภูกระดึง แล้ว')
  await expectInFreeArea(page, 'TH-42', riseOf(1))
  expect(await stored(page)).toEqual([trip(1, { title: 'ภูกระดึง', tileId: 'TH-42', group: 'family', end: '2025-01-05', photo: 7 }), trip(2)])

  await page.goBack() // not into the form
  await expect(page).toHaveURL('/p/TH-55')
  await expect(heading(page)).toHaveText('น่าน')
  await page.goBack()
  await expect(page.getByText('2 จาก 77 จังหวัด')).toBeVisible()
  await pause(page)
  await button(page, 'ดูเป็นรายการ').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'ภูกระดึง' })).toContainText('เลย · 1-5 ม.ค. 2568 · ครอบครัว')
})

test('an edit opened by its address saves once on a double tap, and back leads to the map', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2)], '/t/t1/edit')
  await title(page).fill('ใหม่')
  await pause(page)
  const box = (await save(page).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2
  for (let i = 0; i < 2; i++) await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
  await expect(heading(page)).toHaveText('ใหม่')
  await page.waitForTimeout(300)
  await expect(page).toHaveURL('/t/t1')
  expect(await stored(page)).toEqual([trip(1, { title: 'ใหม่' }), trip(2)])
  await page.goBack()
  await expect(page).not.toHaveURL(/edit/)
})

test('another province is taken over only when confirmed, also after a tap on the map', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await edit(page)
  await title(page).fill('ใหม่')
  await tapTile(page, 'TH-54', hasTouch)
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('แพร่')
  await page.goBack()
  await expect(title(page)).toHaveValue('ใหม่')
  await expect(page.locator('.place')).toContainText('น่าน')
  await expect(button(page, 'เปลี่ยน')).toBeFocused()
  await button(page, 'เปลี่ยน').click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('น่าน')
  await page.getByRole('button', { name: /ย้อนกลับ|ปิด/ }).click()
  await expect(page).toHaveURL('/t/t1/edit')
  await pause(page)
  await page.getByRole('button', { name: /ย้อนกลับ|ปิด/ }).click() // leaves without saving
  await expect(heading(page)).toHaveText('ทริปที่ 1')
  await expect(more(page)).toBeFocused()
  expect(await stored(page)).toEqual([trip(1)])
})

const unsaved = (page: Page) => page.getByText('มีการแก้ไขที่ยังไม่ได้บันทึก')
const leave = async (page: Page) => {
  await page.goBack()
  await expect(more(page)).toBeVisible()
  await pause(page)
}

test('an unsaved edit is kept for its trip, says so, and can be dropped', async ({ page }) => {
  await openWith(page, [trip(1), trip(2)], '/t/t1')
  await edit(page)
  await leave(page) // nothing written
  await edit(page)
  await expect(unsaved(page)).toHaveCount(0)
  await title(page).fill('ค้างไว้')
  await leave(page)
  await page.evaluate(`history.pushState({ depth: 2, from: '/t/t1' }, '', '/t/t2'); dispatchEvent(new PopStateEvent('popstate'))`) // another trip in between
  await edit(page)
  await expect(title(page)).toHaveValue('ทริปที่ 2')
  await expect(unsaved(page)).toHaveCount(0)
  await title(page).fill('บันทึกแล้ว')
  await save(page).click()
  await expect(heading(page)).toHaveText('บันทึกแล้ว')
  await leave(page)

  await edit(page)
  await expect(title(page)).toHaveValue('ค้างไว้')
  await expect(unsaved(page)).toBeVisible()
  await button(page, 'เริ่มจากฉบับที่บันทึกไว้').click()
  await expect(title(page)).toHaveValue('ทริปที่ 1')
  await expect(unsaved(page)).toHaveCount(0)
  await expect(heading(page)).toBeFocused()

  await title(page).fill('ใหม่')
  await save(page).press('Enter')
  await expect(heading(page)).toHaveText('ใหม่')
  await pause(page)
  await edit(page)
  await expect(title(page)).toHaveValue('ใหม่') // saved: nothing left over
  await expect(unsaved(page)).toHaveCount(0)
  expect(await stored(page)).toEqual([trip(1, { title: 'ใหม่' }), trip(2, { title: 'บันทึกแล้ว' })])
})

test('a continued edit is saved once, however quick the second press', async ({ page }) => {
  await openWith(page, [trip(1)])
  await tapTile(page, 'TH-55', false)
  await edit(page)
  await title(page).fill('แก้ค้างไว้')
  await page.goBack()
  await edit(page)
  await page.evaluate(`(async () => {
    const press = () => document.querySelector('form.sheet button.primary')?.click()
    press()
    for (let i = 0; i < 20; i++) await null // the app has drawn the save, the browser has not gone back yet
    press()
  })()`)
  await expect(heading(page)).toHaveText('แก้ค้างไว้')
  await page.waitForTimeout(400)
  await expect(page).toHaveURL('/t/t1')
})

test('an unsaved edit of a trip that changed since is not continued', async ({ page }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await edit(page)
  await title(page).fill('ค้างไว้')
  await leave(page)
  await elsewhere(page, [trip(1, { note: 'จากอีกแท็บ' })])
  await edit(page)
  await expect(title(page)).toHaveValue('ทริปที่ 1')
  await expect(page.getByLabel('บันทึก', { exact: true })).toHaveValue('จากอีกแท็บ')
  await expect(unsaved(page)).toHaveCount(0)
})

test('the form opens with what is stored now, and not at all for a trip that is gone', async ({ page }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await elsewhere(page, [trip(1, { title: 'จากอีกแท็บ' })])
  await edit(page)
  await expect(title(page)).toHaveValue('จากอีกแท็บ')
  await leave(page)
  await expect(heading(page)).toHaveText('จากอีกแท็บ')
  await elsewhere(page, [])
  await more(page).click()
  await button(page, 'แก้ไข').click()
  await expect(heading(page)).toHaveText('ไม่พบทริปนี้')
  await expect(heading(page)).toBeFocused()
  await expect(page).toHaveURL('/t/t1')
})

test('an edit of the note leaves odd dates and texts as they are stored, also after a visit to their fields', async ({ page }) => {
  const odd = { title: ' ปัว  หน้าหนาว', start: '2568-01-01', end: '2570-01-01' }
  await openWith(page, [trip(1, odd)], '/t/t1/edit')
  for (const label of ['ชื่อทริป', 'วันไป', 'วันกลับ']) await page.getByLabel(label).focus()
  await page.getByLabel('บันทึก', { exact: true }).fill('ใหม่')
  await save(page).click()
  await expect(more(page)).toBeVisible()
  expect(await stored(page)).toEqual([trip(1, { ...odd, note: 'ใหม่' })])
})

test('saving the same title twice is announced twice', async ({ page }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await page.evaluate(`{ window.news = 0; new MutationObserver(() => window.news++).observe(document.querySelector('main > [role=status]'), { childList: true, characterData: true, subtree: true }) }`)
  for (const n of [1, 2]) {
    await edit(page)
    await save(page).click()
    await expect(said(page)).toHaveText('บันทึกทริป ทริปที่ 1 แล้ว')
    await expect.poll(() => page.evaluate('window.news')).toBe(n)
    await pause(page)
  }
})

test('the draft of a new trip survives an edit in between', async ({ page }) => {
  await openWith(page, [trip(1)])
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await choose(page, 'เลย')
  await title(page).fill('ร่าง')
  await page.goBack()
  await page.goBack()
  await page.getByRole('link', { name: /ทริปที่ 1/ }).first().click()
  await edit(page)
  await title(page).fill('แก้แล้ว')
  await save(page).click()
  await expect(heading(page)).toHaveText('แก้แล้ว')
  await page.goBack()
  await pause(page)
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('เลย')
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(title(page)).toHaveValue('ร่าง')
})

test('an edit is held to the rules of the form, and shows a group that was off', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2, { group: 'family', tileId: 'TH-42' })])
  await page.getByRole('checkbox', { name: 'ครอบครัว' }).uncheck()
  await tapTile(page, 'TH-55', hasTouch)
  await edit(page)
  await title(page).fill(' ')
  await save(page).click()
  await expect(title(page)).toBeFocused()
  await expect(title(page)).toHaveAccessibleDescription('ตั้งชื่อทริปก่อน')
  await title(page).fill('ใหม่')
  const tomorrow = new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10)
  await page.getByLabel('วันไป').fill(tomorrow)
  await save(page).press('Enter')
  await expect(page.getByLabel('วันไป')).toBeFocused()
  await expect(page.getByLabel('วันไป')).toHaveAccessibleDescription('เลือกวันไปไม่เกินวันนี้')
  expect(await stored(page)).toHaveLength(2)
  expect((await stored(page))[0]).toEqual(trip(1))
  await page.getByLabel('วันไป').fill('2568-01-02')
  await page.getByRole('radio', { name: 'ครอบครัว' }).check()
  await save(page).press('Enter')
  await expect(heading(page)).toHaveText('ใหม่')
  expect((await stored(page))[0]).toEqual(trip(1, { title: 'ใหม่', group: 'family', start: '2025-01-02' }))
  await page.goBack()
  await expect(page.getByRole('checkbox', { name: 'ครอบครัว' })).toBeChecked()
})

for (const [what, now, message, after] of [
  ['edited', [trip(1, { note: 'จากอีกแท็บ' }), trip(3)], 'ทริปนี้ถูกแก้ไขจากแท็บอื่นแล้ว', 'จากอีกแท็บ'],
  ['deleted', [trip(3)], 'ทริปนี้ถูกลบจากแท็บอื่นแล้ว', 'ไม่พบทริปนี้'],
] as const) {
  test(`a trip ${what} in another tab is not written over, and what was typed stays`, async ({ page }) => {
    await openWith(page, [trip(1)], '/t/t1')
    await edit(page)
    await title(page).fill('พิมพ์ไว้')
    await elsewhere(page, [...now])
    for (let i = 0; i < 2; i++) { // pressing again does not force it
      await save(page).press('Enter')
      await expect(page.getByRole('alert')).toContainText(message)
      await expect(title(page)).toHaveValue('พิมพ์ไว้')
      expect(await stored(page)).toEqual(now)
    }
    await page.goBack()
    await expect(page.locator('.screen').getByText(after).last()).toBeVisible() // as it is now
  })
}

test('a full storage refuses an edit and keeps the form', async ({ page }) => {
  await openWith(page, [trip(1)], '/t/t1/edit')
  await page.evaluate(`Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }`)
  await title(page).fill('ใหม่')
  await save(page).click()
  await expect(page.getByRole('alert')).toHaveText('บันทึกไม่ได้ พื้นที่ในเครื่องเต็ม')
  await expect(title(page)).toHaveValue('ใหม่')
  expect(await stored(page)).toEqual([trip(1)])
})

test('deleting asks first, then leads to the province while it has trips, else to the map, and back never to a missing trip', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2), trip(3, { tileId: 'TH-42' })])
  await tapTile(page, 'TH-55', hasTouch)
  await page.getByRole('link', { name: 'ทริปที่ 1' }).click()
  if (!hasTouch) { // the trip comes twice in the history
    await page.getByRole('link', { name: 'แผนที่ทั้งหมด' }).click()
    await tapTile(page, 'TH-55', hasTouch)
    await page.getByRole('link', { name: 'ทริปที่ 1' }).click()
  }
  await askToDelete(page)
  await expect(question(page)).toHaveAccessibleName('ลบทริป "ทริปที่ 1" ใช่ไหม ลบแล้วเรียกคืนไม่ได้')
  await expect(button(page, 'ยกเลิก')).toBeFocused()
  await button(page, 'ยกเลิก').click()
  await expect(question(page)).toBeHidden()
  await expect(more(page)).toBeFocused()
  expect(await stored(page)).toHaveLength(3)

  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(page).toHaveURL('/p/TH-55')
  await expect(heading(page)).toHaveText('น่าน')
  await expect(heading(page)).toBeFocused()
  await expect(said(page)).toHaveText('ลบทริป ทริปที่ 1 แล้ว')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  expect(await stored(page)).toEqual([trip(2), trip(3, { tileId: 'TH-42' })])
  await page.goBack()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page).toHaveURL('/')

  await tapTile(page, 'TH-55', hasTouch) // its only trip
  await expect(heading(page)).toHaveText('ทริปที่ 2')
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(page).toHaveURL('/')
  await expect(page.getByText('1 จาก 77 จังหวัด')).toBeVisible()
  await page.goBack()
  await expect(page).not.toHaveURL(/\/t\//)
  await open(page)
  expect(await stored(page)).toEqual([trip(3, { tileId: 'TH-42' })])
})

test('after a delete that began on the page of the province the focus is in the screen that shows', async ({ page }) => {
  await openWith(page, [trip(1), trip(2)], '/p/TH-55')
  await page.getByRole('link', { name: 'ทริปที่ 1' }).click()
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(heading(page)).toHaveText('น่าน')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.waitForTimeout(200)
  await expect(heading(page)).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL('/')
})

test('a province whose other trips are hidden is not where a delete leads', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2, { group: 'family' })])
  await page.getByRole('checkbox', { name: 'ครอบครัว' }).uncheck()
  await tapTile(page, 'TH-55', hasTouch)
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(page).toHaveURL('/')
  expect(await stored(page)).toHaveLength(1)
})

for (const [width, height] of [[390, 844], [320, 568], [740, 360], [1280, 800]]) {
  test(`double taps on ${width} x ${height} delete one trip, and only after the question`, async ({ page, hasTouch }) => {
    await page.setViewportSize({ width, height })
    await openWith(page, [trip(1), trip(2), trip(3)], '/t/t3')
    const twice = async (name: string) => {
      const box = (await button(page, name).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2
      for (const clickCount of [1, 2]) {
        if (hasTouch) await page.touchscreen.tap(x, y)
        else {
          await page.mouse.move(x, y)
          await page.mouse.down({ clickCount })
          await page.mouse.up({ clickCount })
        }
        if (clickCount === 1) await page.waitForTimeout(100)
      }
      await page.waitForTimeout(300)
    }
    await more(page).click()
    await twice('ลบทริป')
    await expect(question(page)).toBeVisible()
    expect(await stored(page)).toHaveLength(3)
    await twice('ลบ')
    await expect(page).toHaveURL('/p/TH-55')
    await expect(heading(page)).toHaveText('น่าน')
    expect(await stored(page)).toEqual([trip(1), trip(2)])
  })
}

test('a delete that cannot be done says why and changes nothing; a trip edited elsewhere is shown first', async ({ page }) => {
  await openWith(page, [trip(1)], '/t/t1')
  const now = [trip(1, { note: 'จากอีกแท็บ' })]
  await elsewhere(page, now)
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(question(page).getByRole('alert')).toContainText('ถูกแก้ไขจากแท็บอื่นแล้ว')
  await expect(button(page, 'ลบ')).toBeDisabled() // the second of two taps would delete what was never seen
  await expect(button(page, 'ยกเลิก')).toBeFocused()
  expect(await stored(page)).toEqual(now)
  await page.keyboard.press('Enter')
  await expect(page.getByText('จากอีกแท็บ')).toBeVisible()

  await page.evaluate(`{ window.real = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } }`)
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(question(page).getByRole('alert')).toHaveText('ลบไม่ได้ พื้นที่ในเครื่องเต็ม')
  expect(await stored(page)).toEqual(now)
  await button(page, 'ยกเลิก').click()
  await page.evaluate('Storage.prototype.setItem = real')
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(page.getByText('แผนที่นี้รอสีจากคุณ')).toBeVisible()
  expect(await stored(page)).toEqual([])
})

test('a refused delete says why also when the trip has moved to a hidden group', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2, { tileId: 'TH-42', group: 'family' })])
  await page.getByRole('checkbox', { name: 'ครอบครัว' }).uncheck()
  await tapTile(page, 'TH-55', hasTouch)
  await elsewhere(page, [trip(1, { group: 'family' })])
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(question(page).getByRole('alert')).toContainText('ถูกแก้ไขจากแท็บอื่นแล้ว')
  await button(page, 'ยกเลิก').click()
  await expect(page.locator('.badge')).toHaveText('ครอบครัว')
  expect(await stored(page)).toHaveLength(1)
})

test('the second tap of two does not reach what a dialog leaves or brings', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await camera(page)
  const twice = async (x: number, y: number) => {
    for (const clickCount of [1, 2]) {
      if (hasTouch) await page.touchscreen.tap(x, y)
      else {
        await page.mouse.move(x, y)
        await page.mouse.down({ clickCount })
        await page.mouse.up({ clickCount })
      }
      if (clickCount === 1) await page.waitForTimeout(100)
    }
    await page.waitForTimeout(500)
  }
  const middle = async (name: string) => {
    const { x, y, width, height } = (await button(page, name).boundingBox())!
    return [x + width / 2, y + height / 2] as const
  }
  await twice(...await middle('ตัวเลือกของทริป'))
  await expect(button(page, 'แก้ไข')).toBeVisible() // open, not closed again

  const free = (await page.locator('.free').boundingBox())!
  await twice(free.x + free.width / 2, free.y + free.height / 2) // beside the menu, on the province
  await expect(button(page, 'แก้ไข')).toBeHidden()
  await expect(page).toHaveURL('/t/t1')

  await askToDelete(page)
  await twice(...await middle('ยกเลิก'))
  await expect(question(page)).toBeHidden()
  await expect(page).toHaveURL('/t/t1')
  await expect(heading(page)).toHaveText('ทริปที่ 1')
  expect(await map(page).getAttribute('data-tapped')).not.toBeNull() // there was a province
})

test('the menu works by keyboard, closes on Escape and on a tap beside it, which does not reach the map', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1)], '/t/t1')
  await camera(page)
  await more(page).focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'แก้ไข')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button(page, 'แก้ไข')).toBeHidden()
  await expect(more(page)).toBeFocused()

  await page.keyboard.press('Enter')
  if (hasTouch) await page.touchscreen.tap(60, 200)
  else await page.mouse.click(300, 300)
  await expect(button(page, 'แก้ไข')).toBeHidden()
  expect(await map(page).getAttribute('data-tapped')).toBeNull()

  await more(page).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'ปิด' }).click()
  await expect(button(page, 'แก้ไข')).toBeHidden()
  await expect(more(page)).toBeFocused()

  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(button(page, 'ลบทริป')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'ยกเลิก')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(question(page)).toBeHidden()
  await expect(more(page)).toBeFocused()
  expect(await stored(page)).toHaveLength(1)

  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/t/t1/edit')
})

test('the demo keeps edits and deletes in memory only', async ({ page }) => {
  await open(page, '/t/sample-1?demo')
  await edit(page)
  await title(page).fill('ใหม่')
  await save(page).click()
  await expect(page).toHaveURL('/t/sample-1?demo')
  await expect(heading(page)).toHaveText('ใหม่')
  await pause(page)
  await askToDelete(page)
  await button(page, 'ลบ').click()
  await expect(page).toHaveURL('/p/TH-50?demo')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  expect(await page.evaluate('localStorage.length')).toBe(0)
  await open(page, '/t/sample-1?demo')
  await expect(heading(page)).toHaveText('หนาวแรกบนดอย')
})

test('an unknown trip cannot be edited', async ({ page }) => {
  for (const path of ['/t/none/edit', '/t/none/edit/place']) {
    await openWith(page, [trip(1)], path)
    await expect(heading(page)).toHaveText('ไม่พบทริปนี้')
  }
})

for (const [width, height] of [[360, 740], [320, 568], [740, 360], [1280, 800]]) {
  test(`menu, question and form fit ${width} x ${height} with a long title`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openWith(page, [trip(1, { title: 'ก'.repeat(80) })], '/t/t1')
    const faults = (of: string) => page.evaluate<string[]>(`[...document.querySelectorAll('${of}, ${of} *')].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('svg')).flatMap(e => {
      const { left, top, right, bottom, width, height } = e.getBoundingClientRect(), name = e.tagName + '.' + e.className, found = []
      if (width > 1 && (left < -0.5 || right > innerWidth + 0.5 || ('${of}' === 'dialog' && (top < -0.5 || bottom > innerHeight + 0.5)))) found.push('outside ' + name)
      if (e.matches('button') && Math.min(width, height) < 44) found.push('small target ' + name)
      if (e.innerText?.trim() && parseFloat(getComputedStyle(e).fontSize) < 13) found.push('small text ' + name)
      return found
    })`)
    expect(await faults('.screen')).toEqual([])
    await more(page).click()
    expect(await faults('dialog')).toEqual([])
    await button(page, 'ลบทริป').click()
    expect(await faults('dialog')).toEqual([])
    await button(page, 'ยกเลิก').click()
    await edit(page)
    expect(await faults('.screen')).toEqual([])
    await expect(button(page, 'เปลี่ยน')).toBeVisible()
  })
}
