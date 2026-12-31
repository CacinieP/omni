import type { ImportTarget } from '../shared/assets'
import { contextBridge, ipcRenderer } from 'electron'

// Single source of truth for the renderer-facing API types. env.d.ts and
// preload/index.d.ts both re-export IApi instead of redeclaring it.
export interface FileEntry {
  name: string
  isDirectory: boolean
  path: string
  birthtimeMs: number
}

export interface VideoNoteContext {
  notePath: string
  assetFolder: string
  legacyAssetFolder?: string
  ambiguousNotePath?: string
  ambiguousAssetFolder?: string
}

export interface PomodoroSettings {
  dailyTime: string
  weeklyTime: string
  weeklyDay: number
  focusGoal?: number
  lastDaily?: string
  lastWeekly?: string
}

export interface AiSettingsView {
  vlm: { url: string; modelName: string; ocrPrompt: string; hasKey: boolean; keyHint: string }
  text: { url: string; modelName: string; hasKey: boolean; keyHint: string }
  asr: { enginePath: string; modelPath: string; language: string }
}

export interface ExportResult {
  success: boolean
  canceled?: boolean
  path?: string
  error?: string
}

export interface ClipResult {
  title: string
  content: string
  url: string
  excerpt?: string
}

export interface ScreenSource {
  id: string
  name: string
  display_id: string
  thumbnail: string
}

function readNote(path: string): Promise<string>
function readNote(path: string, allowMissing: boolean): Promise<string | null>
function readNote(path: string, allowMissing = false): Promise<string | null> {
  return ipcRenderer.invoke('fs:read-note', path, allowMissing)
}

