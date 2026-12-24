import { expect, type Page, test } from '@playwright/test'
import { type Camera, worldOrigin } from '../src/map/camera.ts'
import { TILES } from '../src/data/provinces.ts'
import { attribute, camera, expectInFreeArea, map, riseOf, tapTile, tilePoint } from './helpers.ts'

const HOLE = (Math.sqrt(3) / 2) * 0.72 // a stack taken apart leaves only its hole on the map

test.beforeEach(async ({ page }) => {
  await page.goto('/?demo')
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
})

test('tapping Nan reports TH-55 and brings it to the middle of what the trip leaves free', async ({ page, hasTouch }) => {
  const before = (await camera(page)).zoom
  await tapTile(page, 'TH-55', hasTouch)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-55')
  await expectInFreeArea(page, 'TH-55', riseOf(1))
  expect((await camera(page)).zoom).toBeGreaterThan(3 * before)
})

test('the focus move jumps under prefers-reduced-motion', async ({ page, hasTouch }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await camera(page)
  // Notes the first frame at rest somewhere else. Later frames may follow: they only sharpen the picture.
  await page.evaluate(`{
    const { dataset } = document.querySelector('canvas'), before = dataset.frames, start = JSON.parse(dataset.camera).zoom
    new MutationObserver((_, watch) => {
      const { zoom } = JSON.parse(dataset.camera)
      if (zoom === start) return
      dataset.arrivedAt = zoom
      dataset.arrivedAfter = dataset.frames - before
      watch.disconnect()
    }).observe(document.querySelector('canvas'), { attributeFilter: ['data-camera'] })
  }`)
  await tapTile(page, 'TH-50', hasTouch)
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-50')
  await expectInFreeArea(page, 'TH-50', HOLE)
  expect((await camera(page)).zoom).toBe(Number(await attribute(page, 'data-arrived-at')))
  expect(Number(await attribute(page, 'data-arrived-after'))).toBeLessThanOrEqual(3)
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
  await expectInFreeArea(page, 'TH-55', riseOf(1))
  await page.setViewportSize({ width: 390, height: 844 }) // at rest, no camera move to hide behind
  await expectInFreeArea(page, 'TH-55', riseOf(1))
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goBack()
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

test('a flick glides on, stops dead at the next touch, and that touch is not a tap', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  await page.getByRole('button', { name: 'ซูมเข้า' }).click()
  const cdp = await page.context().newCDPSession(page)
  const y = (await tilePoint(page, 'TH-30')).y // a row of land, so that a wrong tap would hit a tile
  // The test turns the clock of the page, which also stamps the touches: a busy machine changes nothing.
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ id: 1, x, y }] })
  const after = async (ms: number) => {
    await page.clock.runFor(ms)
    return JSON.parse(await attribute(page, 'data-camera')) as Camera
  }
  const held = await camera(page)
  await page.clock.install()
  await page.clock.pauseAt(Date.now() + 1000)

  await touch('touchStart', 300)
  for (let x = 280; x >= 160; x -= 20) {
    await after(30)
    await touch('touchMove', x)
  }
  await touch('touchEnd')
  await after(60)
  await touch('touchStart', 200)
  const stopped = await after(50)
  expect(stopped.x).toBeGreaterThan(held.x + 140 / held.zoom + 5) // further than the finger went
  expect(await after(500)).toEqual(stopped)
  await touch('touchEnd')
  await after(50)
  expect(await attribute(page, 'data-tapped')).toBeNull()
  await page.clock.resume()

  await page.touchscreen.tap(200, y) // the same spot at rest does hit a tile
  await expect(map(page)).toHaveAttribute('data-tapped', /TH/)
})

test('a glide into the map edge ends there, so the next tap counts', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y = 600) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ id: 1, x, y }] })
  const swipe = async (holdMs: number) => {
    await touch('touchStart', 40)
    for (let x = 80; x <= 360; x += 40) await touch('touchMove', x)
    await page.waitForTimeout(holdMs)
    await touch('touchEnd')
  }
  for (let i = 0; i < 2; i++) await swipe(100) // held still: no glide
  const edge = await camera(page)
  const p = await tilePoint(page, 'TH-50')
  p.y -= 0.6 * edge.r * edge.zoom

  await swipe(0) // a flick further into the edge
  await page.waitForTimeout(100)
  expect(JSON.parse(await attribute(page, 'data-camera')).x).toBeCloseTo(edge.x) // it really is at the edge
  await touch('touchStart', p.x, p.y)
  await touch('touchEnd')
  await expect(map(page)).toHaveAttribute('data-tapped', 'TH-50')
})

test('a pinch that starts on a button does not zoom the page', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only')
  const box = (await page.getByRole('button', { name: 'ซูมเข้า' }).boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...ys: number[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ys.map((y, id) => ({ id, x, y })) })
  await touch('touchStart', y, y + 48)
  for (let i = 1; i <= 8; i++) await touch('touchMove', y - 20 * i, y + 48)
  await touch('touchEnd')
  await page.waitForTimeout(200)
  expect(await page.evaluate('visualViewport.scale')).toBe(1)
})

