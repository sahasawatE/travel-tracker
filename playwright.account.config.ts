import { execFileSync } from 'node:child_process'
import { defineConfig } from '@playwright/test'
import { PHONE } from './playwright.config.ts'

// The tests that need the local Supabase stack. Run by `pnpm e2e:account`, never by `pnpm e2e`.
const PORT = 4175, DIST = 'node_modules/.tmp/account'

// The keys are read from the running stack and never written down here. The workers load this file again and find them.
if (!process.env.LOCAL_SUPABASE) {
  try {
    process.env.LOCAL_SUPABASE = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: '1' } })
  } catch {
    console.error('\nThe account tests need the local Supabase stack. Open Docker, run `pnpm db:start`, then try again.\nEverything else is tested by `pnpm e2e`, which needs neither.\n')
    process.exit(1)
  }
}
const { API_URL, PUBLISHABLE_KEY } = JSON.parse(process.env.LOCAL_SUPABASE) as Record<string, string>
if (new URL(API_URL).hostname !== '127.0.0.1') throw new Error('these tests run on the local stack only')

export default defineConfig({
  testDir: 'e2e/account',
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `vite build --outDir ${DIST} && node e2e/server.ts ${PORT} ${DIST} ${API_URL}`, port: PORT,
    env: { VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY },
  },
  projects: [
    { name: 'account-mobile', use: PHONE },
    { name: 'account-desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
})
