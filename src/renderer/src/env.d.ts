/// <reference types="vite/client" />

// The renderer API surface is declared ONCE in src/preload/index.ts (IApi).
// This file only wires it into the DOM globals — no parallel declarations that
// can drift (the old duplicate had wrong importFile/export signatures).
import type { ElectronAPI } from '@electron-toolkit/preload'
import type { IApi } from '../../preload/index'

declare global {
  interface Window {
    electron: ElectronAPI
    api: IApi
  }
}

export {}
