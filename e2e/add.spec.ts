import { expect, type Locator, type Page, test } from '@playwright/test'
import { attribute, camera, expectInFreeArea, freeArea, frames, map, riseOf, tapTile, tilePoint } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = (page: Page) => page.getByRole('searchbox', { name: 'ค้นหาจังหวัด' })
const save = (page: Page) => button(page, 'วางหมุด')
const stored = (page: Page): Promise<{ id: string; title: string; tileId: string; group: string; start: string; end: string; people: string[]; stops: string[]; note: string }[]> =>
  page.evaluate(`JSON.parse(localStorage.getItem('trips') ?? '[]')`)

const trip = (n: number, over: object = {}) => ({
  id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-55', group: 'solo', start: `2025-0${n}-01`, end: `2025-0${n}-02`, people: [], stops: [], note: '', ...over,
})
/** Fills the storage once: a reload finds what the app left there. */
async function openWith(page: Page, trips: unknown[], path = '/') {
  await page.goto('/')
  await page.evaluate(`localStorage.setItem('trips', ${JSON.stringify(JSON.stringify(trips))})`)
  await open(page, path)
}
async function open(page: Page, path = '/') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}
/** No person is quicker with the next button; the app takes a second tap on one spot for a double one. */
const pause = (page: Page) => page.waitForTimeout(550)
/** Step 1 by search. */
async function choose(page: Page, name: string) {
  await search(page).fill(name)
  await page.keyboard.press('Enter')
  await pause(page)
  await button(page, 'ใช้จังหวัดนี้').click()
}
async function fill(page: Page, title = 'ปัวหน้าหนาว', start = '2025-01-23', end = '2025-01-25') {
  await page.getByLabel('ชื่อทริป').fill(title)
  await page.getByLabel('วันไป').fill(start)
  await page.getByLabel('วันกลับ').fill(end)
  await pause(page)
}
const twoFrames = (page: Page) => page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
/** From here the test turns the clock: the map is as far as it says, however busy the machine is. */
async function holdClock(page: Page) {
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)
}
/** The camera shows the tile in the middle of what home leaves free, as large as in screen 14. */
async function expectShown(page: Page, id: string, layers: number) {
  const c = await camera(page), p = await tilePoint(page, id), free = await freeArea(page), r = c.r * c.zoom
  expect(r).toBeCloseTo(54, 0)
  expect(p.x).toBeCloseTo(free.x + free.width / 2, 0)
  expect(p.y + (((Math.sqrt(3) / 2) * 0.72 - riseOf(layers)) * r) / 2).toBeCloseTo(free.y + free.height / 2, 0)
}

test('a trip to Nan is added in two steps, lands on the map as the second layer, and stays', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1)])
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await expect(page).toHaveURL('/add')
  await expect(heading(page)).toHaveText('ไปจังหวัดไหนมา')
  await expect(heading(page)).toBeFocused()
  await expect(button(page, 'ใช้จังหวัดนี้')).toBeDisabled()
  await tapTile(page, 'TH-55', hasTouch)
  await expect(page.getByText('เคยไปแล้ว 1 ทริป ทริปนี้จะเป็นชั้นที่ 2')).toBeVisible()
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(page).toHaveURL('/add/TH-55')
  await expect(heading(page)).toBeFocused()

  await fill(page, '  ปัวหน้าหนาว ')
  await expect(page.getByText('23-25 ม.ค. 2568')).toBeVisible()
  await page.getByRole('radio', { name: 'แก๊งเพื่อน' }).check()
  await page.getByLabel('พิมพ์ชื่อคนที่ไปด้วย').fill('มิน')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('checkbox', { name: 'มิน' })).toBeChecked()
  await page.getByLabel('พิมพ์ชื่อคนที่ไปด้วย').fill('ต้น') // left in the box
  await page.getByLabel('พิมพ์ชื่อที่เที่ยวหรือร้าน').fill('วัดภูมินทร์')
  await button(page, 'เพิ่มจุดแวะ').click()
  await page.getByLabel('บันทึก').fill('หมอกเต็มทุ่ง')
  await save(page).click()

  await expect(page).toHaveURL('/')
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expectShown(page, 'TH-55', 2)
  await tapTile(page, 'TH-55', hasTouch)
  await expect(page.getByRole('listitem')).toContainText(['ปัวหน้าหนาว', 'ทริปที่ 1']) // newest first

  await page.reload()
  await expect(page.getByRole('listitem')).toHaveCount(2)
  const all = await stored(page)
  expect(all).toHaveLength(2)
  expect(all[1]).toMatchObject({ title: 'ปัวหน้าหนาว', tileId: 'TH-55', group: 'friends', start: '2025-01-23', end: '2025-01-25', people: ['มิน', 'ต้น'], stops: ['วัดภูมินทร์'], note: 'หมอกเต็มทุ่ง' })
})

