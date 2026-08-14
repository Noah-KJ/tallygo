/**
 * 帳務紀錄／月結統計／系統設定這三個獨立分頁的 view 名稱，Side Panel（發送端）
 * 跟 background.ts（接收端）都靠這個型別對齊，是兩邊共用的訊息契約。
 */
export type PageView = 'stats' | 'record' | 'setting'

/**
 * 從 Side Panel 請 background 開啟（或聚焦既有的）獨立分頁。
 * 實際的「查有沒有開過、開新的還是切過去」邏輯都在 background.ts，
 * 這裡只是薄薄一層 sendMessage 包裝。
 */
export function openPage(view: PageView): void {
  chrome.runtime.sendMessage({ type: 'openPage', view }).catch((error) => {
    console.error('[pageNav] openPage 失敗', error)
  })
}
