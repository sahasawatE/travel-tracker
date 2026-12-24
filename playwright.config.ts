import { defineConfig } from '@playwright/test'

const PORT = 4173
const PERF = 'perf.spec.ts'
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list', // the default HTML report keeps a server open after a failure
  use: { baseURL: `http://localhost:${PORT}` },
  // not through pnpm: its child outlives Playwright and the run never ends
  webServer: { command: `tsc -b && vite build && vite preview --port ${PORT} --strictPort`, port: PORT },
  projects: [
    { name: 'mobile', testIgnore: PERF, use: PHONE },
    { name: 'desktop', testIgnore: PERF, use: { viewport: { width: 1280, height: 800 } } },
    // last and one by one: tests running beside them would slow the frames they time
    { name: 'perf', testMatch: PERF, use: PHONE, dependencies: ['mobile', 'desktop'] },
    // the full browser draws a canvas on the GPU, as phones do; the default headless one has only the throttled CPU
    { name: 'perf-gpu', testMatch: PERF, use: { ...PHONE, channel: 'chromium' }, dependencies: ['perf'] },
  ],
})