test('search finds provinces by full and short name, says when there is none, and moves the map there', async ({ page }) => {
  await open(page, '/add')
  await search(page).fill('ปารีส')
  await expect(page.getByText('ไม่พบจังหวัดที่ชื่อ “ปารีส”')).toBeVisible()
  await search(page).fill('โค ราช')
  await expect(page.getByRole('listitem')).toHaveText(['นครราชสีมา'])
  await search(page).fill('น่าน')
  await button(page, 'น่าน').click()
  await expect(page.getByText('ยังไม่เคยไป ทริปนี้จะเป็นชั้นแรก')).toBeVisible()
  await expect(search(page)).toHaveValue('')
  await expectInMiddle(page, 'TH-55')
  await search(page).fill('กรุงเทพ')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('กรุงเทพฯ')
  await expectInMiddle(page, 'TH-10')
})
async function expectInMiddle(page: Page, id: string) {
  await camera(page)
  const p = await tilePoint(page, id), free = await freeArea(page)
  expect(Math.abs(p.x - free.x - free.width / 2)).toBeLessThan(2)
  expect(p.y).toBeGreaterThan(free.y + free.height / 2)
  expect(p.y).toBeLessThan(free.y + free.height)
}

test('what is missing or wrong is said under its field, and nothing is saved', async ({ page }) => {
  await open(page, '/add/TH-55')
  await save(page).click()
  const title = page.getByLabel('ชื่อทริป'), start = page.getByLabel('วันไป'), end = page.getByLabel('วันกลับ')
  await expect(title).toBeFocused()
  await expect(title).toHaveAccessibleDescription('ตั้งชื่อทริปก่อน')
  await expect(start).toHaveAccessibleDescription('เลือกวันไปก่อน')
  await title.fill('ปัว')
  await expect(page.getByText('ตั้งชื่อทริปก่อน')).toBeHidden()

  await start.fill('2025-01-23')
  await expect(end).toHaveValue('2025-01-23') // follows
  await end.fill('2025-01-20')
  await save(page).click()
  await expect(end).toBeFocused()
  await expect(end).toHaveAccessibleDescription('วันกลับอยู่ก่อนวันไป')
  const [above, below] = [await end.boundingBox(), await page.getByText('วันกลับอยู่ก่อนวันไป').boundingBox()]
  expect(below!.y - above!.y - above!.height).toBeLessThan(10)

  const tomorrow = new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10)
  await start.fill(tomorrow)
  await end.fill(tomorrow)
  await save(page).click()
  await expect(start).toBeFocused()
  await expect(start).toHaveAccessibleDescription('เลือกวันไปไม่เกินวันนี้')
  await expect(page).toHaveURL('/add/TH-55')
  expect(await stored(page)).toEqual([])
})