const api = {
  platform: process.platform,
  openEditor: () => ipcRenderer.send('window:open-editor'),
  openVault: (path?: string) => ipcRenderer.send('window:open-vault', path),
  openPdf: (path: string) => ipcRenderer.invoke('fs:open-pdf', path) as Promise<void>,
  openLens: () => ipcRenderer.send('window:open-lens'),
  editorOpenFile: (payload: { path: string; type: string }) =>
    ipcRenderer.send('editor:open-file', payload),
  takePendingEditorFile: () => ipcRenderer.invoke('editor:take-pending-file'),
  onEditorFlushRequested: (flush: () => Promise<boolean>) => {
    const listener = async (_: unknown, id: number): Promise<void> => {
      let ok = false
      try {
        ok = await flush()
      } catch (error) {
        console.error('Editor flush failed', error)
      } finally {
        ipcRenderer.send('editor:flush-result', id, ok)
      }
    }
    ipcRenderer.on('editor:flush-request', listener)
    ipcRenderer.send('editor:flush-ready')
    return () => {
      ipcRenderer.removeListener('editor:flush-request', listener)
    }
  },
  onEditorOpenFile: (cb: (payload: { path: string; type: string }) => void) => {
    const listener = (_: unknown, payload: { path: string; type: string }) => cb(payload)
    ipcRenderer.on('editor:open-file', listener)
    return () => {
      ipcRenderer.removeListener('editor:open-file', listener)
    }
  },
  videoNoteContext: (path: string) =>
    ipcRenderer.invoke('video:note-context', path) as Promise<VideoNoteContext>,
  getScreenSources: () => ipcRenderer.invoke('media:get-sources') as Promise<ScreenSource[]>,
  lensBeginAreaSelect: () =>
    ipcRenderer.invoke('lens:begin-area-select') as Promise<{
      width: number
      height: number
      displayId: string
    } | null>,
  lensEndAreaSelect: () => ipcRenderer.invoke('lens:end-area-select'),
  lensSetIgnoreMouseEvents: (ignore: boolean) => ipcRenderer.send('lens:set-ignore-mouse', ignore),
  lensSetRecording: (active: boolean) => ipcRenderer.send('lens:set-recording', active),
  onLensFlushRequested: (flush: () => Promise<boolean>) => {
    const listener = async (): Promise<void> => {
      let ok = false
      try {
        ok = await flush()
      } catch (error) {
        console.error('Lens recording flush failed', error)
      } finally {
        ipcRenderer.send('lens:flush-result', ok)
      }
    }
    ipcRenderer.on('lens:flush-request', listener)
    return () => {
      ipcRenderer.removeListener('lens:flush-request', listener)
    }
  },
  getFiles: (dir: string) => ipcRenderer.invoke('fs:read-dir', dir) as Promise<FileEntry[]>,
  readFile: (path: string) => ipcRenderer.invoke('fs:read-file', path),
  readNote,
  updateNote: (path: string, content: string) =>
    ipcRenderer.invoke('fs:update-note', path, content) as Promise<void>,
  createNote: (path: string, content: string) =>
    ipcRenderer.invoke('fs:create-note', path, content) as Promise<void>,
  writeFile: (path: string, content: string) => ipcRenderer.invoke('fs:write-file', path, content),
  writeBuffer: (path: string, buffer: ArrayBuffer) =>
    ipcRenderer.invoke('fs:write-buffer', path, buffer),
  onFileChanged: (cb: (change: { path: string; newPath?: string }) => void) => {
    const listener = (_: unknown, change: { path: string; newPath?: string }) => cb(change)
    ipcRenderer.on('fs:file-changed', listener)
    return () => {
      ipcRenderer.removeListener('fs:file-changed', listener)
    }
  },
  renameFile: (oldPath: string, newPath: string) =>
    ipcRenderer.invoke('fs:rename-file', oldPath, newPath),
  deleteFile: (path: string) => ipcRenderer.invoke('fs:delete-file', path),
  showItemInFolder: (path: string) => ipcRenderer.invoke('fs:show-in-folder', path),
  importFile: (targetDir: ImportTarget) =>
    ipcRenderer.invoke('fs:import-file', targetDir) as Promise<
      { imported: number; names: string[] } | false
    >,
  pomodoroGetSettings: () =>
    ipcRenderer.invoke('pomodoro:get-settings') as Promise<PomodoroSettings>,
  pomodoroUpdateSettings: (settings: Partial<PomodoroSettings>) =>
    ipcRenderer.invoke('pomodoro:update-settings', settings) as Promise<boolean>,
  aiGetSettings: () => ipcRenderer.invoke('ai:get-settings') as Promise<AiSettingsView>,
  aiUpdateSettings: (settings: any) => ipcRenderer.invoke('ai:update-settings', settings),
  aiPickAsrPath: (kind: 'engine' | 'model') =>
    ipcRenderer.invoke('ai:pick-asr-path', kind) as Promise<string | false>,
  aiListModels: (section: 'vlm' | 'text') => ipcRenderer.invoke('ai:list-models', section),
  aiVlmOCR: (filePath: string) => ipcRenderer.invoke('ai:vlm-ocr', filePath),
  aiAsrTranscribe: (videoPath: string) => ipcRenderer.invoke('ai:asr-transcribe', videoPath),
  aiTextChat: (messages: { role: string; content: string }[]) =>
    ipcRenderer.invoke('ai:text-chat', messages) as Promise<string>,
  windowClose: () => ipcRenderer.send('window:close'),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowManualMoveStart: () => ipcRenderer.send('window:manual-move-start'),
  windowManualMoveEnd: () => ipcRenderer.send('window:manual-move-end'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowToggleTopmost: () => ipcRenderer.invoke('window:toggle-topmost'),
  windowIsTopmost: () => ipcRenderer.invoke('window:is-topmost'),
  onSplashExit: (cb: () => void) => {
    const listener = (): void => cb()
    ipcRenderer.on('splash:exit', listener)
    return () => {
      ipcRenderer.removeListener('splash:exit', listener)
    }
  },
  clipUrl: (url: string) => ipcRenderer.invoke('media:clip-url', url) as Promise<ClipResult>,
  tagsGet: () => ipcRenderer.invoke('tags:get') as Promise<Record<string, string[]>>,
  addTag: (path: string, tag: string) =>
    ipcRenderer.invoke('tags:add', path, tag) as Promise<Record<string, string[]>>,
  appGetRoot: () => ipcRenderer.invoke('app:get-root') as Promise<string>,
  appPickRoot: () => ipcRenderer.invoke('app:pick-root') as Promise<string | false>,
  appSetRoot: (newRoot: string) => ipcRenderer.invoke('app:set-root', newRoot) as Promise<string>,
  exportPptx: (params: { content: string; suggestedName: string }) =>
    ipcRenderer.invoke('export:pptx', params) as Promise<ExportResult>,
  exportDocx: (params: { content: string; suggestedName: string }) =>
    ipcRenderer.invoke('export:docx', params) as Promise<ExportResult>,
  exportFile: (path: string) => ipcRenderer.invoke('fs:export-file', path) as Promise<boolean>,
  aiClearKey: (section: 'vlm' | 'text') => ipcRenderer.invoke('ai:clear-key', section)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}

export type IApi = typeof api
