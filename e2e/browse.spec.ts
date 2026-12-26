import { expect, type Page, test } from '@playwright/test'
import { type Camera, worldOrigin } from '../src/map/camera.ts'
import { attribute, camera, expectInFreeArea, freeArea, frames, map, riseOf, tapTile, tilePoint } from './helpers.ts'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const group = (page: Page, name: string) => page.getByRole('checkbox', { name })
const row = (page: Page, title: string) => page.getByRole('link', { name: title })
const back = (page: Page) => page.getByRole('button', { name: /ย้อนกลับ|ปิด/ })
const openList = (page: Page) => page.getByRole('button', { name: 'ดูเป็นรายการ' })

const trip = (n: number, over: object = {}) => ({ // as stored under 'trips'
  id: `t${n}`, title: `ทริปที่ ${n}`, tileId: 'TH-50', group: 'friends', start: `2025-0${n}-01`, end: `2025-0${n}-02`,
  people: [], stops: [], note: '', ...over,
})
async function openWith(page: Page, trips: unknown, path = '/') {
  await page.addInitScript(`localStorage.setItem('trips', ${JSON.stringify(JSON.stringify(trips))})`)
  await open(page, path)
}
async function open(page: Page, path = '/?demo') {
  await page.goto(path)
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
}

test('home counts provinces, and the groups filter the map', async ({ page }) => {
  await open(page)
  await expect(page.getByText('14 จาก 77 จังหวัด')).toBeVisible()
  await group(page, 'แก๊งเพื่อน').uncheck()
  await group(page, 'ส่วนตัว').uncheck()
  await expect(page.getByText('ครอบครัว 6 ทริป')).toBeVisible()
  await expect(page.getByText('ซ่อนอีก 2 กลุ่มไว้อยู่')).toBeVisible()
  await expect(page.getByText('5 จาก 77 จังหวัด')).toBeVisible()

  await group(page, 'ครอบครัว').uncheck()
  await expect(page.getByText('ยังไม่ได้เลือกกลุ่ม')).toBeVisible()
  await expect(page.getByText('0 จาก 77 จังหวัด')).toBeVisible()

  await page.getByRole('button', { name: 'แสดงทุกกลุ่ม' }).click()
  for (const name of ['แก๊งเพื่อน', 'ครอบครัว', 'ส่วนตัว']) await expect(group(page, name)).toBeChecked()
  await expect(page.getByText('14 จาก 77 จังหวัด')).toBeVisible()
  await expect(heading(page)).toBeFocused() // the button that had the focus is gone
})

test('no title loses the tone mark above a vowel', async ({ page }) => {
  await openWith(page, [trip(1, { title: 'น้ำ ปิ่น ปี๊' }), trip(2, { title: 'ปี๊ น้ำ ปิ่น' })])
  for (const path of ['/', '/p/TH-50', '/#list']) {
    if (path === '/#list') {
      await open(page, '/')
      await openList(page).click()
    } else await open(page, path)
    const titles = page.locator('.screen:not([inert]) strong:visible', { hasText: 'น้ำ' })
    expect(await titles.count(), path).toBeGreaterThan(0)
    await page.waitForTimeout(1500) // the layers have landed
    await page.evaluate(`document.fonts.ready.then(() => document.querySelectorAll('.stack').forEach(e => { e.style.visibility = 'hidden' }))`) // its edges are not always drawn the same
    for (const title of await titles.all()) {
      const { x, y, width, height } = (await title.boundingBox())!, clip = { x: x - 6, y: y - 12, width: width + 12, height: height + 12 }
      const cut = await page.screenshot({ clip })
      await title.evaluate(e => (e as unknown as { style: { overflow: string } }).style.overflow = 'visible')
      const whole = await page.screenshot({ clip })
      expect(cut.equals(whole), path).toBe(true)
    }
  }
})

test('the newest trip that is shown opens from home', async ({ page }) => {
  await open(page)
  await row(page, 'หนาวแรกบนดอย').first().click()
  await expect(heading(page)).toHaveText('หนาวแรกบนดอย')
  await expect(page).toHaveURL('/t/sample-1?demo')
})

