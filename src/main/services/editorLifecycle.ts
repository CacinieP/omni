import { app, dialog, type BrowserWindow } from 'electron'

/** Keep both the editor and the rest of the app alive until the last save settles. */
export function protectEditorWindow(win: BrowserWindow): () => Promise<boolean> {
  let ready = false
  let requestId = 0
  let pending: Promise<boolean> | null = null
  let finish: ((ok: boolean) => void) | undefined
  let closeApproved = false
  let closePending = false
  let quitAfterClose = false

  win.webContents.ipc.on('editor:flush-ready', () => {
    ready = true
  })
  win.webContents.ipc.on('editor:flush-result', (_event, id, ok) => {
    if (id === requestId) finish?.(ok === true)
  })
  win.webContents.on('did-start-loading', () => {
    ready = false
    finish?.(false)
  })
  const flush = (): Promise<boolean> => {
    if (!ready || win.isDestroyed()) return Promise.resolve(true)
    if (pending) return pending
    const id = ++requestId
    pending = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish?.(false), 15000)
      finish = (ok) => {
        clearTimeout(timer)
        finish = undefined
        pending = null
        resolve(ok)
      }
    })
    const result = pending
    try {
      win.webContents.send('editor:flush-request', id)
    } catch {
      finish?.(false)
    }
    return result
  }

  win.on('close', async (event) => {
    if (closeApproved || !ready || win.webContents.isCrashed()) return
    event.preventDefault()
    if (closePending) return
    closePending = true
    win.setEnabled(false)
    const saved = await flush()
    if (win.isDestroyed()) return
    win.setEnabled(true)
    let discard = false
    if (!saved) {
      win.show()
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Omni could not confirm that your edits were saved.',
        detail: 'Keep editing to retry the save or copy your text before closing.',
        buttons: ['Keep Editing', 'Discard Unsaved Edits and Close'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      discard = result.response === 1
    }
    closePending = false
    if (saved || discard) {
      closeApproved = true
      win.close()
    } else {
      quitAfterClose = false
    }
  })
  const onQuit = (event: Electron.Event): void => {
    if (closeApproved || !ready || win.isDestroyed() || win.webContents.isCrashed()) return
    event.preventDefault()
    quitAfterClose = true
    win.close()
  }
  app.on('before-quit', onQuit)
  win.once('closed', () => {
    finish?.(false)
    app.off('before-quit', onQuit)
    if (quitAfterClose) setImmediate(() => app.quit())
  })
  return flush
}
