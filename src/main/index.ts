import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  Tray,
  Menu,
  globalShortcut,
  desktopCapturer,
  protocol,
  net,
  Notification,
  dialog,
  nativeImage,
  screen,
  session
} from 'electron'
import { randomUUID } from 'node:crypto'
import { join, isAbsolute, dirname, basename } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import trayTemplate from '../../resources/trayTemplate.png?asset'
import trayColor from '../../resources/tray.png?asset'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
// import { chromium } from 'playwright' // Removed
import TurndownService from 'turndown'
import { JSDOM } from 'jsdom'
import { Readability } from '@mozilla/readability'

import { importExtensions, type ImportTarget } from '../shared/assets'
import { formatLocalDate, isSummaryDue } from '../shared/pomodoro'
import { importAssets } from './services/importAssets'
import {
  assertVideoRenameAllowed,
  cleanupVideoNotes,
  videoNoteContext
} from './services/videoNotes'
import { VaultFiles } from './services/vaultFiles'
import { ExportService } from './services/ExportService'
import { SecretStore } from './services/SecretStore'
import { protectEditorWindow } from './services/editorLifecycle'
import { readNoteFile } from './services/noteFiles'
import { assertNotInternalVaultFile, validatePath as validatePathOf } from './services/paths'
import { normalizeApiBase } from './services/apiBase'
import { clampLensBounds, lensInitialBounds } from './services/lensBounds'
import { assertSafeClipTarget, assertSafeClipUrl } from './services/clipUrlGuard'
import { LocalAiConfig } from './services/localAiConfig'
import { SettingsStore } from './services/settingsStore'
import { decodeVaultMediaPath, detectImageMime } from './services/mediaHelpers'

let flowWindow: BrowserWindow | null = null
let editorWindow: BrowserWindow | null = null
let editorAcceptsFiles = false
let flushOpenEditor = (): Promise<boolean> => Promise.resolve(true)
let pendingEditorFile: { path: string; type: string } | null = null
let vaultWindow: BrowserWindow | null = null
let lensWindow: BrowserWindow | null = null
let lensPrevBounds: Electron.Rectangle | null = null
let lensConstraining = false
let lensDisplayHooked = false
let lensRecording = false
let lensClosePending = false
let lensCloseApproved = false
let lensFlushResolve: ((ok: boolean) => void) | null = null

// Keep the Lens overlay inside the matching display's work area (#60): an
// always-on-top transparent window must never strand its toolbar off-screen
// or cover the menu bar / Dock. Area selection (lensPrevBounds set) bypasses
// the constraint deliberately.
function constrainLensBounds(win: BrowserWindow): void {
  if (lensConstraining || lensPrevBounds || win.isDestroyed()) return
  const b = win.getBounds()
  const next = clampLensBounds(b, screen.getDisplayMatching(b).workArea)
  if (next.x === b.x && next.y === b.y && next.width === b.width && next.height === b.height) return
  lensConstraining = true
  win.setBounds(next)
  lensConstraining = false
}
let tray: Tray | null = null

const HOME_DIR = app.getPath('home')
const USER_DATA = app.getPath('userData')
const CONFIG_PATH = join(USER_DATA, 'AppConfig.json')
const secretStore = new SecretStore(USER_DATA)
const localAiConfig = new LocalAiConfig(USER_DATA)
const ephemeralClipContents = new WeakSet<Electron.WebContents>()
let authorizedRootCandidate: string | null = null

let OMNI_ROOT = join(HOME_DIR, 'Desktop', 'Omni', 'MyDigitalLife')

// Load Config
try {
  if (fsSync.existsSync(CONFIG_PATH)) {
    const config = JSON.parse(fsSync.readFileSync(CONFIG_PATH, 'utf-8'))
    if (config.rootPath) {
      OMNI_ROOT = config.rootPath
    }
  }
} catch (e) {
  console.error('Failed to load AppConfig', e)
}

let vaultFiles = new VaultFiles(OMNI_ROOT)
let settingsStore = new SettingsStore(OMNI_ROOT, (section, apiKey, url) =>
  secretStore.setKey(section, apiKey, url)
)
let summaryTimer: NodeJS.Timeout | null = null

// The vault layout is created on startup and on every root change so a fresh
// install (or a moved root) never hits ENOENT on Tags.json / Logs writes.
const VAULT_DIRS = ['Notes', 'Library', 'Inbox', 'Logs', 'Assets']
async function ensureVaultDirs(root = OMNI_ROOT): Promise<void> {
  await fs.mkdir(root, { recursive: true })
  await Promise.all(VAULT_DIRS.map((d) => fs.mkdir(join(root, d), { recursive: true })))
}

function validatePath(targetPath: string): string {
  return validatePathOf(OMNI_ROOT, targetPath)
}

function validateUserPath(targetPath: string): string {
  const resolved = validatePath(targetPath)
  assertNotInternalVaultFile(OMNI_ROOT, resolved)
  return resolved
}

function rendererUrl(hash = ''): string {
  const base =
    is.dev && process.env['ELECTRON_RENDERER_URL']
      ? process.env['ELECTRON_RENDERER_URL']
      : pathToFileURL(join(__dirname, '../renderer/index.html')).href
  return hash ? `${base}#${hash}` : base
}

function createSplashWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 600,
    height: 400,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  win.loadURL(rendererUrl('/splash'))
  return win
}