test('Chiang Mai lists its three trips, newest first, and each opens', async ({ page, hasTouch }) => {
  await open(page)
  await tapTile(page, 'TH-50', hasTouch)
  await expect(heading(page)).toHaveText('เชียงใหม่')
  await expect(page.getByText('3 ทริป', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem')).toContainText(['หนาวแรกบนดอย', 'กินรอบนิมมาน', 'ไปหาช้างแม่แตง'])
  await row(page, 'กินรอบนิมมาน').click()
  await expect(heading(page)).toHaveText('กินรอบนิมมาน')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByText('8-10 ก.พ. 2567')).toBeVisible()
  await expect(page.getByText('ตั้งใจไปสามร้าน สุดท้ายจบที่เก้าร้าน')).toBeVisible()
  await expect(page.getByText('วันนิมมาน')).toBeVisible()
  await expect(page.getByText('โอ๊ต')).toBeVisible()
  await expectInFreeArea(page, 'TH-50', riseOf(3))
})

test('a province with one trip opens that trip, without the sections it has no data for', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1, { title: 'เดินช้าๆ', tileId: 'TH-55' })])
  await tapTile(page, 'TH-55', hasTouch)
  await expect(page).toHaveURL('/t/t1')
  await expect(heading(page)).toHaveText('เดินช้าๆ')
  await expect(page.getByText('จุดที่แวะ')).toHaveCount(0)
  await expect(page.getByText('ไปด้วยกัน')).toHaveCount(0)
})

test('all seven trips of one province are listed and can be scrolled to', async ({ page, hasTouch }) => {
  await openWith(page, [1, 2, 3, 4, 5, 6, 7].map(n => trip(n)))
  await tapTile(page, 'TH-50', hasTouch)
  await expect(page.getByRole('listitem')).toContainText([7, 6, 5, 4, 3, 2, 1].map(n => `ทริปที่ ${n}`))
  const oldest = row(page, 'ทริปที่ 1')
  await expect(oldest).not.toBeInViewport({ ratio: 1 })
  await page.getByRole('list').hover()
  await page.mouse.wheel(0, 3000)
  await expect(oldest).toBeInViewport({ ratio: 1 })
  await oldest.click() // nothing lies over it
  await expect(heading(page)).toHaveText('ทริปที่ 1')
})

test('going back puts the camera exactly where it was', async ({ page, hasTouch }) => {
  await open(page)
  const close = (a: Camera, b: Camera) => (['x', 'y', 'zoom'] as const).forEach(k => expect(a[k], k).toBeCloseTo(b[k], 6))
  const opening = await camera(page)
  await tapTile(page, 'TH-50', hasTouch)
  await row(page, 'กินรอบนิมมาน').click()
  await expect(heading(page)).toHaveText('กินรอบนิมมาน')
  await page.goBack()
  await expect(heading(page)).toHaveText('เชียงใหม่')
  await expectInFreeArea(page, 'TH-50', (Math.sqrt(3) / 2) * 0.72)
  await back(page).click()
  await expect(heading(page)).toHaveText('Trip Tracker')
  close(await camera(page), opening)

  await page.getByRole('button', { name: 'ซูมเข้า' }).click()
  const closer = await camera(page)
  expect(closer.zoom).toBeGreaterThan(opening.zoom * 1.2)
  await tapTile(page, 'TH-10', hasTouch)
  await expect(heading(page)).toHaveText('กรุงเทพฯ')
  await camera(page)
  await page.goBack()
  await page.goForward() // while the camera is still on its way back
  await expect(heading(page)).toHaveText('กรุงเทพฯ')
  await page.goBack()
  close(await camera(page), closer)
})