test('moving to a screen with another pixel density redraws at that density', async ({ page }) => {
  // Chromium's emulation changes devicePixelRatio without the change event a real move sends, so the test sends it.
  await page.addInitScript(`{
    const real = window.matchMedia.bind(window)
    window.matchMedia = q => q.includes('resolution') ? (window.density = real(q)) : real(q)
  }`)
  await page.reload()
  await camera(page)
  const { width, height } = page.viewportSize()!
  const cdp = await page.context().newCDPSession(page)
  for (const deviceScaleFactor of [1.5, 1.25]) { // twice: the watch must survive the first change
    await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false })
    await page.evaluate(`density.dispatchEvent(new Event('change'))`)
    await expect.poll(async () => Number(await attribute(page, 'width'))).toBe(Math.round(width * deviceScaleFactor))
  }
})

/** Colour on the canvas, at an offset in tile radii from the ground centre of a tile. */
async function colorAt(page: Page, id: string, dx: number, dy: number) {
  const p = await tilePoint(page, id), c = await camera(page), r = c.r * c.zoom
  return page.evaluate(`(() => {
    const canvas = document.querySelector('canvas'), k = canvas.width / canvas.clientWidth
    const d = canvas.getContext('2d').getImageData(${p.x + dx * r} * k, ${p.y + dy * r} * k, 1, 1).data
    return '#' + [...d].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('')
  })()`)
}

test('the canvas shows the stack, the empty tile and the sea where they belong', async ({ page }) => {
  await page.route('**/landmarks/*', route => route.abort()) // without toys the whole top face can be read
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  const color = (id: string, dx: number, dy: number) => colorAt(page, id, dx, dy)
  const check = async () => {
    expect(await color('TH-50', 0, -1.32)).toBe('#ff5c9a') // three layers: 0.3 + 3 * 0.34 high
    expect(await color('TH-58', 0, -0.3)).toBe('#f3f5ff')
    expect(await color('TH-50', -0.95, -1.5)).toMatch(/^#(2444c4|2a4bcd|3a60e2)$/) // just above the left corner, below the head of the pin
  }
  await check()
  expect(await umbrella(page)).toBe(BARE_BEACH) // so the tests below see a toy there, not the tile
  const c = await camera(page), x = (await tilePoint(page, 'TH-58')).x, y = (await tilePoint(page, 'TH-50')).y - 1.32 * c.r * c.zoom // keeps both on screen
  for (let i = 0; i < 3; i++) await page.evaluate(`document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: ${-Math.log(3) / 3 / 0.002}, clientX: ${x}, clientY: ${y} }))`)
  expect((await camera(page)).zoom).toBeCloseTo(3)
  await check()
  await page.goto('/t/sample-1?demo') // close enough for tiles to be drawn without cached images
  await expectInFreeArea(page, 'TH-50', riseOf(3))
  await check()
  await page.goto('/p/TH-50?demo') // its layers are shown apart, beside the cards
  await expectInFreeArea(page, 'TH-50', HOLE)
  expect(await color('TH-50', 0, 0.05)).toBe('#6d80cf')
  await page.goto('/p/TH-83?demo') // an island's hole is as wide, so that it meets the lines from its layers
  await expectInFreeArea(page, 'TH-83', HOLE)
  expect(await color('TH-83', -0.94, 0)).toBe('#8f9fdc')
})

test('every toy the map asks for is a real file', async ({ page }) => {
  const asked = new Set<string>()
  page.on('response', r => { if (r.url().includes('/landmarks/')) asked.add(r.url()) })
  await page.reload()
  await expect.poll(() => asked.size).toBe(new Set(TILES.map(t => t.landmark)).size + 6) // and the six white ones
  for (const { landmark } of TILES) expect([...asked].some(url => url.endsWith(`/landmarks/${landmark}.svg`)), landmark).toBe(true)
  for (const url of asked) {
    const file = await page.request.get(url)
    expect(file.headers()['content-type'], url).toContain('image/svg+xml') // a missing file is answered with the page itself
    expect(await file.text(), url).toContain('width="64" height="68" viewBox="-32 -48 64 68"') // TOY in render.ts
  }
})

// One layer each, no label nearby. Bare top faces show the plain group colour.
const temple = (page: Page) => colorAt(page, 'TH-34', 0.08, -0.7), BARE_TEMPLE = '#22cf9d'
const umbrella = (page: Page) => colorAt(page, 'TH-77', 0.4, -1.05), BARE_BEACH = '#ff5c9a'

test('one toy that fails to load leaves only its own tile bare', async ({ page }) => {
  await expect.poll(() => temple(page)).not.toBe(BARE_TEMPLE)
  await page.route('**/landmarks/temple.svg', route => route.abort())
  await page.reload()
  await expect.poll(() => umbrella(page)).not.toBe(BARE_BEACH) // the others arrived
  expect(await temple(page)).toBe(BARE_TEMPLE)
})

test('a toy file that never answers does not hold back the others', async ({ page }) => {
  await page.route('**/landmarks/temple.svg', () => {}) // held open
  await page.reload({ waitUntil: 'domcontentloaded' }) // the load event waits for that file
  await expect(map(page)).toHaveAttribute('data-camera', /zoom/)
  await expect.poll(() => umbrella(page)).not.toBe(BARE_BEACH)
  expect(await temple(page)).toBe(BARE_TEMPLE)
})
