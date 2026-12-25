import { defineConfig } from '@playwright/test'

const PORT = 4173
export const GROUPS_PORT = 4174, GROUPS_DIST = 'node_modules/.tmp/e2e' // the app with the groups a test gives it, see main.tsx
const PERF = 'perf.spec.ts'
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list', // the default HTML report keeps a server open after a failure
  use: { baseURL: `http://localhost:${PORT}` },
  // not through pnpm: its child outlives Playwright and the run never ends
  webServer: [
    { command: `tsc -b && vite build && node e2e/server.ts ${PORT}`, port: PORT },
    { command: `vite build --mode e2e --outDir ${GROUPS_DIST} && node e2e/server.ts ${GROUPS_PORT} ${GROUPS_DIST}`, port: GROUPS_PORT },
  ],
  projects: [
    { name: 'mobile', testIgnore: PERF, use: PHONE },
    { name: 'desktop', testIgnore: PERF, use: { viewport: { width: 1280, height: 800 } } },
    // last and one by one: tests running beside them would slow the frames they time
    { name: 'perf', testMatch: PERF, use: PHONE, dependencies: ['mobile', 'desktop'] },
    // the full browser draws a canvas on the GPU, as phones do; the default headless one has only the throttled CPU
    { name: 'perf-gpu', testMatch: PERF, use: { ...PHONE, channel: 'chromium' }, dependencies: ['perf'] },
  ],
})
