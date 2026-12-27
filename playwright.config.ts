import { defineConfig } from '@playwright/test'

const PORT = 4173
export const GROUPS_PORT = 4174, GROUPS_DIST = 'node_modules/.tmp/e2e' // the app with the groups a test gives it, see main.tsx
export const SIGN_IN_PORT = 4176, SIGN_IN_DIST = 'node_modules/.tmp/sign-in' // the app with a project, see sign-in.spec.ts
export const PROJECT = 'http://127.0.0.1:54999' // nothing answers there; sign-in.spec.ts stands in for it
const PERF = 'perf.spec.ts', ACCOUNT = 'account/**' // ACCOUNT needs the local Supabase stack: playwright.account.config.ts
export const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list', // the default HTML report keeps a server open after a failure
  use: { baseURL: `http://localhost:${PORT}` },
  // not through pnpm: its child outlives Playwright and the run never ends
  webServer: [
    // without a project, whatever .env.production says: the tests never reach the hosted one
    { command: `tsc -b && vite build && node e2e/server.ts ${PORT}`, port: PORT, env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' } },
    { command: `vite build --mode e2e --outDir ${GROUPS_DIST} && node e2e/server.ts ${GROUPS_PORT} ${GROUPS_DIST}`, port: GROUPS_PORT, env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' } },
    { command: `vite build --outDir ${SIGN_IN_DIST} && node e2e/server.ts ${SIGN_IN_PORT} ${SIGN_IN_DIST} ${PROJECT}`, port: SIGN_IN_PORT, env: { VITE_SUPABASE_URL: PROJECT, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' } },
  ],
  projects: [
    { name: 'mobile', testIgnore: [PERF, ACCOUNT], use: PHONE },
    { name: 'desktop', testIgnore: [PERF, ACCOUNT], use: { viewport: { width: 1280, height: 800 } } },
    // last and one by one: tests running beside them would slow the frames they time
    { name: 'perf', testMatch: PERF, use: PHONE, dependencies: ['mobile', 'desktop'] },
    // the full browser draws a canvas on the GPU, as phones do; the default headless one has only the throttled CPU
    { name: 'perf-gpu', testMatch: PERF, use: { ...PHONE, channel: 'chromium' }, dependencies: ['perf'] },
  ],
})