function createFlowWindow(showOnReady = true): BrowserWindow {
  const win = new BrowserWindow({
    width: 750,
    height: 600,
    show: false,
    frame: false,
    // Opaque on purpose: transparent windows are not resizable (electron docs)
    // and their composite layer breaks -webkit-app-region drag hit-testing.
    transparent: false,
    backgroundColor: '#121212',
    resizable: true,
    skipTaskbar: true,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false
    }
  })

  if (showOnReady) {
    win.once('ready-to-show', () => win.show())
  }
  win.loadURL(rendererUrl())
  return win
}

function createEditorWindow(): BrowserWindow {
  if (editorWindow && !editorWindow.isDestroyed()) {
    if (editorWindow.isMinimized()) editorWindow.restore()
    editorWindow.show()
    editorWindow.focus()
    return editorWindow
  }

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    frame: false,
    // See createFlowWindow: opaque windows keep native move/resize behavior.
    transparent: false,
    backgroundColor: '#121212',
    autoHideMenuBar: true,
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => win.show())

  editorAcceptsFiles = false
  flushOpenEditor = protectEditorWindow(win)
  win.webContents.on('did-start-loading', () => {
    editorAcceptsFiles = false
  })
  win.once('closed', () => {
    editorWindow = null
    editorAcceptsFiles = false
    pendingEditorFile = null
    flushOpenEditor = () => Promise.resolve(true)
  })
  win.loadURL(rendererUrl('/editor'))

  return win
}

function createVaultWindow(assetPath?: string): BrowserWindow {
  const url = rendererUrl(
    '/vault' + (assetPath ? '?' + new URLSearchParams({ open: assetPath }) : '')
  )
  if (vaultWindow && !vaultWindow.isDestroyed()) {
    if (vaultWindow.isMinimized()) vaultWindow.restore()
    if (assetPath && vaultWindow.webContents.getURL() !== url) void vaultWindow.loadURL(url)
    vaultWindow.show()
    vaultWindow.focus()
    return vaultWindow
  }

  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    show: false,
    frame: false,
    // See createFlowWindow: opaque windows keep native move/resize behavior.
    transparent: false,
    backgroundColor: '#121212',
    resizable: true,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      webSecurity: true // Security Fix
    }
  })

  win.on('ready-to-show', () => win.show())

  win.loadURL(url)

  return win
}

function createLensWindow(): BrowserWindow {
  if (lensWindow && !lensWindow.isDestroyed()) {
    if (lensWindow.isMinimized()) lensWindow.restore()
    lensWindow.show()
    lensWindow.focus()
    return lensWindow
  }

  const initial = lensInitialBounds(screen.getPrimaryDisplay().workArea)
  const win = new BrowserWindow({
    width: initial.width,
    height: initial.height,
    x: initial.x,
    y: initial.y,
    // The compact toolbar needs ~420px; keep every control reachable (#54).
    minWidth: 460,
    minHeight: 280,
    show: false,
    frame: false,
    transparent: true,
    // The overlay body is fully transparent; only the toolbar should be seen.
    // macOS otherwise draws a native drop-shadow around the whole window rect,
    // which reads as a floating translucent "page" below the toolbar (#61).
    // The toolbar carries its own CSS shadow, so the native one is pure noise.
    hasShadow: false,
    alwaysOnTop: true,
    resizable: true,
    ...(process.platform === 'linux' || process.platform === 'win32' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false
    }
  })

  // Keep the Lens toolbar/overlays out of its own recordings (macOS/Windows
  // exclude content-protected windows from screen capture).
  win.setContentProtection(true)
  // True OS-level click-through on transparent areas; interactive surfaces in
  // Lens.tsx toggle ignore=false on hover/modal (#74).
  win.setIgnoreMouseEvents(true, { forward: true })

  // Guard closing while a screen recording is active so stopping & saving the
  // WebM buffer completes before the BrowserWindow is destroyed (#74).
  lensRecording = false
  lensClosePending = false
  lensCloseApproved = false
  win.on('close', async (event) => {
    if (!lensRecording || lensCloseApproved || win.webContents.isCrashed()) return
    event.preventDefault()
    if (lensClosePending) return
    lensClosePending = true
    await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        lensFlushResolve = null
        resolve(false)
      }, 15000)
      lensFlushResolve = (ok) => {
        clearTimeout(timer)
        resolve(ok)
      }
      try {
        win.webContents.send('lens:flush-request')
      } catch {
        clearTimeout(timer)
        lensFlushResolve = null
        resolve(false)
      }
    })
    lensClosePending = false
    if (!win.isDestroyed()) {
      lensCloseApproved = true
      win.close()
    }
  })

  win.once('closed', () => {
    lensWindow = null
    lensPrevBounds = null
    lensRecording = false
    lensClosePending = false
    lensCloseApproved = false
    lensFlushResolve?.(false)
    lensFlushResolve = null
  })

  // Window constraints (#60): re-clamp on user resize/move and on display
  // changes (resolution / Dock / menu bar).
  win.on('resize', () => constrainLensBounds(win))
  win.on('move', () => constrainLensBounds(win))
  if (!lensDisplayHooked) {
    lensDisplayHooked = true
    screen.on('display-metrics-changed', () => {
      if (lensWindow && !lensWindow.isDestroyed()) constrainLensBounds(lensWindow)
    })
  }

  win.on('ready-to-show', () => win.show())
  win.loadURL(rendererUrl('/lens'))

  return win
}

