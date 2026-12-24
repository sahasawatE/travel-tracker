import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { ErrorScreen } from './screens/ErrorScreen.tsx'
import './index.css'

const root = document.getElementById('root')!
if (new URLSearchParams(location.search).has('perf')) {
  void import('./map/perf.ts').then(({ runPerf }) => runPerf(root))
} else {
  createRoot(root).render(
    <StrictMode>
      <ErrorScreen>
        <App />
      </ErrorScreen>
    </StrictMode>,
  )
}
