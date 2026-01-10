import { ElectronAPI } from '@electron-toolkit/preload'

import { IApi } from './index'

declare global {
  interface Window {
    electron: ElectronAPI
    api: IApi & {
      windowToggleTopmost: () => Promise<boolean>
      windowToggleMaximize: () => void
      clipUrl: (url: string) => Promise<{ title: string; content: string; url: string }>
      showItemInFolder: (path: string) => Promise<void>
      importFile: (targetDir: 'Library' | 'Notes') => Promise<boolean>
      tagsGet: () => Promise<Record<string, string[]>>
      tagsUpdate: (mapping: Record<string, string[]>) => Promise<boolean>
      appGetRoot: () => Promise<string>
      appPickRoot: () => Promise<string | false>
      exportPptx: (params: { content: string; path: string; useAi: boolean }) => Promise<{ success: boolean; path?: string; error?: string }>
      exportDocx: (params: { content: string; path: string }) => Promise<{ success: boolean; path?: string; error?: string }>
      exportFile: (path: string) => Promise<boolean>
      aiSummarize: (text: string) => Promise<string>
    }
  }
}
