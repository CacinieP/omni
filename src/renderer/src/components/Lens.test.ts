// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Lens from './Lens'

describe('Lens area selection', () => {
  let root: Root
  let container: HTMLElement
  const beginAreaSelect = vi.fn(async () => ({ width: 1440, height: 900, displayId: '1' }))
  const endAreaSelect = vi.fn(async () => true)

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      }
    )
    vi.stubGlobal('localStorage', { getItem: () => null })
    vi.stubGlobal('api', {
      platform: 'darwin',
      getScreenSources: vi.fn(async () => []),
      windowIsTopmost: vi.fn(async () => false),
      windowToggleTopmost: vi.fn(async () => true),
      windowMinimize: vi.fn(),
      windowToggleMaximize: vi.fn(),
      windowClose: vi.fn(),
      lensSetIgnoreMouseEvents: vi.fn(),
      lensSetRecording: vi.fn(),
      onLensFlushRequested: vi.fn(() => () => {}),
      lensBeginAreaSelect: beginAreaSelect,
      lensEndAreaSelect: endAreaSelect
    })

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(createElement(Lens))
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    beginAreaSelect.mockClear()
    endAreaSelect.mockClear()
    vi.unstubAllGlobals()
  })

  it('retains dragged area coordinates on mouseup instead of cancelling', async () => {
    const areaBtn = container.querySelector<HTMLButtonElement>('[title^="Record Selected Area"]')!
    await act(async () => {
      areaBtn.click()
    })
    expect(beginAreaSelect).toHaveBeenCalledTimes(1)

    const overlay = container.querySelector<HTMLDivElement>('.cursor-crosshair')!
    expect(overlay).toBeTruthy()

    await act(async () => {
      overlay.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 120, buttons: 1 })
      )
    })
    await act(async () => {
      overlay.dispatchEvent(
        new MouseEvent('mousemove', { bubbles: true, clientX: 340, clientY: 280, buttons: 1 })
      )
    })
    await act(async () => {
      overlay.dispatchEvent(
        new MouseEvent('mouseup', { bubbles: true, clientX: 340, clientY: 280 })
      )
    })

    expect(endAreaSelect).toHaveBeenCalledTimes(1)
    expect(areaBtn.title).toContain('240×160')
    const startBtn = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Start Rec')
    )!
    expect(startBtn.disabled).toBe(false)
  })
})