test('a save that fails says so, keeps the form, and works once there is room', async ({ page }) => {
  await openWith(page, [trip(1)], '/add/TH-55')
  await page.evaluate(`{
    const real = Storage.prototype.setItem
    window.free = () => { Storage.prototype.setItem = real }
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  }`)
  await fill(page)
  await save(page).click()
  await expect(page.getByRole('alert')).toHaveText('บันทึกไม่ได้ พื้นที่ในเครื่องเต็ม')
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('ปัวหน้าหนาว')
  expect(await stored(page)).toHaveLength(1)
  await page.evaluate('free()')
  await save(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  expect(await stored(page)).toHaveLength(2)
})

test('storage that is blocked is not called full', async ({ page }) => {
  await page.addInitScript(`Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError') } })`)
  await open(page, '/add/TH-55')
  await fill(page)
  await save(page).click()
  await expect(page.getByRole('alert')).toHaveText('บันทึกไม่ได้ เปิดที่เก็บข้อมูลในเครื่องนี้ไม่ได้')
})

test('a trip added in another tab meanwhile is kept and shown', async ({ page, context }) => {
  await openWith(page, [trip(1)], '/add/TH-55')
  await fill(page)
  const other = await context.newPage()
  await open(other, '/add/TH-50')
  await fill(other, 'จากอีกแท็บ')
  await save(other).click()
  await expect(heading(other)).toHaveText('Trip Tracker')
  await save(page).click()
  await expect(page.getByText('2 จาก 77 จังหวัด')).toBeVisible()
  expect((await stored(page)).map(t => t.title)).toEqual(['ทริปที่ 1', 'จากอีกแท็บ', 'ปัวหน้าหนาว'])
})

test('two quick taps on save add one trip and stay on the map', async ({ page, hasTouch }) => {
  await open(page)
  await page.getByRole('button', { name: 'เพิ่มทริปแรก' }).click()
  await choose(page, 'น่าน')
  await fill(page)
  await tapTwice(page, save(page), 0.5, hasTouch, 0)
  await expect(heading(page)).toHaveText('Trip Tracker')
  await page.waitForTimeout(400)
  await expect(heading(page)).toHaveText('Trip Tracker')
  expect(await stored(page)).toHaveLength(1)
})

/** Two taps on one spot, at a share of the width of what is there. */
async function tapTwice(page: Page, target: Locator, share: number, touch: boolean | undefined, gap = 150) {
  const box = (await target.boundingBox())!, x = box.x + share * box.width, y = box.y + box.height / 2
  for (const clickCount of [1, 2]) {
    if (touch) await page.touchscreen.tap(x, y)
    else { // as a mouse reports a double click
      await page.mouse.move(x, y)
      await page.mouse.down({ clickCount })
      await page.mouse.up({ clickCount })
    }
    if (clickCount === 1) await page.waitForTimeout(gap)
  }
  await page.waitForTimeout(300) // whatever the second one does
}

for (const share of [0.25, 0.75]) {
  test(`the second of two taps at ${share * 100}% of a button does not reach the screen that the first one opened`, async ({ page, hasTouch }) => {
    await openWith(page, [trip(1), trip(2)], '/add')
    await search(page).fill('น่าน')
    await page.keyboard.press('Enter')
    await tapTwice(page, button(page, 'ใช้จังหวัดนี้'), share, hasTouch) // the form is empty
    await expect(page).toHaveURL('/add/TH-55')
    await expect(page.locator('.error')).toHaveCount(0)

    await fill(page)
    await page.goBack()
    await tapTwice(page, button(page, 'ใช้จังหวัดนี้'), share, hasTouch) // the form is ready to be saved
    await expect(page).toHaveURL('/add/TH-55')
    expect(await stored(page)).toHaveLength(2)

    await pause(page)
    await tapTwice(page, save(page), share, hasTouch)
    await expect(page).toHaveURL('/')
    await expect(heading(page)).toHaveText('Trip Tracker')
    expect(await stored(page)).toHaveLength(3)

    await tapTile(page, 'TH-55', hasTouch)
    await tapTwice(page, page.getByRole('button', { name: 'เพิ่มทริปที่น่าน' }), share, hasTouch)
    await expect(page).toHaveURL('/add/TH-55')
    await expect(page.locator('.error')).toHaveCount(0)
  })
}

test('a second tap is lost only then: a slow one, a key and other places work', async ({ page, hasTouch }) => {
  await open(page, '/add/TH-55')
  await tapTwice(page, page.getByText('ครอบครัว', { exact: true }), 0.5, hasTouch)
  await expect(page.getByRole('radio', { name: 'ครอบครัว' })).toBeChecked()
  await page.goto('/add')
  await search(page).fill('น่าน')
  await page.keyboard.press('Enter')
  await button(page, 'ใช้จังหวัดนี้').focus()
  await page.keyboard.press('Enter')
  await save(page).focus()
  await page.keyboard.press('Enter') // at once
  await expect(page.locator('.error')).toHaveCount(3)
  if (!hasTouch) return // on a wide screen the two buttons lie apart
  await page.goBack()
  await tapTwice(page, button(page, 'ใช้จังหวัดนี้'), 0.5, hasTouch, 900)
  await expect(page.locator('.error')).toHaveCount(3)
})

test('closing works after more steps than the browser keeps', async ({ page }) => {
  await open(page, '/')
  await page.evaluate(`{
    for (let depth = 1; depth <= 60; depth++) history.pushState({ depth }, '', depth % 2 ? '/add/TH-55' : '/')
    history.go(-3)
  }`)
  await expect(page).toHaveURL('/add/TH-55')
  await fill(page)
  await save(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await expect(page).toHaveURL('/')
  await expectShown(page, 'TH-55', 1)
})

test('years typed as Buddhist ones are understood, also when only the start is corrected', async ({ page }) => {
  await open(page, '/add/TH-55')
  await page.getByLabel('ชื่อทริป').fill('ปัว')
  const start = page.getByLabel('วันไป'), end = page.getByLabel('วันกลับ')
  const type = async (field: Locator, digits: string) => {
    await field.focus()
    await page.keyboard.type(digits)
  }
  await type(start, '01012568') // reads the same whether the browser puts the day or the month first
  await expect(start).toHaveValue('2568-01-01')
  await end.focus()
  await expect(start).toHaveValue('2025-01-01')
  await expect(end).toHaveValue('2025-01-01')
  await type(end, '02022568')
  await expect(page.getByText('1 ม.ค. - 2 ก.พ. 2568')).toBeVisible()
  await start.fill('2025-01-03')
  await expect(end).toHaveValue('2025-02-02')
  await save(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  expect((await stored(page))[0]).toMatchObject({ start: '2025-01-03', end: '2025-02-02' })
})

test('back goes one step back and keeps the draft; after saving it does not lead into the form', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2)])
  await tapTile(page, 'TH-55', hasTouch)
  await page.getByRole('button', { name: 'เพิ่มทริปที่น่าน' }).click()
  await expect(page).toHaveURL('/add/TH-55') // straight to step 2
  await page.goBack()
  await expect(page).toHaveURL('/p/TH-55')
  await page.goBack()
  await pause(page)
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await choose(page, 'เลย')
  await fill(page)
  await page.getByLabel('พิมพ์ชื่อคนที่ไปด้วย').fill('มิน')
  await page.goBack()
  await expect(page).toHaveURL('/add')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('เลย')
  await expect(button(page, 'ใช้จังหวัดนี้')).toBeFocused()
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('ปัวหน้าหนาว')
  await expect(page.getByLabel('วันกลับ')).toHaveValue('2025-01-25')
  await expect(page.getByLabel('พิมพ์ชื่อคนที่ไปด้วย')).toHaveValue('มิน')

  await tapTile(page, 'TH-54', hasTouch) // another province: to be confirmed, not taken over
  await expect(page).toHaveURL('/add')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('แพร่')
  await button(page, 'ใช้จังหวัดนี้').click()
  await expect(page.getByLabel('ชื่อทริป')).toHaveValue('ปัวหน้าหนาว')
  await pause(page)
  await save(page).click()
  await expect(page).toHaveURL('/')
  expect((await stored(page)).at(-1)).toMatchObject({ tileId: 'TH-54', people: ['มิน'] })

  await tapTile(page, 'TH-54', hasTouch)
  await expect(heading(page)).toHaveText('ปัวหน้าหนาว')
  await page.goBack()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await page.goBack() // out of the app
  expect(page.url()).not.toContain('/add')
  await page.goForward()
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await expect(page.getByText('ยังไม่ได้เลือกจังหวัด')).toBeVisible() // nothing left of the saved one
})

