import { defineManifest } from '@crxjs/vite-plugin'

/**
 * 用函式形式的 defineManifest，是因為 page.html（帳務紀錄/月結統計/系統設定
 * 用的獨立分頁）沒有出現在 manifest 的任何標準欄位裡（不是 side_panel、不是
 * options_page），CRXJS 在開發模式（`vite dev`）不會自動把它寫進 dist/，
 * 除非顯式宣告在 web_accessible_resources 裡讓 CRXJS 的 entry 探測邏輯發現它
 * （純粹是建置工具的限制，Chrome 執行期本身開自己的分頁不需要這個宣告）。
 *
 * 這個宣告只在開發模式（env.command === 'serve'）才加進去：正式建置
 * （`vite build`，上架用）維持原本乾淨的 manifest，不多開放 <all_urls> 讓外部
 * 網站能讀到 page.html，符合這個專案「不宣告寬鬆權限」的原則。
 */
export default defineManifest((env) => ({
  manifest_version: 3,
  name: '掌單',
  version: '0.1.0',
  description: '現場快速記帳、班別交接與熱敏印表機收據列印',
  action: {
    default_title: '掌單',
  },
  side_panel: {
    default_path: 'sidepanel.html',
  },
  background: {
    service_worker: 'src/background.ts',
    type: 'module',
  },
  permissions: ['storage', 'sidePanel'],
  icons: {
    128: 'public/icon128.png',
  },
  ...(env.command === 'serve'
    ? {
        web_accessible_resources: [
          {
            resources: ['page.html'],
            matches: ['<all_urls>'],
          },
        ],
      }
    : {}),
}))
