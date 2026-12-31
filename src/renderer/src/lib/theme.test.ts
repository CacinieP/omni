// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyThemeClass, readStoredThemeIsDark, subscribeThemeSync } from './theme'

describe('theme helpers', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dark')
    document.documentElement.style.colorScheme = ''
    vi.unstubAllGlobals()
  })

  it('defaults to dark mode when nothing is stored', () => {
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(readStoredThemeIsDark()).toBe(true)
  })

  it('reads light and dark preferences from storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'light' })
    expect(readStoredThemeIsDark()).toBe(false)
    vi.stubGlobal('localStorage', { getItem: () => 'dark' })
    expect(readStoredThemeIsDark()).toBe(true)
  })

  it('toggles both .dark class and colorScheme', () => {
    applyThemeClass(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.style.colorScheme).toBe('dark')

    applyThemeClass(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('syncs theme updates across windows via storage events', () => {
    const onChange = vi.fn()
    const unsub = subscribeThemeSync(onChange)
    window.dispatchEvent(new StorageEvent('storage', { key: 'omni-theme', newValue: 'light' }))
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(onChange).toHaveBeenCalledWith(false)
    unsub()
  })
})