test('the demo keeps an added trip in memory only', async ({ page }) => {
  await open(page, '/add/TH-55?demo')
  await expect(page.getByRole('radio', { name: 'ส่วนตัว' })).toBeChecked() // the group used last
  await page.getByRole('checkbox', { name: 'แพรว' }).check() // a name used before
  await fill(page)
  await save(page).click()
  await expect(page).toHaveURL('/?demo')
  await expect(page.getByRole('checkbox', { name: 'ส่วนตัว' }).locator('..')).toContainText('5')
  expect(await page.evaluate('localStorage.length')).toBe(0)
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'ส่วนตัว' }).locator('..')).toContainText('4')
})

test('a trip for a hidden group switches that group on', async ({ page }) => {
  await openWith(page, [trip(1), trip(2, { group: 'family' })])
  await page.getByRole('checkbox', { name: 'ครอบครัว' }).uncheck()
  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await choose(page, 'เลย')
  await fill(page)
  await expect(page.getByRole('radio', { name: 'ครอบครัว' })).toBeChecked()
  await save(page).click()
  await expect(page.getByRole('checkbox', { name: 'ครอบครัว' })).toBeChecked()
  await expect(page.getByText('2 จาก 77 จังหวัด')).toBeVisible()
  await expectShown(page, 'TH-42', 1)
})

