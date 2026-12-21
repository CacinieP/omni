/// <reference types="vite/client" />

// The renderer API surface is declared ONCE in src/preload/index.ts (IApi).
// This file only wires it into the DOM globals — no parallel declarations that
// can drift.
import type { IApi } from '../../preload/index'

declare global {
  interface Window {
    api: IApi
  }
}

export {}
