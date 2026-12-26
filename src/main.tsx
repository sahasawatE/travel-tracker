import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import type { Group } from './data/groups.ts'
import { ErrorScreen } from './screens/ErrorScreen.tsx'
import './index.css'
import { DEMO, loadSample } from './useTrips.ts'

const root = document.getElementById('root')!
if (new URLSearchParams(location.search).has('perf')) {
  void import('./map/perf.ts').then(({ runPerf }) => runPerf(root))
} else {
  const app = createRoot(root)
  const show = (groups?: Group[]) => app.render(
    <StrictMode>
      <ErrorScreen>
        <App groups={groups} />
      </ErrorScreen>
    </StrictMode>,
  )
  const start = () => {
    if (import.meta.env.MODE === 'e2e') { // only in the build that playwright.config.ts makes for groups.spec.ts
      const test = window as { testGroups?: Group[]; setTestGroups?: typeof show }
      test.setTestGroups = show
      show(test.testGroups)
    } else show()
  }
  if (DEMO) void loadSample().then(start, start) // without the sample trips App fails, and ErrorScreen says so
  else start()
}
