import { expect, test } from '@playwright/test'

type Result = { name: string; frames: number; draw95: number; slow: number }

test('a slow phone keeps up while the map is panned and pinched', async ({ page }, { project }) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto('/?perf')
  const status = page.getByRole('status')
  await expect(status).toHaveAttribute('data-results', /./, { timeout: 40_000 })
  await expect(status).toContainText(/ผ่าน/)
  const results: Result[] = JSON.parse((await status.getAttribute('data-results'))!)
  console.table(results)
  expect(results).toHaveLength(4)
  for (const { name, frames, draw95, slow } of results) {
    expect(frames, name).toBeGreaterThan(20) // enough of them for a p95
    expect(draw95, name).toBeLessThanOrEqual(10)
    // Without a GPU even the empty sea takes longer than a frame here, so whole frames count only where there is one.
    if (project.name === 'perf-gpu') expect(slow, name).toBeLessThanOrEqual(0.05)
  }
})
