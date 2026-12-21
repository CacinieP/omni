import { IApi } from './index'

declare global {
  interface Window {
    api: IApi
  }
}
