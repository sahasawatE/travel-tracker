import { expect, type Page, test } from '@playwright/test'
import { type Camera, worldOrigin } from '../src/map/camera.ts'
import { TILES } from '../src/data/provinces.ts'

const map = (page: Page) => page.getByRole('img', { name: 'แผนที่ประเทศไทย' })
const attribute = async (page: Page, name: string) => (await map(page).getAttribute(name))!

/** Waits until the map stops drawing, then reads where it rests. */
async function camera(page: Page): Promise<Camera & { r: number }> {
  let last = ''
  await expect.poll(async () => {
    const before = last
    last = await attribute(page, 'data-frames')
    return last === before
  }, { intervals: [150] }).toBe(true)
  return JSON.parse(await attribute(page, 'data-camera'))
}

async function tilePoint(page: Page, id: string) {
  const c = await camera(page), o = worldOrigin(c, page.viewportSize()!)
  const { pos } = TILES.find(t => t.id === id)!
  return { x: o.x + pos.x * c.r * c.zoom, y: o.y + pos.y * c.r * c.zoom }
}

async function tapTile(page: Page, id: string, touch: boolean | undefined) {
  const c = await camera(page), p = await tilePoint(page, id)
  p.y -= 0.6 * c.r * c.zoom // on the raised part: a taller tile in front may hide the ground point
  if (touch) await page.touchscreen.tap(p.x, p.y)
  else await page.mouse.click(p.x, p.y)
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
})

test('tapping Chiang Mai reports TH-50 and brings it to the middle', async ({ page, hasTouch }) => {
  await tapTile(page, 'TH-50', hasTouch)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-50')
  const p = await tilePoint(page, 'TH-50'), { width, height } = page.viewportSize()!
  expect(p.x).toBeCloseTo(width / 2, 0)
  expect(p.y).toBeCloseTo(height / 2, 0)
  expect((await camera(page)).zoom).toBeCloseTo(3)
})

test('the focus move jumps under prefers-reduced-motion', async ({ page, hasTouch }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await camera(page)
  const before = Number(await attribute(page, 'data-frames'))
  await tapTile(page, 'TH-50', hasTouch)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-50')
  expect((await camera(page)).zoom).toBe(3)
  expect(Number(await attribute(page, 'data-frames')) - before).toBeLessThanOrEqual(3)
})

test('the + and - buttons zoom', async ({ page }) => {
  const zoomIn = page.getByRole('button', { name: 'ซูมเข้า' }), zoomOut = page.getByRole('button', { name: 'ซูมออก' })
  for (const b of [zoomIn, zoomOut]) {
    const box = (await b.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  }
  const start = (await camera(page)).zoom
  await zoomIn.click()
  const closer = (await camera(page)).zoom
  expect(closer).toBeGreaterThan(start * 1.2)
  await zoomOut.click()
  expect((await camera(page)).zoom).toBeCloseTo(start)
})

test('rotating during a zoom keeps the place and the taps right', async ({ page, hasTouch }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await tapTile(page, 'TH-55', hasTouch)
  await page.setViewportSize({ width: 844, height: 390 }) // the camera is still moving to Nan
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-55')
  const nan = await tilePoint(page, 'TH-55')
  expect(Math.hypot(nan.x - 422, nan.y - 195)).toBeLessThan(1)
  await page.setViewportSize({ width: 390, height: 844 }) // at rest, no camera move to hide behind
  const back = await tilePoint(page, 'TH-55')
  expect(Math.hypot(back.x - 195, back.y - 422)).toBeLessThan(1)
  await page.setViewportSize({ width: 844, height: 390 })
  await tapTile(page, 'TH-50', hasTouch)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-50')
})

test('draws nothing while idle', async ({ page }) => {
  await camera(page)
  const before = await attribute(page, 'data-frames')
  await page.waitForTimeout(1000)
  expect(await attribute(page, 'data-frames')).toBe(before)
})

test('the wheel zooms the map around the pointer, never the page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no wheel on a phone')
  const before = await tilePoint(page, 'TH-50')
  await page.mouse.move(before.x, before.y)
  await page.mouse.wheel(0, -200)
  const after = await tilePoint(page, 'TH-50')
  expect((await camera(page)).zoom).toBeGreaterThan(1.2)
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1)
  const { zoom } = await camera(page)
  await page.keyboard.down('Control') // how browsers report a trackpad pinch
  await page.mouse.wheel(0, 30)
  await page.keyboard.up('Control')
  expect((await camera(page)).zoom).toBeCloseTo(zoom * Math.exp(-0.3))
  expect(await page.evaluate('visualViewport.scale')).toBe(1)
})

test('a drag moves the map with the pointer and is not a tap', async ({ page, isMobile }) => {
  test.skip(isMobile, 'covered with real touches below')
  const p = await tilePoint(page, 'TH-50')
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x + 9, p.y)
  await page.mouse.move(p.x + 109, p.y + 50, { steps: 5 })
  await page.waitForTimeout(100) // held still: no glide after release
  await page.mouse.up()
  const q = await tilePoint(page, 'TH-50')
  expect(Math.hypot(q.x - p.x - 109, q.y - p.y - 50)).toBeLessThan(10)
  expect(await attribute(page, 'data-tapped')).toBeNull()
})

test('two fingers: pinch holds its points, joining and leaving never jump, cancel ends it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: string, ...points: number[][]) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })
  const at = async (x: number, y: number) => {
    const c = await camera(page), o = worldOrigin(c, page.viewportSize()!)
    return [(x - o.x) / c.zoom, (y - o.y) / c.zoom]
  }
  const near = (a: number[], b: number[]) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1)

  await touch('touchStart', [1, 150, 400])
  await touch('touchMove', [1, 180, 400])
  await touch('touchMove', [1, 200, 420])
  const left = await at(200, 420), before = await camera(page)
  await touch('touchStart', [1, 200, 420], [2, 260, 420])
  expect(await camera(page)).toEqual(before)
  const right = await at(260, 420)
  for (let i = 1; i <= 6; i++) await touch('touchMove', [1, 200 - 10 * i, 420], [2, 260 + 10 * i, 420])
  near(await at(140, 420), left)
  near(await at(320, 420), right)
  const pinched = await camera(page)
  expect(pinched.zoom).toBeCloseTo(3, 1)

  await touch('touchEnd', [1, 140, 420]) // finger 2 stays
  expect(await camera(page)).toEqual(pinched)
  await touch('touchMove', [2, 350, 440])
  near(await at(350, 440), right) // now a one-finger drag, still holding its own point
  const dragged = await camera(page)
  expect(dragged.zoom).toBe(pinched.zoom)
  await touch('touchCancel')
  expect(await camera(page)).toEqual(dragged)
  expect(await attribute(page, 'data-tapped')).toBeNull()

  await tapTile(page, 'TH-10', true)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-10')
})

test('a flick glides on and stops dead at the next touch', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  await page.getByRole('button', { name: 'ซูมเข้า' }).click()
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ id: 1, x, y: 600 }] })
  await camera(page)
  await touch('touchStart', 300)
  for (let x = 280; x >= 160; x -= 20) await touch('touchMove', x)
  const { x: held } = JSON.parse(await attribute(page, 'data-camera'))
  await touch('touchEnd')
  await page.waitForTimeout(60)
  await touch('touchStart', 200)
  const stopped = await camera(page)
  expect(stopped.x).toBeGreaterThan(held + 5)
  await page.waitForTimeout(200)
  expect(await camera(page)).toEqual(stopped)
  await touch('touchEnd')
})
