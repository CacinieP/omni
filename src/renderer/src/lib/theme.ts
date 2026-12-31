/**
 * Cross-window theme persistence & synchronization via localStorage (#75).
 */

export function readStoredThemeIsDark(): boolean {
  try {
    const saved = localStorage.getItem('omni-theme')
    return saved ? saved === 'dark' : true
  } catch {
    return true
  }
}

export function applyThemeClass(isDark: boolean): void {
  document.documentElement.classList.toggle('dark', isDark)
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'
}

export function subscribeThemeSync(onThemeChange?: (isDark: boolean) => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== 'omni-theme') return
    const isDark = event.newValue ? event.newValue === 'dark' : true
    applyThemeClass(isDark)
    onThemeChange?.(isDark)
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