function toggleFlowWindow(): void {
  if (flowWindow && !flowWindow.isDestroyed()) {
    if (flowWindow.isVisible()) {
      flowWindow.hide()
    } else {
      if (flowWindow.isMinimized()) flowWindow.restore()
      flowWindow.show()
      flowWindow.focus()
    }
  } else {
    flowWindow = createFlowWindow()
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'atom',
    privileges: {
      stream: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.omni.app')

  try {
    await ensureVaultDirs()
  } catch (e) {
    console.error('Failed to initialize vault directories', e)
  }

  // Dev builds run from the stock Electron bundle, so the Dock would show the
  // default atom logo; mirror the app artwork at runtime only in dev. Packaged
  // macOS builds use the native Assets.car / icon.icns bundle icon and must not
  // be overwritten with a raw PNG at startup.
  if (is.dev && process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(nativeImage.createFromPath(icon))
  }

  const moveLoops = new WeakMap<Electron.WebContents, NodeJS.Timeout>()
  const stopManualMove = (contents: Electron.WebContents): void => {
    const loop = moveLoops.get(contents)
    if (loop) {
      clearInterval(loop)
      moveLoops.delete(contents)
    }
  }

  // Register 'atom' protocol for local vault media access
  protocol.handle('atom', (request) => {
    const raw = request.url.slice('atom://'.length).split(/[?#]/)[0]
    let filePath: string
    try {
      filePath = decodeURIComponent(raw)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }

    // Security check
    let fullPath: string
    try {
      fullPath = validateUserPath(filePath)
    } catch {
      return new Response('Access Denied', { status: 403 })
    }

    const fileUrl = pathToFileURL(fullPath).toString()

    // Pass headers (like Range) to net.fetch to support video streaming/seeking
    return net.fetch(fileUrl, {
      headers: request.headers,
      method: request.method,
      bypassCustomProtocolHandlers: true
    })
  })

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
    const contents = window.webContents
    window.on('blur', () => stopManualMove(contents))
    window.once('closed', () => stopManualMove(contents))
    contents.on('did-start-loading', () => stopManualMove(contents))
    contents.on('render-process-gone', () => stopManualMove(contents))
  })

  app.on('web-contents-created', (_, contents) => {
    // Pages should never open popup windows; hand http(s) links to the OS browser
    // ONLY for trusted app windows (never for ephemeral offscreen clip windows).
    contents.setWindowOpenHandler(({ url }) => {
      const isEphemeral =
        ephemeralClipContents.has(contents) || contents.session !== session.defaultSession
      if (!isEphemeral && /^https?:/i.test(url)) shell.openExternal(url)
      return { action: 'deny' }
    })
    // The app is hash-routed; a cross-document navigation started by a page is
    // never wanted (webContents.loadURL is unaffected by this event).
    contents.on('will-navigate', (event) => {
      event.preventDefault()
    })
  })

  // Tray: macOS uses a monochrome template image that adapts to the menu bar
  // theme; other platforms use the colored app icon.
  if (process.platform === 'darwin') {
    const templateImage = nativeImage.createFromPath(trayTemplate)
    templateImage.setTemplateImage(true)
    tray = new Tray(templateImage)
  } else {
    tray = new Tray(trayColor)
  }
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Show Flow', click: toggleFlowWindow },
    {
      label: 'Open Editor',
      click: () => {
        editorWindow = createEditorWindow()
      }
    },
    {
      label: 'Open Vault',
      click: () => {
        vaultWindow = createVaultWindow()
      }
    },
    {
      label: 'Open Lens',
      click: () => {
        lensWindow = createLensWindow()
      }
    },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ])
  tray.setToolTip('Omni Flow')
  tray.setContextMenu(contextMenu)
  tray.on('double-click', toggleFlowWindow)

  // Shortcuts — Alt+Space collides with the full/half-width toggle of most
  // Chinese IMEs, so the Flow toggle lives on Cmd/Ctrl+Shift+Space instead.
  globalShortcut.register('CommandOrControl+Shift+Space', toggleFlowWindow)

  // IPC Handlers
  ipcMain.on('window:open-editor', () => {
    editorWindow = createEditorWindow()
  })

  ipcMain.on('window:open-vault', (_, path?: string) => {
    vaultWindow = createVaultWindow(path)
  })

  ipcMain.on('window:open-lens', () => {
    lensWindow = createLensWindow()
  })

  ipcMain.handle('video:note-context', (_event, path: string) => videoNoteContext(OMNI_ROOT, path))

  ipcMain.handle('media:get-sources', async () => {
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'] })
    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      display_id: source.display_id,
      thumbnail: source.thumbnail.toDataURL()
    }))
  })

  // Area selection: temporarily blow the Lens window up to the matching display
  // so the drag rectangle is in real screen coordinates, then restore it.
  ipcMain.handle('lens:begin-area-select', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return null
    const display = screen.getDisplayMatching(win.getBounds())
    lensPrevBounds = win.getBounds()
    win.setIgnoreMouseEvents(false)
    win.setBounds(display.bounds)
    return {
      width: display.size.width,
      height: display.size.height,
      displayId: String(display.id)
    }
  })

  ipcMain.handle('lens:end-area-select', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win && lensPrevBounds) {
      win.setBounds(lensPrevBounds)
      lensPrevBounds = null
      constrainLensBounds(win)
      win.setIgnoreMouseEvents(true, { forward: true })
    }
    return true
  })

  ipcMain.on('lens:set-ignore-mouse', (event, ignore: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win && !win.isDestroyed()) {
      win.setIgnoreMouseEvents(Boolean(ignore), { forward: true })
    }
  })

  ipcMain.on('lens:set-recording', (_, active: boolean) => {
    lensRecording = Boolean(active)
  })

  ipcMain.on('lens:flush-result', (_, ok: boolean) => {
    lensFlushResolve?.(ok === true)
    lensFlushResolve = null
  })

  ipcMain.handle('fs:read-dir', async (_, subDir: string) => {
    try {
      const target = validatePath(subDir)
      const dirents = await fs.readdir(target, { withFileTypes: true })
      return await Promise.all(
        dirents.map(async (d) => {
          let birthtimeMs = 0
          try {
            const st = await fs.stat(join(target, d.name))
            birthtimeMs = st.birthtimeMs
          } catch {
            // keep 0 - sorting treats unknown times as oldest
          }
          return {
            name: d.name,
            isDirectory: d.isDirectory(),
            path: join(subDir, d.name).replace(/\\/g, '/'),
            birthtimeMs
          }
        })
      )
    } catch (e) {
      console.error(e)
      return []
    }
  })

  ipcMain.handle('fs:read-file', async (_, filePath: string) => {
    try {
      const fullPath = validateUserPath(filePath)
      return await fs.readFile(fullPath, 'utf-8')
    } catch {
      return ''
    }
  })

  ipcMain.handle('fs:write-file', async (_, filePath: string, content: string) => {
    const fullPath = validateUserPath(filePath)
    const dir = join(fullPath, '..')
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(fullPath, content, 'utf-8')
  })

  ipcMain.handle('fs:read-note', (_, path: string, allowMissing: boolean) =>
    readNoteFile(validateUserPath(path), allowMissing)
  )
  ipcMain.handle('fs:update-note', (_, path: string, content: string) => {
    validateUserPath(path)
    return vaultFiles.saveNote(path, content, false)
  })
  ipcMain.handle('fs:create-note', (_, path: string, content: string) => {
    validateUserPath(path)
    return vaultFiles.saveNote(path, content, true)
  })

  ipcMain.handle('fs:write-buffer', async (_, path, buffer) => {
    const fullPath = validateUserPath(path)
    const dir = join(fullPath, '..')
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(fullPath, Buffer.from(buffer))
    return true
  })

  async function changeVaultFile(path: string, newPath?: string): Promise<boolean> {
    validateUserPath(path)
    if (newPath) validateUserPath(newPath)
    if (!(await flushOpenEditor())) throw new Error('Save the open document before changing files.')
    if (newPath) await assertVideoRenameAllowed(OMNI_ROOT, path, newPath)
    await vaultFiles.changeFile(path, newPath, () => {
      if (editorWindow && !editorWindow.isDestroyed()) {
        editorWindow.webContents.send('fs:file-changed', { path, newPath })
      }
    })
    if (!newPath) {
      await cleanupVideoNotes(OMNI_ROOT, path).catch((err) =>
        console.warn('Failed to clean up deleted video notes:', err)
      )
    }
    return true
  }

  ipcMain.handle('fs:rename-file', (_, path: string, newPath: string) =>
    changeVaultFile(path, newPath)
  )
  ipcMain.handle('fs:delete-file', (_, path: string) => changeVaultFile(path))

  // --- Pomodoro Summary Scheduler ---

  async function checkSummaries() {
    const settings = await settingsStore.get()
    const now = new Date()
    const today = formatLocalDate(now)

    // Daily Summary Check
    if (isSummaryDue(now, settings.pomodoro.dailyTime, settings.pomodoro.lastDaily)) {
      new Notification({
        title: 'Omni Daily Summary',
        body: "It's time to review your focus achievements for today!"
      }).show()

      await settingsStore.updatePomodoro({ lastDaily: today })
    }

    // Weekly Summary Check
    if (
      isSummaryDue(
        now,
        settings.pomodoro.weeklyTime,
        settings.pomodoro.lastWeekly,
        settings.pomodoro.weeklyDay
      )
    ) {
      new Notification({
        title: 'Omni Weekly Review',
        body: "Your week in review is ready. Let's see your progress!"
      }).show()

      await settingsStore.updatePomodoro({ lastWeekly: today })
    }
  }

  summaryTimer = setInterval(() => {
    void checkSummaries().catch((err) => console.error('Summary check failed:', err))
  }, 60000)

  ipcMain.handle('pomodoro:get-settings', async () => {
    return (await settingsStore.get()).pomodoro
  })

  ipcMain.handle('pomodoro:update-settings', async (_, newSettings) => {
    await settingsStore.updatePomodoro(newSettings ?? {})
    return true
  })

  ipcMain.handle('ai:get-settings', async () => {
    const ai = (await settingsStore.get()).ai
    const localAsr = await localAiConfig.getAsrPaths()
    const vlmUrl = ai.vlm.url
    const textUrl = ai.text.url
    return {
      vlm: {
        url: vlmUrl,
        modelName: ai.vlm.modelName,
        ocrPrompt: ai.vlm.ocrPrompt,
        hasKey: await secretStore.hasKey('vlm', vlmUrl),
        keyHint: await secretStore.keyHint('vlm', vlmUrl)
      },
      text: {
        url: textUrl,
        modelName: ai.text.modelName,
        hasKey: await secretStore.hasKey('text', textUrl),
        keyHint: await secretStore.keyHint('text', textUrl)
      },
      asr: {
        enginePath: localAsr.enginePath,
        modelPath: localAsr.modelPath,
        language: ai.asr.language
      }
    }
  })

  ipcMain.handle('ai:pick-asr-path', async (event, kind: 'engine' | 'model') => {
    if (kind !== 'engine' && kind !== 'model') throw new Error('Invalid ASR path kind')
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: kind === 'engine' ? 'Select whisper.cpp Executable' : 'Select Whisper Model File',
      properties: ['openFile']
    }
    const { canceled, filePaths } = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (canceled || filePaths.length === 0) return false
    const chosen = filePaths[0]
    localAiConfig.authorize(kind, chosen)
    await localAiConfig.updateAsrPaths(
      kind === 'engine' ? { enginePath: chosen } : { modelPath: chosen }
    )
    return chosen
  })

  ipcMain.handle('ai:update-settings', async (_, newSettings) => {
    const current = await settingsStore.get()
    const incoming = JSON.parse(JSON.stringify(newSettings ?? {}))
    for (const section of ['vlm', 'text'] as const) {
      const data = incoming[section]
      const effectiveUrl = typeof data?.url === 'string' ? data.url : current.ai[section].url
      // Non-empty key writes to the encrypted store bound to the endpoint origin
      if (data && typeof data.apiKey === 'string' && data.apiKey !== '') {
        await secretStore.setKey(section, data.apiKey, effectiveUrl)
      } else if (data && typeof data.url === 'string' && data.url.trim()) {
        await secretStore.bindOriginIfUnbound(section, data.url)
      }
    }
    if (incoming.asr && ('enginePath' in incoming.asr || 'modelPath' in incoming.asr)) {
      await localAiConfig.updateAsrPaths({
        enginePath: incoming.asr.enginePath,
        modelPath: incoming.asr.modelPath
      })
      delete incoming.asr.enginePath
      delete incoming.asr.modelPath
    }
    await settingsStore.updateAi(incoming)
    return true
  })

  // Detect available models on an OpenAI-compatible endpoint (GET /models).
  ipcMain.handle('ai:list-models', async (_, section: 'vlm' | 'text') => {
    const settings = await settingsStore.get()
    const config = settings.ai[section]
    if (!config?.url) {
      throw new Error('Missing endpoint URL or API key')
    }
    const apiKey = await secretStore.getKeyForUrl(section, config.url)
    if (!apiKey) {
      throw new Error('Missing endpoint URL or API key')
    }
    const base = normalizeApiBase(config.url)
    try {
      const response = await fetch(`${base}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) {
        const errorText = (await response.text()).slice(0, 300)
        throw new Error(`HTTP ${response.status}: ${errorText || response.statusText}`)
      }
      const data: any = await response.json()
      const models: string[] = (data?.data ?? data?.models ?? [])
        .map((m: any) => (typeof m === 'string' ? m : (m?.id ?? m?.name)))
        .filter(Boolean)
      if (models.length === 0) {
        throw new Error('Endpoint returned no models (not OpenAI-compatible?)')
      }
      return models.sort()
    } catch (e: any) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') {
        throw new Error('Request timed out (15s) — check the endpoint URL')
      }
      throw new Error(e?.message || 'Model detection failed')
    }
  })

  ipcMain.handle('ai:clear-key', async (_, section: 'vlm' | 'text') => {
    await secretStore.deleteKey(section)
    return true
  })

  ipcMain.handle('ai:vlm-ocr', async (_, filePath: string) => {
    const settings = await settingsStore.get()
    const config = settings.ai.vlm
    if (!config?.url) {
      throw new Error('VLM Settings missing (URL or API Key)')
    }
    const apiKey = await secretStore.getKeyForUrl('vlm', config.url)
    if (!apiKey) {
      throw new Error('VLM Settings missing (URL or API Key)')
    }

    try {
      const cleanPath = decodeVaultMediaPath(filePath)
      const fullPath = validateUserPath(cleanPath)
      const fileBuffer = await fs.readFile(fullPath)
      const base64Image = fileBuffer.toString('base64')
      const mimeType = detectImageMime(fullPath, fileBuffer)

      const response = await fetch(`${normalizeApiBase(config.url)}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: AbortSignal.timeout(120000),
        body: JSON.stringify({
          model: config.modelName || 'gpt-4o',
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text:
                    config.ocrPrompt ||
                    'Extract all text from this image, preserving the original language (中文内容用中文输出). If it is code, return ONLY the code. Use markdown.'
                },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Image}` } }
              ]
            }
          ]
        })
      })

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(`API Error: ${response.status} - ${errorText}`)
      }

      const data: any = await response.json()
      return data.choices?.[0]?.message?.content || 'No text found.'
    } catch (e: any) {
      console.error('VLM OCR Failed:', e)
      throw new Error(`OCR failed: ${e.message}`)
    }
  })

  ipcMain.handle('ai:text-chat', async (_, messages: any[]) => {
    const settings = await settingsStore.get()
    const config = settings.ai.text
    if (!config?.url) {
      throw new Error('Text AI Settings missing (URL or API Key)')
    }
    const apiKey = await secretStore.getKeyForUrl('text', config.url)
    if (!apiKey) {
      throw new Error('Text AI Settings missing (URL or API Key)')
    }

    try {
      const response = await fetch(`${normalizeApiBase(config.url)}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          model: config.modelName || 'gpt-4o',
          messages: messages
        })
      })

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(`API Error: ${response.status} - ${errorText}`)
      }

      const data: any = await response.json()
      return data.choices?.[0]?.message?.content || 'No response.'
    } catch (e: any) {
      console.error('Text Chat Failed:', e)
      throw new Error(`Chat Error: ${e.message}`)
    }
  })

  ipcMain.handle('ai:asr-transcribe', async (_, videoPath: string) => {
    const settings = await settingsStore.get()
    const localAsr = await localAiConfig.getAsrPaths()
    const config = { ...settings.ai.asr, ...localAsr }
    if (!config.enginePath) {
      throw new Error('ASR engine path missing in Settings > AI Models')
    }

    let audioPath: string | null = null
    try {
      const cleanPath = decodeVaultMediaPath(videoPath)
      const fullVideoPath = validateUserPath(cleanPath)
      audioPath = join(os.tmpdir(), `omni-asr-${randomUUID()}.wav`)

      const execFileAsync = promisify(execFile)
      const execOptions = { maxBuffer: 32 * 1024 * 1024, timeout: 10 * 60 * 1000 }

      // 1. Extract audio (execFile: no shell, temp WAV isolated in os.tmpdir())
      try {
        await execFileAsync(
          'ffmpeg',
          ['-i', fullVideoPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', audioPath, '-y'],
          execOptions
        )
      } catch (err: any) {
        if (err?.code === 'ENOENT') {
          throw new Error('FFmpeg not found. Please install FFmpeg and ensure it is on PATH.')
        }
        throw new Error(`FFmpeg audio extraction failed: ${err?.message || String(err)}`)
      }

      // 2. Transcribe (whisper.cpp: -m model, -f audio, -l language)
      const args = [
        ...(config.modelPath ? ['-m', config.modelPath] : []),
        '-f',
        audioPath,
        ...(config.language ? ['-l', config.language] : []),
        '--no-timestamps'
      ]
      const { stdout } = await execFileAsync(config.enginePath, args, execOptions)

      return stdout || 'No speech detected.'
    } catch (e: any) {
      console.error('ASR Transcription Failed:', e)
      throw new Error(`Transcription failed: ${e.message}`)
    } finally {
      if (audioPath) await fs.unlink(audioPath).catch(() => {})
    }
  })

  // "Open this file in the Editor window": targets the existing editor or
  // queues the file until a freshly created editor has mounted.
  ipcMain.on('editor:open-file', (_event, payload: { path: string; type: string }) => {
    if (editorWindow && !editorWindow.isDestroyed()) {
      if (editorAcceptsFiles) editorWindow.webContents.send('editor:open-file', payload)
      else pendingEditorFile = payload
      if (editorWindow.isMinimized()) editorWindow.restore()
      editorWindow.show()
      editorWindow.focus()
    } else {
      pendingEditorFile = payload
      editorWindow = createEditorWindow()
    }
  })

  ipcMain.handle('editor:take-pending-file', (event) => {
    if (event.sender !== editorWindow?.webContents) return null
    editorAcceptsFiles = true
    const pending = pendingEditorFile
    pendingEditorFile = null
    return pending
  })

  // Manual window dragging: the renderer asks us to follow the cursor from a
  // mousedown on a .drag surface until mouseup (with blur/reload/closed cleanup).
  ipcMain.on('window:manual-move-start', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win || moveLoops.has(event.sender)) return
    const cursor = screen.getCursorScreenPoint()
    const { x: winX, y: winY } = win.getBounds()
    const offsetX = cursor.x - winX
    const offsetY = cursor.y - winY
    const move = () => {
      if (win.isDestroyed()) return
      const p = screen.getCursorScreenPoint()
      win.setPosition(p.x - offsetX, p.y - offsetY)
    }
    move()
    const interval = setInterval(() => {
      if (win.isDestroyed()) {
        stopManualMove(event.sender)
      } else {
        move()
      }
    }, 16)
    moveLoops.set(event.sender, interval)
  })

  ipcMain.on('window:manual-move-end', (event) => {
    stopManualMove(event.sender)
  })

  ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle('window:toggle-topmost', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      const current = win.isAlwaysOnTop()
      win.setAlwaysOnTop(!current)
      return !current
    }
    return false
  })

  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      if (win.isMaximized()) {
        win.unmaximize()
      } else {
        win.maximize()
      }
    }
  })

  ipcMain.handle('window:is-topmost', (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isAlwaysOnTop() || false
  })

  // --- Tagging System ---
  ipcMain.handle('tags:get', () => vaultFiles.getTags())
  ipcMain.handle('tags:add', (_, path: string, tag: string) => vaultFiles.addTag(path, tag))

  ipcMain.handle('fs:show-in-folder', async (_, path) => {
    if (!path) {
      await shell.openPath(OMNI_ROOT)
      return
    }
    const fullPath = validateUserPath(path)
    try {
      const stat = await fs.stat(fullPath)
      if (stat.isDirectory()) {
        await shell.openPath(fullPath)
      } else {
        shell.showItemInFolder(fullPath)
      }
    } catch {
      // Fallback
      shell.showItemInFolder(fullPath)
    }
  })

  ipcMain.handle('fs:open-pdf', async (_, path: string) => {
    const absolutePath = validateUserPath(path)
    if (!/\.pdf$/i.test(absolutePath)) throw new Error('Expected a PDF file')
    if (!(await fs.stat(absolutePath)).isFile()) throw new Error('PDF file unavailable')
    const error = await shell.openPath(absolutePath)
    if (error) throw new Error(error)
  })

  ipcMain.handle('fs:import-file', async (event, target: ImportTarget) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Supported files', extensions: importExtensions(target) }]
    }
    const { canceled, filePaths } = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (canceled) return false

    const result = await importAssets(OMNI_ROOT, target, filePaths)
    if (result.failures.length) {
      const message: Electron.MessageBoxOptions = {
        type: 'warning',
        message: `Imported ${result.imported} of ${filePaths.length} files`,
        detail: result.failures.join('\n')
      }
      if (win && !win.isDestroyed()) await dialog.showMessageBox(win, message)
      else await dialog.showMessageBox(message)
    }
    return { imported: result.imported, names: result.names }
  })

  ipcMain.handle('media:clip-url', async (_, url: string) => {
    let clipWindow: BrowserWindow | null = null
    let loadTimer: NodeJS.Timeout | null = null
    try {
      const safeUrl = await assertSafeClipTarget(url)
      const clipPartition = `clip-ephemeral-${randomUUID()}`
      const clipSession = session.fromPartition(clipPartition)
      clipSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
      clipSession.setPermissionCheckHandler(() => false)
      clipSession.webRequest.onBeforeRequest((details, callback) => {
        try {
          assertSafeClipUrl(details.url)
          callback({ cancel: false })
        } catch {
          callback({ cancel: true })
        }
      })

      clipWindow = new BrowserWindow({
        show: false,
        width: 1280,
        height: 800,
        webPreferences: {
          offscreen: true, // Render in memory
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          session: clipSession
        }
      })
      ephemeralClipContents.add(clipWindow.webContents)

      clipWindow.webContents.on('will-redirect', (event, nextUrl) => {
        try {
          assertSafeClipUrl(nextUrl)
        } catch {
          event.preventDefault()
        }
      })

      // Use a generic robust user agent
      clipWindow.webContents.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      )

      // Load URL with hard timeout so stalled targets cannot leak offscreen windows
      await Promise.race([
        clipWindow.loadURL(safeUrl.href),
        new Promise<never>((_, reject) => {
          loadTimer = setTimeout(() => reject(new Error('Page load timed out (25s)')), 25000)
        })
      ])
      if (loadTimer) {
        clearTimeout(loadTimer)
        loadTimer = null
      }

      // Re-verify final landed URL after any HTTP redirects
      const landedUrl = clipWindow.webContents.getURL()
      if (landedUrl) await assertSafeClipTarget(landedUrl)

      // Wait a bit for dynamic content (SPA)
      await new Promise((resolve) => setTimeout(resolve, 2000))

      // Get full HTML
      const rawHtml = await clipWindow.webContents.executeJavaScript(
        'document.documentElement.outerHTML'
      )

      // Parse with JSDOM and Readability, after stripping common page noise
      const doc = new JSDOM(rawHtml, { url: landedUrl || safeUrl.href })
      const dom = doc.window.document
      const noiseSelectors = [
        'script',
        'style',
        'noscript',
        'iframe',
        'svg',
        'form',
        'button',
        'select',
        'textarea',
        'nav',
        'header',
        'footer',
        'aside',
        '[role="banner"]',
        '[role="navigation"]',
        '[role="complementary"]',
        '[class*="cookie"]',
        '[id*="cookie"]',
        '[class*="consent"]',
        '[id*="consent"]',
        '[class*="newsletter"]',
        '[class*="subscribe"]',
        '[class*="paywall"]',
        '[class*="advert"]',
        '[class*="sponsor"]',
        '[aria-hidden="true"]'
      ]
      dom.querySelectorAll(noiseSelectors.join(',')).forEach((node) => node.remove())

      const reader = new Readability(dom)
      const article = reader.parse()

      if (!article) {
        throw new Error('Failed to parse content with Readability')
      }

      const turndown = new TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced',
        hr: '---',
        bulletListMarker: '-'
      })

      // Clean up common noise
      turndown.remove([
        'script',
        'style',
        'iframe',
        'footer',
        'nav',
        'header',
        'aside',
        'form',
        'button',
        'noscript'
      ])

      const markdown = turndown
        .turndown(article.content)
        // links/images that lost their target during extraction become plain text/dropped
        .replace(/\[([^\]]+)\]\(\s*\)/g, '$1')
        .replace(/!\[[^\]]*\]\(\s*\)/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()

      return {
        title: article.title || 'Clipped Article',
        content: markdown,
        url: url,
        excerpt: article.excerpt
      }
    } catch (e: any) {
      console.error('Clipping failed:', e)
      throw new Error(`Failed to clip URL: ${e.message}`)
    } finally {
      if (loadTimer) clearTimeout(loadTimer)
      if (clipWindow && !clipWindow.isDestroyed()) {
        clipWindow.destroy()
      }
    }
  })

  // --- Export & App Handlers ---

  ipcMain.handle('app:get-root', () => OMNI_ROOT)

  ipcMain.handle('app:pick-root', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return false
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory']
    })
    if (canceled || filePaths.length === 0) return false
    authorizedRootCandidate = filePaths[0]
    return filePaths[0]
  })

  // Actually switch the data root: require selection through the native folder
  // picker, validate, probe writability, persist to AppConfig.json, reset caches.
  ipcMain.handle('app:set-root', async (_, newRoot: string) => {
    if (typeof newRoot !== 'string' || !isAbsolute(newRoot)) {
      throw new Error('Data root must be an absolute path')
    }
    if (newRoot === OMNI_ROOT) return OMNI_ROOT
    if (!authorizedRootCandidate || newRoot !== authorizedRootCandidate) {
      throw new Error('Data root must be selected through the folder picker.')
    }
    if (newRoot === '/' || newRoot === dirname(newRoot)) {
      throw new Error('Refusing to use a filesystem root as the data directory')
    }
    if ([editorWindow, vaultWindow, lensWindow].some((win) => win && !win.isDestroyed())) {
      throw new Error('Close Editor, Vault and Lens before changing the data directory.')
    }
    authorizedRootCandidate = null
    await ensureVaultDirs(newRoot)
    await fs.access(newRoot, fsSync.constants.W_OK)
    await fs.mkdir(USER_DATA, { recursive: true })
    const configTemp = CONFIG_PATH + '.tmp'
    await fs.writeFile(configTemp, JSON.stringify({ rootPath: newRoot }, null, 2))
    await fs.rename(configTemp, CONFIG_PATH)
    OMNI_ROOT = newRoot
    vaultFiles = new VaultFiles(OMNI_ROOT)
    settingsStore = new SettingsStore(OMNI_ROOT, (section, apiKey, url) =>
      secretStore.setKey(section, apiKey, url)
    )
    return OMNI_ROOT
  })

  ipcMain.handle('fs:export-file', async (event, sourcePath: string) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return false

    const fullSource = validateUserPath(sourcePath)

    // Suggest filename based on source
    const defaultName = basename(fullSource)

    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      defaultPath: defaultName,
      title: 'Export File'
    })

    if (canceled || !filePath) return false

    try {
      await fs.copyFile(fullSource, filePath)
      return true
    } catch (e) {
      console.error('Export Failed:', e)
      return false
    }
  })

  ipcMain.handle(
    'export:pptx',
    async (event, params: { content: string; suggestedName: string }) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      try {
        // Preflight BEFORE showing the save dialog so missing Chrome/Marp fails immediately.
        ExportService.preflightPptx()
        const options = {
          title: 'Export to PowerPoint',
          defaultPath: `${params.suggestedName || 'export'}.pptx`,
          filters: [{ name: 'PowerPoint', extensions: ['pptx'] }]
        }
        const { canceled, filePath } = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options)
        if (canceled || !filePath) return { success: false, canceled: true }
        await ExportService.exportToPptx(params.content, filePath, OMNI_ROOT)
        return { success: true, path: filePath }
      } catch (e: any) {
        console.error('PPTX Export Failed:', e)
        return { success: false, error: e.message }
      }
    }
  )

  ipcMain.handle(
    'export:docx',
    async (event, params: { content: string; suggestedName: string }) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      try {
        // Preflight BEFORE showing the save dialog (async, never blocks event loop).
        await ExportService.preflightDocx()
        const options = {
          title: 'Export to Word',
          defaultPath: `${params.suggestedName || 'export'}.docx`,
          filters: [{ name: 'Word', extensions: ['docx'] }]
        }
        const { canceled, filePath } = win
          ? await dialog.showSaveDialog(win, options)
          : await dialog.showSaveDialog(options)
        if (canceled || !filePath) return { success: false, canceled: true }
        await ExportService.exportToDocx(params.content, filePath, OMNI_ROOT)
        return { success: true, path: filePath }
      } catch (e: any) {
        console.error('DOCX Export Failed:', e)
        return { success: false, error: e.message }
      }
    }
  )

  // --- Window Management ---

  // Show Splash immediately once painted while pre-loading Flow in parallel so
  // the entrance animation finishes cleanly and hands off without a blank gap.
  const splash = createSplashWindow()
  flowWindow = createFlowWindow(false)

  let splashMinElapsed = false
  let flowReady = false
  let handoffStarted = false
  let splashHoldTimer: NodeJS.Timeout | null = null

  const completeHandoff = (): void => {
    if (handoffStarted) return
    handoffStarted = true
    if (splashHoldTimer) {
      clearTimeout(splashHoldTimer)
      splashHoldTimer = null
    }
    clearTimeout(handoffSafetyTimer)

    if (flowWindow && !flowWindow.isDestroyed()) {
      flowWindow.show()
      flowWindow.focus()
    } else {
      flowWindow = createFlowWindow(true)
    }

    if (!splash.isDestroyed()) {
      try {
        splash.webContents.send('splash:exit')
      } catch {
        splash.close()
        return
      }
      setTimeout(() => {
        if (!splash.isDestroyed()) splash.close()
      }, 240)
    }
  }

  const maybeHandoff = (): void => {
    if (splashMinElapsed && flowReady) completeHandoff()
  }

  const handoffSafetyTimer = setTimeout(() => {
    completeHandoff()
  }, 2600)

  splash.once('ready-to-show', () => {
    if (handoffStarted || splash.isDestroyed()) return
    splash.show()
    splashHoldTimer = setTimeout(() => {
      splashMinElapsed = true
      maybeHandoff()
    }, 750)
  })

  splash.once('closed', () => {
    if (!handoffStarted) completeHandoff()
  })

  flowWindow.once('ready-to-show', () => {
    flowReady = true
    maybeHandoff()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) flowWindow = createFlowWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Keep running
  }
})

app.on('will-quit', () => {
  if (summaryTimer) {
    clearInterval(summaryTimer)
    summaryTimer = null
  }
  globalShortcut.unregisterAll()
})
