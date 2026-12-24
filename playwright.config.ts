import { defineConfig } from '@playwright/test'

const PORT = 4173

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list', // the default HTML report keeps a server open after a failure
  use: { baseURL: `http://localhost:${PORT}` },
  // not through pnpm: its child outlives Playwright and the run never ends
  webServer: { command: `tsc -b && vite build && vite preview --port ${PORT} --strictPort`, port: PORT },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
})