test('a page opened directly has a back button that leads to the map', async ({ page }) => {
  await open(page, '/t/sample-11?demo')
  await expect(heading(page)).toHaveText('สงกรานต์ริมทะเล')
  await expectInFreeArea(page, 'TH-81', riseOf(1))
  await back(page).click()
  await expect(page).toHaveURL('/?demo')
  await expect(page.getByText('14 จาก 77 จังหวัด')).toBeVisible()
  const there = await camera(page)
  await open(page)
  expect(await camera(page)).toEqual(there)
})

test('the keyboard alone opens a Chiang Mai trip, and the focus comes back', async ({ page }) => {
  await open(page)
  const tabTo = async (name: string, most: number) => {
    for (let i = 0; i < most; i++) {
      await page.keyboard.press('Tab')
      if (await page.evaluate('document.activeElement.textContent').then(t => String(t).includes(name))) return
    }
    throw new Error(`${name} not reached in ${most} steps`)
  }
  await tabTo('ดูเป็นรายการ', 5)
  await page.keyboard.press('Enter')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByRole('listitem')).toHaveCount(18)
  await tabTo('หนาวแรกบนดอย', 8)
  await page.keyboard.press('Enter')
  await expect(heading(page)).toHaveText('หนาวแรกบนดอย')
  await expect(heading(page)).toBeFocused()
  await page.goBack()
  await expect(row(page, 'หนาวแรกบนดอย')).toBeFocused()
  await page.goBack()
  await expect(openList(page)).toBeFocused()
  await expect(map(page)).toHaveAttribute('aria-hidden', 'true')
})

test('opening the list does not redraw the map', async ({ page }) => {
  await open(page)
  await camera(page)
  const before = await frames(page)
  await openList(page).click()
  await expect(heading(page)).toHaveText('ทริปทั้งหมด')
  await page.waitForTimeout(300)
  expect(await frames(page)).toBe(before)
})

test('the list follows the groups too', async ({ page }) => {
  await open(page)
  await openList(page).click()
  await group(page, 'แก๊งเพื่อน').uncheck()
  await expect(page.getByRole('listitem')).toHaveCount(10)
  await expect(page.locator('.list').getByText('ซ่อนอีก 1 กลุ่มไว้อยู่')).toBeVisible()
})

test('the demo cannot be loaded: the page says so', async ({ page }) => {
  await page.route('**/assets/sample*.js', route => route.abort())
  await page.goto('/?demo')
  await expect(page.getByRole('alert')).toContainText('แสดงหน้านี้ไม่ได้')
})

test('the first open is an empty map that invites, and the demo is never saved', async ({ page, hasTouch }) => {
  await open(page, '/')
  await expect(page.getByText('แผนที่นี้รอสีจากคุณ')).toBeVisible()
  await expect(page.getByText('0 จาก 77 จังหวัด')).toBeVisible()
  await expect(page.getByRole('button', { name: 'เพิ่มทริปแรก' })).toBeEnabled()
  await tapTile(page, 'TH-55', hasTouch)
  await expect(heading(page)).toHaveText('น่าน')
  await expect(page.getByText('ยังไม่เคยไป')).toBeVisible()
  await expect(page.getByRole('button', { name: 'เพิ่มทริปที่น่าน' })).toBeVisible()

  await open(page)
  await row(page, 'หนาวแรกบนดอย').first().click()
  await page.reload()
  await expect(heading(page)).toHaveText('หนาวแรกบนดอย')
  expect(await page.evaluate('localStorage.length')).toBe(0)
})

test('storage that is blocked still opens the app', async ({ page }) => {
  await page.addInitScript(`Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError') } })`)
  await open(page, '/')
  await expect(page.getByText('แผนที่นี้รอสีจากคุณ')).toBeVisible()
})

test('trips that cannot be read are announced, the others are shown', async ({ page }) => {
  await openWith(page, [trip(1), { id: 'broken' }])
  await expect(page.getByText('อ่านทริปบางรายการไม่ได้')).toBeVisible()
  await expect(page.getByText('1 จาก 77 จังหวัด')).toBeVisible()
  await expect(row(page, 'ทริปที่ 1').first()).toBeVisible()
})