// ---------- animations
/** Adds a trip to Nan and returns while it is still on its way down. */
async function addToNan(page: Page) {
  await fill(page)
  await save(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
}
const drawing = async (page: Page) => {
  const before = await frames(page)
  await twoFrames(page)
  return await frames(page) !== before
}

test('while a trip lands, a tap opens another province at once', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1, { tileId: 'TH-54' })], '/add/TH-55')
  await fill(page)
  await holdClock(page)
  await save(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  await page.clock.runFor(500) // the camera is there, the piece is falling
  const drawn = await frames(page)
  await page.clock.runFor(50)
  expect(await frames(page)).toBeGreaterThan(drawn)
  const c = JSON.parse(await attribute(page, 'data-camera')), { width, height } = page.viewportSize()!
  const r = c.r * c.zoom, x = width / 2 + 7.5 * r - c.x * c.zoom, y = height / 2 + 5.612 * r - c.y * c.zoom - 0.64 * r // the face of Phrae
  if (hasTouch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-54')
  await expect(heading(page)).toHaveText('ทริปที่ 1')
  await page.clock.resume()
  await expectInFreeArea(page, 'TH-54', riseOf(1))
})

test('while a trip lands, a drag moves the map and another trip can be added', async ({ page }) => {
  await open(page, '/add/TH-55')
  await addToNan(page)
  const free = await freeArea(page), x = free.x + free.width / 2, y = free.y + 40
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 30, { steps: 4 })
  await page.waitForTimeout(100)
  const held = await attribute(page, 'data-camera')
  await page.waitForTimeout(500) // longer than the camera would take
  expect(await attribute(page, 'data-camera')).toBe(held)
  await page.mouse.up()

  await page.getByRole('button', { name: 'เพิ่มทริป' }).click()
  await choose(page, 'สงขลา')
  await addToNan(page)
  const add = page.getByRole('button', { name: 'เพิ่มทริป' }), { width } = (await add.boundingBox())!
  await add.click({ timeout: 700, position: { x: width - 12, y: 24 } }) // away from the last click: no double one
  await expect(heading(page)).toHaveText('ไปจังหวัดไหนมา')
  await page.goBack()
  expect(await stored(page)).toHaveLength(2)
})

test('turning the phone while a trip lands keeps it in the middle', async ({ page }) => {
  /** Turns the phone with the clock held, and lets it run once the map has the new size. */
  async function turn(width: number, height: number) {
    await page.setViewportSize({ width, height })
    await expect(map(page)).toHaveJSProperty('width', width * await page.evaluate<number>('Math.min(devicePixelRatio, 2)'))
    await page.clock.resume()
  }
  async function addAndWait(ms: number) {
    await fill(page)
    await holdClock(page)
    await save(page).click()
    await expect(heading(page)).toHaveText('Trip Tracker')
    await page.clock.runFor(ms)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/add/TH-55')
  await addAndWait(100) // the camera is on its way
  await turn(844, 390)
  await expectShown(page, 'TH-55', 1)

  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, '/add/TH-42')
  await addAndWait(600) // the camera is there, the piece still falls
  await turn(430, 932)
  const p = await tilePoint(page, 'TH-42'), free = await freeArea(page)
  expect(Math.abs(p.x - free.x - free.width / 2)).toBeLessThan(2)
  expect(p.y).toBeGreaterThan(free.y)
  expect(p.y).toBeLessThan(free.y + free.height)
})

