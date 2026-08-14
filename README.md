# 掌單 — 社區庶務收支插件

Chrome Extension，Vue 3 + Vite + Pinia + CRXJS + Naive UI，卡布奇諾色系主題（`src/theme/cappuccino.ts`）。

畫面分兩種：Side Panel 只留給「開立收據」（現場最頻繁的操作，畫面小但常駐在旁邊），帳務紀錄／月結統計／系統設定改成三個獨立的瀏覽器分頁（實測後發現全塞進 Side Panel 太擠）。UI 元件用 Naive UI 打底，透過 `theme-overrides` 套用卡布奇諾配色，不用手刻表單/表格/下拉選單等元件。

### Side Panel vs 獨立分頁

- 點擴充功能圖示直接開 Side Panel（`src/background.ts` 設定 `chrome.sidePanel.setPanelBehavior`），裡面只有「開立收據」（`src/sidepanel/App.vue` + `src/views/MainView.vue`）跟頂部的三個導覽按鈕（月結統計/帳務紀錄/系統設定）。
- 按導覽按鈕不會在 Side Panel 裡切畫面，而是 `src/services/pageNav.ts` 送一個 `{type:'openPage', view}` 訊息給 background，由 `src/background.ts` 決定「開新分頁」還是「切到已經開著的那個分頁」——同一個 view（帳務紀錄/月結統計/系統設定）同時只會存在一個分頁，不會越點越多分頁。這個查詢/聚焦邏輯用 `chrome.tabs.query`/`chrome.tabs.update`/`chrome.windows.update`，查詢的是擴充功能自己的 `page.html` 分頁，不需要宣告 `"tabs"` 權限（Chrome 對擴充功能自己的頁面本來就完全可見，這條規則只限制查詢「別人的」分頁網址）。
- 三個獨立分頁共用同一個殼 `src/page/App.vue`，讀網址參數 `page.html?view=stats|record|setting` 決定要渲染 `StatsView`/`RecordView`/`SettingView` 哪一個，分頁標題也會跟著換（`document.title`）。
- `page.html` 不是 manifest 標準欄位（不是 side_panel/options_page），要讓 CRXJS 發現它：`vite.config.ts` 用 `build.rollupOptions.input` 手動把它加進打包 entry（正式建置這樣就夠了），但開發模式（`npm run dev`）下 CRXJS 只會把manifest「探測」到的 HTML 頁面即時寫進 `dist/`，光加 rollupOptions.input 沒用——所以 `manifest.config.ts`（用 `defineManifest()` 寫，取代原本的靜態 `manifest.json`）只在 `env.command === 'serve'`（也就是 `npm run dev`）時多宣告一個只含 `page.html` 的 `web_accessible_resources`，讓 CRXJS 認得它、正常寫進 `dist/`；正式建置（`npm run build`）不會加這個欄位，維持乾淨的 manifest，不多開放 `<all_urls>` 給外部網站讀取 `page.html`。

## 架構

```
[Chrome Extension UI]
       │
       ├──> chrome.storage / localStorage (lz-string 壓縮)
       │
       └──> PrintServerClient ──POST /print──> [共用 Print Server（Go，別的專案）:5001]
                                                        │
                                                 [熱敏印表機]
```

**Print Server 不是這個專案的一部分**，是跨插件共用的基礎設施，用 Go 寫的，獨立部署、獨立維護，這個 repo 裡完全沒有它的原始碼。extension 這邊只是個乖乖牌 client：組出 `PrintItem`/`PrintRequest` JSON，POST 給 `/print`。

Print Server 的傳遞格式（跟寫 Go 的人對過，不能單方面改）：

```ts
type PrintFormat = 'qrcode' | 'barcode' | 'text' | 'value'
type PrintSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge'
type PrintAlign = 'left' | 'right' | 'center' | 'justify'

// dtype 是預設值（qrcode/barcode/date/label/amount/note）會自動展開成對應的
// format/size/align；dtype="custom" 才要自己填 format/size/align，伺服器嚴格
// 驗證，不合規直接拒絕，不會硬印出不確定的結果
interface PrintItem {
  dtype: 'qrcode' | 'barcode' | 'date' | 'label' | 'amount' | 'note' | 'custom'
  val: string
  format?: PrintFormat // dtype="custom" 才需要
  size?: PrintSize      // format="text"/"value" 才需要
  align?: PrintAlign    // format="text"/"value" 才需要
}

interface PrintRequest {
  id: string          // 24 小時內同 id 重送會被伺服器判定重複、不重印；id="dummy_id" 例外，不查重也不記錄
  items: PrintItem[]
  watermark?: boolean
}
```

