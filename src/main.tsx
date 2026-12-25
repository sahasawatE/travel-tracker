import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import type { Group } from './data/groups.ts'
import { ErrorScreen } from './screens/ErrorScreen.tsx'
import './index.css'

const root = document.getElementById('root')!
if (new URLSearchParams(location.search).has('perf')) {
  void import('./map/perf.ts').then(({ runPerf }) => runPerf(root))
} else {
  // only in the build that playwright.config.ts makes for groups.spec.ts
  const testGroups = import.meta.env.MODE === 'e2e' ? (window as { testGroups?: Group[] }).testGroups : undefined
  createRoot(root).render(
    <StrictMode>
      <ErrorScreen>
        <App groups={testGroups} />
      </ErrorScreen>
    </StrictMode>,
  )
}