test('every movement ends: drop, filter and opening a province leave the map idle', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2), trip(3, { tileId: 'TH-50', group: 'family' })], '/add/TH-55')
  await addToNan(page)
  await camera(page) // waits until nothing is drawn any more
  const toggle = page.getByRole('checkbox', { name: 'ครอบครัว' }), count = () => frames(page)
  const before = await count()
  await toggle.uncheck()
  await camera(page)
  expect(await count() - before).toBeGreaterThan(5) // it did sink, not jump
  await toggle.check()
  await tapTile(page, 'TH-55', hasTouch)
  await expect(heading(page)).toHaveText('น่าน')
  await camera(page)
  await page.waitForTimeout(500)
  expect(await drawing(page)).toBe(false)
  expect(await page.evaluate('document.getAnimations().filter(a => a.playState === "running").length')).toBe(0)
})

test('the layers of a province start on their stack and end where the list has them', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2), trip(3)])
  const stack = page.locator('.province li .stack').first(), flying = page.locator('.sky .stack').last() // the newest, on top
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await tapTile(page, 'TH-55', hasTouch)
  const end = (await stack.boundingBox())! // reduced motion: there at once
  expect(await page.evaluate('document.getAnimations().length')).toBe(0)
  await page.goBack()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const tile = await tilePoint(page, 'TH-55'), c = await camera(page), r = c.r * c.zoom
  await page.evaluate(`{ // holds every animation at its first frame
    const real = Element.prototype.animate
    Element.prototype.animate = function (...args) { const a = real.apply(this, args); a.pause(); return a }
  }`)
  await tapTile(page, 'TH-55', hasTouch)
  const start = (await flying.boundingBox())!
  expect(start.x + start.width / 2).toBeCloseTo(tile.x, 0)
  expect(start.width).toBeCloseTo(2 * r, -1)
  await page.getByRole('link', { name: 'ทริปที่ 2' }).click() // the cards work from the start
  await expect(heading(page)).toHaveText('ทริปที่ 2')
  await page.goBack()
  await page.evaluate('document.getAnimations().forEach(a => a.finish())')
  await expect(page.locator('.sky .stack')).toHaveCount(0)
  expect(await stack.boundingBox()).toEqual(end)
})

test('reduced motion shows the added trip at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/landmarks/*', route => route.abort())
  await open(page, '/add/TH-55')
  await page.evaluate(`{
    window.seen = []
    const canvas = document.querySelector('canvas')
    let n = canvas.frames
    Object.defineProperty(canvas, 'frames', { get: () => n, set(value) {
      n = value
      queueMicrotask(() => window.seen.push(canvas.dataset.camera)) // after the whole frame
    } })
  }`)
  await addToNan(page)
  await expectShown(page, 'TH-55', 1)
  const seen = await page.evaluate<string[]>('seen')
  expect(seen.at(-1)).toBe(await attribute(page, 'data-camera'))
  expect(new Set(seen).size).toBeLessThanOrEqual(3) // no way in between
})

// ---------- on a phone
/** What iOS and Android report for an on-screen keyboard: the page keeps its size, only the part in view shrinks. */
const keyboard = (page: Page, height: number, top = 0) => page.evaluate(`{
  Object.defineProperty(visualViewport, 'height', { get: () => ${height}, configurable: true })
  Object.defineProperty(visualViewport, 'offsetTop', { get: () => ${top}, configurable: true })
  visualViewport.dispatchEvent(new Event('resize'))
}`)
const noKeyboard = (page: Page) => page.evaluate(`{ delete visualViewport.height; delete visualViewport.offsetTop; visualViewport.dispatchEvent(new Event('resize')) }`)

for (const [width, height, left] of [[740, 360, 160], [844, 390, 180], [375, 553, 293], [320, 568, 308], [390, 844, 500]]) {
  test(`with the keyboard up on ${width} x ${height}, two search results and the form can be used`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page, '/add')
    await camera(page)
    const resting = await attribute(page, 'data-camera')
    await search(page).focus()
    await keyboard(page, left)
    const whole = async (target: Locator) => {
      const box = (await target.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(left)
      const hit = await target.evaluate((e, [x, y]) => e.contains(e.ownerDocument.elementFromPoint(x, y)), [box.x + box.width / 2, box.y + box.height - 4])
      expect(hit).toBe(true) // neither cut off nor covered
    }
    await search(page).fill('นคร')
    await whole(search(page))
    await whole(page.locator('.found li').nth(0))
    await whole(page.locator('.found li').nth(1))
    await search(page).fill('ปารีส')
    await whole(page.getByText('ไม่พบจังหวัดที่ชื่อ “ปารีส”'))
    expect(await attribute(page, 'data-camera')).toBe(resting) // the map stays put
    await search(page).fill('นคร')
    await page.locator('.found li').nth(1).getByRole('button').click()
    await noKeyboard(page)
    await expect(heading(page)).toBeVisible()

    await button(page, 'ใช้จังหวัดนี้').click()
    await page.getByLabel('ชื่อทริป').focus()
    await keyboard(page, left)
    await whole(page.getByLabel('ชื่อทริป'))
    await whole(save(page))
  })
}