一個 `PrintRequest` = 一張實體單據（伺服器沒有「一次印多張中間切紙」的概念），所以雙聯收據會送 **2 個** `PrintRequest`（各自的 `id` 帶 `${record.id}__copy0` / `__copy1` 避免互相被當重複擋掉）。

`id="dummy_id"` 是刻意設計給「使用者主動觸發、不該被查重機制擋住」的情境用的，這裡用在兩個地方：
- 系統設定裡「確認連線」按鈕（送一個 `items: []` 的空請求測連不連得到）
- 帳務紀錄的「補印」按鈕

相關檔案：

- `src/services/printItems.ts` — `PrintItem`/`PrintRequest` 型別 + `buildReceiptRequests()` / `buildShiftHandoverRequest()` 組裝器
- `src/services/printServer.ts` — 純 REST client，`print()` / `printAll()` / `checkHealth()`（用 dummy_id 空請求測連線），設定存 `chrome.storage.local`
- `src/components/PrintServerSetup.vue` — 系統設定裡的連線設定 UI

## Print Server 連線授權（key + CORS，不宣告 host_permissions）

`manifest.config.ts` 完全不宣告 `host_permissions` / `optional_host_permissions`（廣泛 host permission 會拖慢 Chrome Web Store 審核，24 小時自動核准 vs 三週人工審核的差距）。改成純 CORS：Print Server 那邊維護一份 `allowed_origins.txt`（跟這個 repo 分開放，在 Print Server 的部署目錄），一行一個允許連線的擴充功能 ID，只有清單裡的 `chrome-extension://<id>` origin 能通過 CORS 檢查。extension 端就是正常呼叫 `fetch()`，不用 `chrome.permissions.request()`、沒有原生授權提示。

`manifest.config.ts` 目前沒有 `key` 欄位——開發階段 unpacked 擴充功能的 ID 是根據資料夾絕對路徑算出來的固定值，同一台電腦、同一個路徑重載多次不會變，但**整個資料夾搬到別的路徑就會變**（這個專案已經因為搬資料夾重生過一次，要小心）。上架 Chrome Web Store 後再回來補 `key` 欄位鎖定正式 ID，屆時把正式 ID 也加進 Print Server 那邊的 `allowed_origins.txt`。

系統設定裡的「Print Server 網址」輸入框不是在做授權，只是設定 + 連線驗證：按確認會送一個 `dummy_id` 空請求驗證連得到，成功才存進 `chrome.storage.local` 並隱藏輸入框；每次重開側邊欄都會重新驗證一次，連不到會自動退回輸入畫面並提示可能原因（伺服器沒開 / 位址錯 / ID 還沒加進 allowed_origins.txt）。

## 已完成的模組

- `src/types/schema.ts` — 核心資料模型：品項 `CustomCategory`、折扣規則 `DiscountRule`、收支紀錄 `ExpenseRecord`，計價類別抽象為 `byTime`（時間類）/ `byCount`（數量類）/ `quota`（定額類）
- `src/utils/storage.ts` — lz-string 壓縮的 localStorage 存取層 + 容量警戒
- `src/utils/receiptNumber.ts` — 流水號循環生成
- `src/utils/crypto.ts` — Web Crypto Salt+SHA-256，操作員切換密碼驗證
- `src/utils/timeSlot.ts` — 時間區隔對齊，預約/進場/離場時間都靠這個避免出現不自然的小數時數
- `src/utils/backup.ts` — 全量 JSON 備份 + 收支紀錄 CSV 匯出
- `src/services/printItems.ts` / `printServer.ts` — 見上面「架構」章節
- `src/stores/categories.ts` — 品項與折扣規則 CRUD（Pinia）
- `src/stores/records.ts` — 記帳核心：建立紀錄、直接進場/預約/報到入場/離場計費、班別交接（turnInShift）、櫃內現金計算，時間都對齊 `settings.timeSlotMinutes` 的區隔
- `src/stores/operators.ts` — 保全/秘書帳號：新增/停用/改密碼，密碼用 Salt+Hash 存，`switchOperator(id, password)` 驗證通過才切換當前操作員；`currentOperatorId` 只存在 session 記憶體，側邊欄關掉重開一律要重新驗證
- `src/stores/residents.ts` — 住戶三階連動（棟/樓/戶 -> 姓名）
- `src/stores/vendors.ts` — 廠商/外賓名冊
- `src/stores/settings.ts` — 社區名稱、時間區隔等全域設定

