import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.config'

// 開發模式下 CRXJS 會自動幫 Chrome extension 開熱重載
export default defineConfig({
  plugins: [vue(), crx({ manifest })],
  server: {
    // 讓 extension 開發伺服器與本機 Print Server 共存不衝突
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      input: {
        // sidepanel.html 由 manifest.config.ts 的 side_panel.default_path 帶進來，
        // page.html（帳務紀錄/月結統計/系統設定的獨立分頁）沒有出現在 manifest
        // 的任何欄位裡，CRXJS 不會自動發現它，要手動加進 rollup 的 entry
        page: 'page.html',
      },
    },
  },
})