for (const share of [0.25, 0.5, 0.75]) {
  test(`a double tap on save above the keyboard, at ${share * 100}%, does not reach the map; a later one does`, async ({ page, hasTouch }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/add/TH-39') // land all around
    await fill(page)
    await page.getByLabel('ชื่อทริป').focus()
    await keyboard(page, 500)
    const box = (await save(page).boundingBox())!, x = box.x + share * box.width, y = box.y + box.height / 2
    const tap = () => (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    await page.clock.install() // the test turns the clock: the map is as far as it says, however busy the machine is
    await page.clock.pauseAt(Date.now() + 1000)
    await tap()
    await expect(heading(page)).toHaveText('Trip Tracker')
    await page.clock.runFor(150)
    await tap()
    expect(await map(page).getAttribute('data-tapped')).toMatch(/TH/) // there was a tile
    await expect(page).toHaveURL('/')

    await page.clock.runFor(600)
    const drawn = await frames(page)
    await page.clock.runFor(50)
    expect(await frames(page)).not.toBe(drawn) // still landing
    await tap()
    await expect(page).toHaveURL(/\/[pt]\//)
  })
}

test('the on-screen keyboard hides neither the field nor the save button', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '/add/TH-55')
  await camera(page)
  const resting = await attribute(page, 'data-camera')
  await page.getByLabel('บันทึก').focus()
  await keyboard(page, 440, 60)
  for (const target of [page.getByLabel('บันทึก'), save(page)]) {
    const box = (await target.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(60)
    expect(box.y + box.height).toBeLessThanOrEqual(500)
  }
  expect(await attribute(page, 'data-camera')).toBe(resting) // the map stays put behind it
  await noKeyboard(page)
  await expect(page.locator('.typing')).toHaveCount(0)
})

for (const [width, height] of [[360, 740], [320, 568], [740, 360], [1280, 800], [900, 700]]) {
  test(`both steps fit ${width} x ${height}, whatever is typed`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const long = 'ก'.repeat(80), people = [long.slice(40), 'มิน', 'ต้น', 'แพรว', 'โอ๊ต']
    await openWith(page, [trip(1, { people })], '/add')
    const faults = () => page.evaluate(`(() => {
      const box = e => e.getBoundingClientRect(), name = e => e.tagName + '.' + (e.className.baseVal ?? e.className)
      const all = [...document.querySelectorAll('.add, .add *')].filter(e => e.checkVisibility({ visibilityProperty: true }) && box(e).width > 1 && !e.closest('svg'))
      return [
        ...all.filter(e => box(e).right > innerWidth + 0.5 || box(e).left < -0.5).map(e => 'outside ' + name(e)),
        ...all.filter(e => e.matches('button, label:has(input), input:not([type=radio], [type=checkbox]), textarea') && Math.min(box(e).width, box(e).height) < 44).map(e => 'small target ' + name(e)),
        ...all.filter(e => e.innerText?.trim() && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => 'small text ' + name(e)),
      ]
    })()`)
    await search(page).fill('นคร')
    expect(await faults()).toEqual([])
    await page.keyboard.press('Enter')
    expect(await faults()).toEqual([])
    await button(page, 'ใช้จังหวัดนี้').click()
    await save(page).press('Enter') // with all errors. A second click on the same spot would not count
    await page.getByLabel('พิมพ์ชื่อที่เที่ยวหรือร้าน').fill(long.slice(20))
    await page.keyboard.press('Enter')
    expect(await faults()).toEqual([])
    await page.getByLabel('บันทึก').scrollIntoViewIfNeeded()
    await expect(page.getByLabel('บันทึก')).toBeInViewport()
    await expect(save(page)).toBeInViewport({ ratio: 1 })
  })
}