test('unknown and hidden places never leave a blank screen', async ({ page, hasTouch }) => {
  for (const [path, text] of [['/t/nothing', 'ไม่พบทริปนี้'], ['/p/TH-99', 'ไม่พบจังหวัดนี้']]) {
    await open(page, `${path}?demo`)
    await expect(heading(page)).toHaveText(text)
    await back(page).click()
    await expect(page.getByText('14 จาก 77 จังหวัด')).toBeVisible()
  }
  await page.evaluate(`history.pushState(null, '', '/t/%E0%A4%A?demo'); dispatchEvent(new PopStateEvent('popstate'))`)
  await expect(heading(page)).toHaveText('ไม่พบทริปนี้')
  await page.waitForTimeout(550) // sooner it would be the second tap of a double one
  await back(page).click()

  await row(page, 'หนาวแรกบนดอย').first().click()
  await page.goBack()
  await group(page, 'แก๊งเพื่อน').uncheck()
  await page.goForward()
  await expect(heading(page)).toHaveText('ทริปนี้ซ่อนอยู่')
  await page.goBack()
  await tapTile(page, 'TH-50', hasTouch)
  await expect(page.getByText('มี 3 ทริปที่ซ่อนอยู่')).toBeVisible()
  await page.getByRole('button', { name: 'แสดงทุกกลุ่ม' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(3)
})

test('covering more of the map at runtime moves what must move, and only that', async ({ page }) => {
  // not a style tag, which the security policy refuses
  const taller = () => page.evaluate(`{
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('.free { margin-bottom: 120px !important }')
    document.adoptedStyleSheets = [sheet]
  }`)
  await open(page)
  const { r } = await camera(page), all = await freeArea(page)
  await taller()
  await expect.poll(async () => (await freeArea(page)).height).toBeLessThan(all.height - 100)
  const refit = await camera(page)
  expect(refit.r * refit.zoom).toBeLessThan(r) // not touched yet: the whole map is fitted again
  await page.evaluate('document.adoptedStyleSheets = []')
  await expect.poll(async () => (await camera(page)).r).toBeCloseTo(r, 6)

  await page.getByRole('button', { name: 'ซูมเข้า' }).click()
  const before = await tilePoint(page, 'TH-30'), size = await camera(page).then(c => c.r * c.zoom)
  await taller()
  await expect.poll(async () => (await camera(page)).r).toBeLessThan(r)
  const after = await tilePoint(page, 'TH-30'), c = await camera(page)
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1) // the user's own view stays
  expect(c.r * c.zoom).toBeCloseTo(size, 3)

  await open(page, '/t/sample-15?demo')
  const free = await freeArea(page)
  await expectInFreeArea(page, 'TH-55', riseOf(1))
  await taller()
  await expect.poll(async () => (await freeArea(page)).height).toBeLessThan(free.height - 100)
  await expectInFreeArea(page, 'TH-55', riseOf(1)) // an open tile moves along
})

/** Zooms and drags: from here on the view is the user's own. */
async function moveMap(page: Page) {
  await page.getByRole('button', { name: 'ซูมเข้า' }).click()
  await camera(page)
  const free = await freeArea(page), x = free.x + free.width / 2, y = free.y + free.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 50, { steps: 5 })
  await page.waitForTimeout(100) // held still: no glide after release
  await page.mouse.up()
  return camera(page)
}
const same = (a: Camera & { r: number }, b: Camera & { r: number }) =>
  (['r', 'zoom', 'x', 'y'] as const).forEach(k => expect(a[k], k).toBeCloseTo(b[k], 6))
/** What the user looks at whatever the size of the screen: the point in the middle of the free area, in tile radii, and the zoom. */
async function look(page: Page) {
  const c = await camera(page), o = worldOrigin(c, page.viewportSize()!), free = await freeArea(page)
  return [(free.x + free.width / 2 - o.x) / c.r / c.zoom, (free.y + free.height / 2 - o.y) / c.r / c.zoom, c.zoom]
}
const expectLook = async (page: Page, before: number[]) => (await look(page)).forEach((v, i) => expect(v).toBeCloseTo(before[i], 2))

