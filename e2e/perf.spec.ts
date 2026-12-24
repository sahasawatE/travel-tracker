import { expect, type Page, test } from '@playwright/test'

type Result = { name: string; frames: number; draw95: number; slow: number }

test('a slow phone keeps up while the map is panned and pinched, groups are switched and trips land', async ({ page }, { project }) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto('/?perf')
  const status = page.getByRole('status')
  await expect(status).toHaveAttribute('data-results', /./, { timeout: 40_000 })
  await expect(status.getByRole('heading')).toHaveText(/^(ผ่าน: ลื่นพอ|ไม่ผ่าน: ยังกระตุก)$/)
  await expect(status.getByRole('row')).toHaveCount(8)
  await expect(status.getByRole('columnheader', { name: 'วาด p95' })).toBeVisible()
  const results: Result[] = JSON.parse((await status.getAttribute('data-results'))!)
  console.table(results)
  const table = results.map(r => JSON.stringify(r)).join('\n') // in every message: the one row that failed says little
  expect(results).toHaveLength(7)
  for (const { name, frames, draw95, slow } of results) {
    expect(frames, `${name}\n${table}`).toBeGreaterThan(20) // enough of them for a p95
    expect(draw95, `${name}\n${table}`).toBeLessThanOrEqual(10)
    // Without a GPU even the empty sea takes longer than a frame here, so whole frames count only where there is one.
    if (project.name === 'perf-gpu') expect(slow, `${name}\n${table}`).toBeLessThanOrEqual(0.05)
  }
})

/** The page asks for another try instead of judging, and the button starts one. */
async function expectRetry(page: Page, heading: string) {
  const status = page.getByRole('status')
  await expect(status.getByRole('heading')).toHaveText(heading)
  await expect(status).not.toHaveAttribute('data-results')
  const again = status.getByRole('button', { name: 'วัดใหม่' }), box = (await again.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
  await again.click()
  await expect(again).toBeHidden()
  await expect(status).toContainText('กำลัง')
}

test('switching apps while it measures gives no verdict', async ({ page }) => {
  await page.goto('/?perf')
  await expect(page.getByRole('status')).toContainText('กำลังวัด 1 จาก 7')
  await page.evaluate(`{
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  }`)
  await expectRetry(page, 'วัดไม่ครบ ต้องวัดใหม่')
})

test('a phone that limits its frame rate gets no verdict', async ({ page }) => {
  await page.addInitScript(`{
    const real = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = draw => real(() => real(draw)) // every second frame, as battery saver does
  }`)
  await page.goto('/?perf')
  await expectRetry(page, 'ยังวัดไม่ได้: เครื่องจำกัดเฟรมอยู่')
  await expect(page.getByRole('status')).toContainText('โหมดประหยัดแบตเตอรี่')
})
