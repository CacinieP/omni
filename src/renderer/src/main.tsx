import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { applyThemeClass, readStoredThemeIsDark } from './lib/theme'

// Apply persisted theme synchronously before React mounts so every window
// (including Splash) paints in the right palette without a light-to-dark flash.
applyThemeClass(readStoredThemeIsDark())

// Manual window dragging. -webkit-app-region hit-testing is unreliable in this
// app (composited layers swallow it even on opaque windows), so .drag surfaces
// drive an IPC move loop instead: mousedown on a .drag element (unless inside
// .no-drag) asks the main process to follow the cursor until mouseup.
document.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return
  const target = e.target as HTMLElement | null
  if (!target || !target.closest('.drag') || target.closest('.no-drag')) return
  window.api.windowManualMoveStart()
})
document.addEventListener('mouseup', () => {
  window.api.windowManualMoveEnd()
})
document.addEventListener('pointercancel', () => {
  window.api.windowManualMoveEnd()
})
window.addEventListener('blur', () => {
  window.api.windowManualMoveEnd()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
