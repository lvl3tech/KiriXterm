/// <reference types="vite/client" />
import type { KiriApi } from '@shared/types'

declare global {
  interface Window {
    kiri: KiriApi
  }
}
export {}
