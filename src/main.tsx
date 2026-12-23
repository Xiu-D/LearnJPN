import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { unlock } from './lib/audio'
import { App } from './ui/App'
import './styles.css'

// iOS only starts audio inside a tap, and suspends it after calls or a locked screen.
addEventListener('pointerup', unlock, { passive: true })
void navigator.storage?.persist?.()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
