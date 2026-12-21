import { EventEmitter } from 'node:events'
import { app, dialog, type BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { protectEditorWindow } from './editorLifecycle'

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  return {
    app: Object.assign(new EventEmitter(), { quit: vi.fn() }),
    dialog: { showMessageBox: vi.fn() }
  }
})

function editor() {
  const win = Object.assign(new EventEmitter(), {
    webContents: Object.assign(new EventEmitter(), {
      ipc: new EventEmitter(),
      isCrashed: () => false,
      send: vi.fn()
    }),
    setEnabled: vi.fn(),
    isDestroyed: () => false,
    show: vi.fn(),
    close() {
      const event = { preventDefault: vi.fn() }
      win.emit('close', event)
      if (event.preventDefault.mock.calls.length === 0) win.emit('closed')
    }
  })
  const flush = protectEditorWindow(win as unknown as BrowserWindow)
  win.webContents.ipc.emit('editor:flush-ready')
  const confirm = (saved: boolean) => {
    const [, id] = win.webContents.send.mock.lastCall!
    win.webContents.ipc.emit('editor:flush-result', {}, id, saved)
  }
  return { win, flush, confirm }
}

afterEach(() => {
  app.removeAllListeners('before-quit')
  vi.clearAllMocks()
})

it('shares one flush between an external file change, window close and app quit', async () => {
  const { win, flush, confirm } = editor()
  const closed = vi.fn()
  win.on('closed', closed)
  const saving = flush()
  win.close()
  const quit = { preventDefault: vi.fn() }
  app.emit('before-quit', quit)
  expect(quit.preventDefault).toHaveBeenCalledOnce()
  expect(win.webContents.send).toHaveBeenCalledTimes(1)
  expect(closed).not.toHaveBeenCalled()
  confirm(true)
  await expect(saving).resolves.toBe(true)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(closed).toHaveBeenCalledOnce()
  expect(app.quit).toHaveBeenCalledOnce()
})

it('keeps the window and app open on failed save, then allows a successful retry', async () => {
  const { win, confirm } = editor()
  const closed = vi.fn()
  win.on('closed', closed)
  vi.mocked(dialog.showMessageBox).mockResolvedValue({ response: 0, checkboxChecked: false })
  app.emit('before-quit', { preventDefault: vi.fn() })
  confirm(false)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(dialog.showMessageBox).toHaveBeenCalledOnce()
  expect(win.setEnabled).toHaveBeenLastCalledWith(true)
  expect(closed).not.toHaveBeenCalled()
  expect(app.quit).not.toHaveBeenCalled()
  win.close()
  confirm(true)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(closed).toHaveBeenCalledOnce()
  expect(app.quit).not.toHaveBeenCalled()
})

it('resets ready state and settles pending flush when the editor reloads', async () => {
  const { win, flush } = editor()
  const saving = flush()
  win.webContents.emit('did-start-loading')
  await expect(saving).resolves.toBe(false)
  // After reload starts and before flush-ready arrives, flush resolves immediately without 15s wait
  await expect(flush()).resolves.toBe(true)
})