### GUI

- `src/theme/cappuccino.ts` — 卡布奇諾色票 + 延伸語意色（收入焦糖金、支出深咖啡、單據狀態深咖啡/拿鐵/洗淡米色三階、錯誤赤陶色）+ Naive UI `GlobalThemeOverrides`
- `src/sidepanel/App.vue` — Side Panel 殼：頂部標題 + 操作員切換 + 三個導覽按鈕（月結統計/帳務紀錄/系統設定，按了開獨立分頁）+ 「開立收據」（`MainView`）
- `src/sidepanel/components/OperatorSwitcher.vue` — 切換操作員彈窗
- `src/sidepanel/components/PartySelector.vue` — 對象選擇（住戶三階連動 / 廠商下拉 / 其他自由輸入）
- `src/sidepanel/components/ResourceCard.vue` — 一個 byTime 品項（車位/按摩椅/跑步機...這類實體資源）一張卡片，空閒/已預約/使用中三態，對應預約、報到入場、直接入場、離場結帳、取消預約
- `src/views/MainView.vue` — 開立收據：計時資源卡片網格（ResourceCard）+ 數量/定額品項的快速開單控台
- `src/page/App.vue` — 獨立分頁的共用殼，讀 `?view=` 決定渲染哪個 view，見上面「Side Panel vs 獨立分頁」
- `src/views/RecordView.vue` — 帳務紀錄分頁：即時櫃內金額（含期初底金設定彈窗）、單據列表（狀態篩選、單號/對象關鍵字搜尋、日期區間篩選、補印、作廢）、班別交接（結算 + 列印交接存根）
- `src/views/StatsView.vue` — 月結統計分頁：選月份，彙總該月非作廢紀錄的收入/支出/淨額，依「品項」與「對象」兩個維度分表呈現
- `src/views/SettingView.vue` — 系統設定分頁：手風琴收合子區塊（基本設定/Print Server/流水號位數、品項與折扣、住戶結構、廠商名冊、操作員帳號、資料備份），子區塊元件都在 `src/sidepanel/components/`

已用 `vue-tsc --noEmit` 驗證通過型別檢查，也實際跑過 `vite build` 確認 Side Panel + 獨立分頁 + background service worker 能正常打包出 `dist/`。

## 尚未實作

- 上架 Chrome Web Store 後，回來幫 `manifest.config.ts` 補 `key` 欄位鎖定正式 extension ID
- 實體印表機的真人測試（目前只驗證過 JSON 組裝邏輯，Print Server 本身收到請求後也還沒真的接印表機，只有 log 代替）
- Chrome 裡實際點過一輪的 runtime 測試（目前只有 typecheck + build 驗證過，UI 互動細節還沒人眼看過）

## 開發環境設定

```bash
npm install
npm run dev        # CRXJS 開發模式，載入 dist/ 到 chrome://extensions
```

第一次測試流程：

1. `npm run dev` 後去 `chrome://extensions` 開發人員模式，「載入未封裝項目」指到 `dist/`，記下卡片上顯示的擴充功能 ID
2. 把這個 ID 加一行到 Print Server 那邊的 `allowed_origins.txt`（不在這個 repo 裡，在 Print Server 的部署目錄）
3. 啟動 Print Server（Go 專案，預設監聽 `:5001`）
4. 點瀏覽器工具列的擴充功能圖示，會直接開啟 Side Panel（不是彈出小 popup）
5. 在 Side Panel 點「系統設定」按鈕開獨立分頁，展開「基本設定 / Print Server」，填社區名稱跟 Print Server 網址（預設建議 `http://localhost:5001`）按確認——這時才會真的送 `dummy_id` 請求驗證連得到，成功就存起來、隱藏輸入框
6. 在同一個「系統設定」分頁新增至少一個操作員、一個收支品項，才能回到 Side Panel 開始「開立收據」測試
