import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { StartupBoundary } from './components/StartupStatus'
import { StartupApp } from './StartupApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartupBoundary>
      <StartupApp />
    </StartupBoundary>
  </StrictMode>,
)
