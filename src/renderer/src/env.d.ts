/// <reference types="vite/client" />

declare global {
  interface Window {
    api: {
      openVault: () => void
      openLens: () => void
      getScreenSources: () => Promise<{ id: string; name: string; display_id: string; thumbnail: string }[]>
      lensBeginAreaSelect: () => Promise<{ width: number; height: number; displayId: string } | null>
      lensEndAreaSelect: () => Promise<boolean>
      getFiles: (dir: string) => Promise<{ name: string; isDirectory: boolean; path: string; birthtimeMs: number }[]>
      editorOpenFile: (payload: { path: string; type: string }) => void
      takePendingEditorFile: () => Promise<{ path: string; type: string } | null>
      onEditorOpenFile: (cb: (payload: { path: string; type: string }) => void) => () => void
      readFile: (path: string) => Promise<string>
      writeFile: (path: string, content: string) => Promise<boolean>
      writeBuffer: (path: string, buffer: ArrayBuffer) => Promise<boolean>
      renameFile: (oldPath: string, newPath: string) => Promise<boolean>
      deleteFile: (path: string) => Promise<boolean>
      openEditor: () => void
      pomodoroGetSettings: () => Promise<any>
      pomodoroUpdateSettings: (settings: any) => Promise<boolean>
      aiGetSettings: () => Promise<any>
      aiUpdateSettings: (settings: any) => Promise<boolean>
      aiListModels: (section: 'vlm' | 'text') => Promise<string[]>
      aiVlmOCR: (filePath: string) => Promise<string>
      aiAsrTranscribe: (videoPath: string) => Promise<string>
      windowClose: () => void
      windowMinimize: () => void
      windowManualMoveStart: () => void
      windowManualMoveEnd: () => void
      windowToggleTopmost: () => Promise<boolean>
      windowIsTopmost: () => Promise<boolean>
      clipUrl: (url: string) => Promise<{ title: string; content: string; url: string }>
      tagsGet: () => Promise<Record<string, string[]>>
      tagsUpdate: (mapping: Record<string, string[]>) => Promise<boolean>
      showItemInFolder: (path: string) => Promise<void>
      importFile: (targetDir: 'Library' | 'Notes') => Promise<{ imported: number; names: string[] }>
      appGetRoot: () => Promise<string>
      appPickRoot: () => Promise<string | false>
      appSetRoot: (newRoot: string) => Promise<string>
      exportPptx: (params: { content: string; suggestedName: string }) => Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }>
      exportDocx: (params: { content: string; suggestedName: string }) => Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }>
      exportFile: (path: string) => Promise<boolean>
      aiClearKey: (section: 'vlm' | 'text') => Promise<boolean>
      aiTextChat: (messages: any[]) => Promise<string>
      windowToggleMaximize: () => void
    }
    electron: {
      process: {
        platform: string
        versions: {
          electron: string
          chrome: string
          node: string
          [key: string]: string
        }
      }
    }
  }
}

export { }