for (const [name, [width, height], [width2, height2]] of [
  ['a 360px phone', [360, 740], [740, 360]],
  ['a 390px phone', [390, 844], [844, 390]],
  ['a 430px phone', [430, 932], [932, 430]],
  ['a desktop window', [1280, 800], [500, 800]],
] as const) {
  test.describe(`${name} turned or resized and back`, () => {
    const there = (page: Page) => page.setViewportSize({ width: width2, height: height2 })
    const andBack = (page: Page) => page.setViewportSize({ width, height })
    test.beforeEach(async ({ page }) => {
      await andBack(page)
      await open(page)
    })

    test('keeps the view on home', async ({ page }) => {
      const before = await moveMap(page), seen = await look(page)
      for (let i = 0; i < 2; i++) {
        await there(page)
        await expectLook(page, seen)
        await andBack(page)
        same(await camera(page), before)
      }
    })

    test('keeps the view behind an open trip', async ({ page, hasTouch }) => {
      const before = await moveMap(page), seen = await look(page)
      await tapTile(page, 'TH-55', hasTouch)
      await expect(heading(page)).toHaveText('เดินช้าๆ ที่น่าน')
      await there(page)
      await expectInFreeArea(page, 'TH-55', riseOf(1))
      await andBack(page)
      await expectInFreeArea(page, 'TH-55', riseOf(1))
      await page.goBack()
      same(await camera(page), before)

      await tapTile(page, 'TH-55', hasTouch)
      await expect(heading(page)).toHaveText('เดินช้าๆ ที่น่าน')
      await there(page)
      await page.goBack() // to a home that never had this size
      await expect(heading(page)).toHaveText('Trip Tracker')
      await expectLook(page, seen)
    })

    test('keeps the view behind the list', async ({ page }) => {
      const before = await moveMap(page), seen = await look(page)
      await openList(page).click()
      await there(page)
      await camera(page)
      await andBack(page)
      same(await camera(page), before)
      await there(page)
      await page.goBack()
      await expect(heading(page)).toHaveText('Trip Tracker')
      await expectLook(page, seen)
      await andBack(page)
      same(await camera(page), before)
    })
  })
}

test('the list opened by a reload has the map where home has it', async ({ page }) => {
  await open(page)
  const before = await camera(page)
  await openList(page).click()
  await page.reload()
  await expect(heading(page)).toHaveText('ทริปทั้งหมด')
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
  same(await camera(page), before)
})

test('on the way back a tap on the sea changes nothing, a drag takes over', async ({ page, hasTouch }) => {
  await open(page)
  const before = await moveMap(page)
  const leave = async () => {
    await tapTile(page, 'TH-55', hasTouch)
    await expect(heading(page)).toHaveText('เดินช้าๆ ที่น่าน')
    await camera(page)
    await page.evaluate(`new Promise(gone => {
      addEventListener('popstate', () => requestAnimationFrame(gone), { once: true })
      history.back()
    })`)
  }
  const free = await freeArea(page), x = free.x + free.width - 12, y = free.y + (hasTouch ? 12 : free.height / 2) // sea, all the way
  await leave()
  await page.mouse.click(x, y)
  await expect(heading(page)).toHaveText('Trip Tracker')
  same(await camera(page), before)

  await leave()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 60, y + 60, { steps: 3 })
  await page.waitForTimeout(100)
  const held = await attribute(page, 'data-camera')
  await page.waitForTimeout(500) // longer than the way back takes
  expect(await attribute(page, 'data-camera')).toBe(held)
  await page.mouse.up()
  expect(Math.abs((await camera(page)).x - before.x)).toBeGreaterThan(5)
})

