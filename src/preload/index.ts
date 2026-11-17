import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Single source of truth for the renderer-facing API types. env.d.ts and
// preload/index.d.ts both re-export IApi instead of redeclaring it.
export interface FileEntry {
  name: string
  isDirectory: boolean
  path: string
  birthtimeMs: number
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

const api = {
  openEditor: () => ipcRenderer.send('window:open-editor'),
  openVault: () => ipcRenderer.send('window:open-vault'),
  openLens: () => ipcRenderer.send('window:open-lens'),
  editorOpenFile: (payload: { path: string; type: string }) =>
    ipcRenderer.send('editor:open-file', payload),
  takePendingEditorFile: () => ipcRenderer.invoke('editor:take-pending-file'),
  onEditorOpenFile: (cb: (payload: { path: string; type: string }) => void) => {
    const listener = (_: unknown, payload: { path: string; type: string }) => cb(payload)
    ipcRenderer.on('editor:open-file', listener)
    return () => {
      ipcRenderer.removeListener('editor:open-file', listener)
    }
  },
  getScreenSources: () => ipcRenderer.invoke('media:get-sources') as Promise<ScreenSource[]>,
  lensBeginAreaSelect: () =>
    ipcRenderer.invoke('lens:begin-area-select') as Promise<{
      width: number
      height: number
      displayId: string
    } | null>,
  lensEndAreaSelect: () => ipcRenderer.invoke('lens:end-area-select'),
  getFiles: (dir: string) => ipcRenderer.invoke('fs:read-dir', dir) as Promise<FileEntry[]>,
  readFile: (path: string) => ipcRenderer.invoke('fs:read-file', path),
  writeFile: (path: string, content: string) => ipcRenderer.invoke('fs:write-file', path, content),
  writeBuffer: (path: string, buffer: ArrayBuffer) =>
    ipcRenderer.invoke('fs:write-buffer', path, buffer),
  renameFile: (oldPath: string, newPath: string) =>
    ipcRenderer.invoke('fs:rename-file', oldPath, newPath),
  deleteFile: (path: string) => ipcRenderer.invoke('fs:delete-file', path),
  showItemInFolder: (path: string) => ipcRenderer.invoke('fs:show-in-folder', path),
  importFile: (targetDir: 'Library' | 'Notes') =>
    ipcRenderer.invoke('fs:import-file', targetDir) as Promise<
      { imported: number; names: string[] } | false
    >,
  pomodoroGetSettings: () =>
    ipcRenderer.invoke('pomodoro:get-settings') as Promise<PomodoroSettings>,
  pomodoroUpdateSettings: (settings: Partial<PomodoroSettings>) =>
    ipcRenderer.invoke('pomodoro:update-settings', settings) as Promise<boolean>,
  aiGetSettings: () => ipcRenderer.invoke('ai:get-settings') as Promise<AiSettingsView>,
  aiUpdateSettings: (settings: any) => ipcRenderer.invoke('ai:update-settings', settings),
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
  clipUrl: (url: string) => ipcRenderer.invoke('media:clip-url', url) as Promise<ClipResult>,
  tagsGet: () => ipcRenderer.invoke('tags:get') as Promise<Record<string, string[]>>,
  tagsUpdate: (mapping: Record<string, string[]>) =>
    ipcRenderer.invoke('tags:update', mapping) as Promise<boolean>,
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
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}

export type IApi = typeof api
