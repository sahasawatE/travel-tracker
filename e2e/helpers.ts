import { expect, type Page } from '@playwright/test'
import { type Camera, worldOrigin } from '../src/map/camera.ts'
import { TILES } from '../src/data/provinces.ts'

export const map = (page: Page) => page.locator('canvas')
type Drawn = { frames: number; resting: boolean } // properties of the canvas, see MapView
export const frames = (page: Page) => map(page).evaluate(c => (c as unknown as Drawn).frames)
export const attribute = async (page: Page, name: string) => (await map(page).getAttribute(name))!

/** Waits until the map stops drawing, then reads where it rests. */
export async function camera(page: Page): Promise<Camera & { r: number }> {
  // resting: the map has nothing left to draw. A busy machine may leave long gaps between the frames of a moving one.
  // Unchanged over two looks: what was just done may not have reached the map at the first.
  let last = -1
  await expect.poll(async () => {
    const before = last, now = await map(page).evaluate(c => {
      const { resting, frames } = c as unknown as Drawn
      return resting ? frames : -1
    })
    last = now
    return now >= 0 && now === before
  }, { intervals: [150] }).toBe(true)
  return JSON.parse(await attribute(page, 'data-camera'))
}

export async function tilePoint(page: Page, id: string) {
  const c = await camera(page), o = worldOrigin(c, page.viewportSize()!)
  const { pos } = TILES.find(t => t.id === id)!
  return { x: o.x + pos.x * c.r * c.zoom, y: o.y + pos.y * c.r * c.zoom }
}

export async function tapTile(page: Page, id: string, touch: boolean | undefined) {
  const c = await camera(page), p = await tilePoint(page, id)
  p.y -= 0.6 * c.r * c.zoom // on the raised part: a taller tile in front may hide the ground point
  if (touch) await page.touchscreen.tap(p.x, p.y)
  else await page.mouse.click(p.x, p.y)
}

/** The part of the map that the open screen leaves uncovered. */
export const freeArea = async (page: Page) => (await page.locator('.free').boundingBox())!

/** The tile with its stack (rise: height of everything above its centre, in tile radii) fills the free area and sits in its middle. */
export async function expectInFreeArea(page: Page, id: string, rise: number) {
  const below = (Math.sqrt(3) / 2) * 0.72 // centre to the front edge
  const free = await freeArea(page), p = await tilePoint(page, id), c = await camera(page), r = c.r * c.zoom
  expect(p.x).toBeCloseTo(free.x + free.width / 2, 0)
  expect(p.y + ((below - rise) * r) / 2).toBeCloseTo(free.y + free.height / 2, 0)
  expect(r).toBeCloseTo(Math.min(free.width / 2, free.height / (rise + below), 6 * c.r), 0)
}
export const riseOf = (layers: number) => 0.3 + 0.34 * layers + 1.5 // stack, then the tallest toy