test('trips with a repeated or unusual id are all listed, and each opens', async ({ page }) => {
  const trips = [
    trip(1, { id: 'x', title: 'หนึ่ง' }), trip(2, { id: 'x', title: 'สอง', group: 'family' }), trip(3, { id: 'x', title: 'สาม' }),
    trip(4, { id: '..', title: 'สี่' }), trip(5, { id: '\ud800', title: 'ห้า' }), trip(6, { id: '.', title: 'หก', group: 'family' }),
  ]
  await openWith(page, trips)
  await expect(page.getByText('อ่านทริปบางรายการไม่ได้')).toHaveCount(0)
  await openList(page).click()
  const rows = page.getByRole('listitem')
  await expect(rows).toContainText(['หก', 'ห้า', 'สี่', 'สาม', 'สอง', 'หนึ่ง'])
  await group(page, 'ครอบครัว').uncheck()
  await expect(rows).toContainText(['ห้า', 'สี่', 'สาม', 'หนึ่ง'])
  await expect(rows).toHaveCount(4)
  await group(page, 'ครอบครัว').check()
  await expect(rows).toHaveCount(6)
  for (const { title } of trips) {
    await row(page, title).click()
    await expect(heading(page)).toHaveText(title)
    await page.reload()
    await expect(heading(page)).toHaveText(title)
    await page.goBack()
    await expect(rows).toHaveCount(6)
  }
})

test('a province says how many of its trips the filter hides', async ({ page, hasTouch }) => {
  await openWith(page, [trip(1), trip(2), trip(3, { group: 'family' })])
  await group(page, 'ครอบครัว').uncheck()
  await tapTile(page, 'TH-50', hasTouch)
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByText('ซ่อนอีก 1 ทริป')).toBeVisible()
})

/** What does not fit or is too small on the open screen. */
const faults = (page: Page) => page.evaluate(`(() => {
  const seen = e => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 1
  const all = [...document.querySelectorAll('main *')].filter(seen), box = e => e.getBoundingClientRect()
  const name = e => e.tagName + '.' + (e.className.baseVal ?? e.className)
  const words = all.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()))
  return [
    ...all.filter(e => !e.closest('svg') && (box(e).right > innerWidth + 0.5 || box(e).left < -0.5)).map(e => 'outside ' + name(e)),
    ...all.filter(e => e.matches('.groups, .groups label, .sheet, header') && [...e.children].some(c => seen(c) && getComputedStyle(c).position !== 'absolute' && box(c).right > box(e).right + 0.5)).map(e => 'overflowing ' + name(e)),
    ...words.filter(e => !e.closest('svg') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).overflow !== 'hidden').map(e => 'cut ' + name(e)),
    ...words.filter(e => parseFloat(getComputedStyle(e).fontSize) < 13).map(e => 'small text ' + name(e)),
    ...all.filter(e => e.matches('a, button, label') && Math.min(box(e).width, box(e).height) < 44).map(e => 'small target ' + name(e)),
  ]
})()`)

for (const [width, height, each] of [[1280, 800, 12], [1280, 800, 100], [390, 844, 100], [360, 740, 100], [320, 640, 12]]) {
  test(`the group filter fits ${width}px with ${each} trips in each group`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openWith(page, ['friends', 'family', 'solo'].flatMap(g => Array.from({ length: each }, (_, i) => trip(1, { id: `${g}${i}`, group: g }))))
    expect(await faults(page), 'home').toEqual([])
    await openList(page).click()
    await expect(heading(page)).toHaveText('ทริปทั้งหมด')
    expect(await faults(page), 'list').toEqual([])
  })
}

const LONG = 'ก'.repeat(80)
const SCREENS = ['/', 'list', '/p/TH-50', '/p/TH-55', '/t/t1', '/t/none']

test('a title of 80 letters without a space stays inside a 360px screen, text and targets are large enough', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await openWith(page, [trip(2, { title: LONG, id: 't1', people: [LONG, 'มิน'], stops: [LONG, 'ข'], note: LONG }), trip(1, { title: LONG })])
  for (const screen of SCREENS) {
    if (screen === 'list') await openList(page).click()
    else await open(page, screen)
    await expect(heading(page)).toBeVisible()
    expect(await faults(page), screen).toEqual([])
    expect(await page.evaluate('document.documentElement.scrollWidth'), screen).toBeLessThanOrEqual(360)
  }
})
