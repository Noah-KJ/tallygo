import type { PageView } from './services/pageNav'

/**
 * 點擴充功能圖示直接開 Side Panel（而不是彈出小 popup）。
 * Side Panel 現在只留給「開立收據」，畫面小、但操作最頻繁，適合常駐在旁邊。
 */
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => {
  console.error('[background] setPanelBehavior 失敗', error)
})

const PAGE_PATH = 'page.html'

/**
 * 帳務紀錄／月結統計／系統設定改成獨立分頁（page.html?view=xxx），畫面比側邊欄
 * 舒服很多。這裡負責「開啟或聚焦」：每個 view 在整個瀏覽器裡同時只允許存在
 * 一個分頁（避免同一份資料被兩個分頁同時開著寫，storage 互相蓋來蓋去），
 * 重複點擊側邊欄的按鈕會直接跳轉過去，不會一直生出新分頁。
 *
 * 這裡用兩層機制確保「最多一個分頁」：
 * 1. viewTabIds：service worker 記憶體裡直接記住每個 view 對應的 tabId，
 *    這是最準的來源，不用每次都去猜/解析網址。
 * 2. inFlight：同一個 view 如果正在開分頁的路上（chrome.tabs.create 的
 *    Promise 還沒 resolve），第二次呼叫直接等同一個 Promise，不會因為連點
 *    兩下、或兩個地方同時觸發，而在還沒建立完 tab 之前就各自查到「還沒有」
 *    然後兩邊都各自新開一個分頁（race condition）。
 *
 * MV3 service worker 閒置會被系統回收，回收後 viewTabIds 會重置，所以另外
 * 保留 chrome.tabs.query 當保險：找不到記憶體記錄時，用網址比對掃一次現有分頁，
 * 找得到就重新記住 tabId，找不到才真的新開。
 *
 * 查詢自己的擴充功能分頁（chrome-extension://<self>/...）不需要 "tabs"
 * 這個 manifest 權限——Chrome 對擴充功能自己的頁面本來就完全可見，這條規則
 * 只限制查詢「別人的」分頁網址，跟這個專案「不宣告寬鬆權限」的原則不衝突。
 */
const viewTabIds = new Map<PageView, number>()
const inFlight = new Map<PageView, Promise<void>>()

async function focusTab(tabId: number, windowId?: number): Promise<void> {
  await chrome.tabs.update(tabId, { active: true })
  if (windowId != null) {
    await chrome.windows.update(windowId, { focused: true })
  }
}

async function openOrFocusPageInner(view: PageView): Promise<void> {
  const trackedId = viewTabIds.get(view)
  if (trackedId != null) {
    try {
      const tab = await chrome.tabs.get(trackedId)
      if (tab?.id != null) {
        await focusTab(tab.id, tab.windowId)
        return
      }
    } catch {
      viewTabIds.delete(view) // 分頁已經被關掉了，記錄跟著清掉
    }
  }

  // 保險：service worker 剛被喚醒、記憶體是空的，掃一次現有分頁避免重複開
  const basePattern = chrome.runtime.getURL(PAGE_PATH) + '*'
  const candidates = await chrome.tabs.query({ url: basePattern })
  const existing = candidates.find((tab) => tab.url?.includes(`view=${view}`))
  if (existing?.id != null) {
    viewTabIds.set(view, existing.id)
    await focusTab(existing.id, existing.windowId)
    return
  }

  const created = await chrome.tabs.create({ url: chrome.runtime.getURL(`${PAGE_PATH}?view=${view}`) })
  if (created.id != null) {
    viewTabIds.set(view, created.id)
  }
}

async function openOrFocusPage(view: PageView): Promise<void> {
  const existing = inFlight.get(view)
  if (existing) return existing

  const promise = openOrFocusPageInner(view).finally(() => {
    inFlight.delete(view)
  })
  inFlight.set(view, promise)
  return promise
}

chrome.tabs.onRemoved.addListener((closedTabId) => {
  for (const [view, tabId] of viewTabIds) {
    if (tabId === closedTabId) {
      viewTabIds.delete(view)
      break
    }
  }
})

interface OpenPageMessage {
  type: 'openPage'
  view: PageView
}

function isOpenPageMessage(message: unknown): message is OpenPageMessage {
  if (!message || typeof message !== 'object') return false
  const m = message as Record<string, unknown>
  return m.type === 'openPage' && (m.view === 'stats' || m.view === 'record' || m.view === 'setting')
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isOpenPageMessage(message)) return undefined

  openOrFocusPage(message.view)
    .then(() => sendResponse({ ok: true }))
    .catch((error) => {
      console.error('[background] openOrFocusPage 失敗', error)
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) })
    })

  return true // 非同步回應，保持 sendResponse 通道開著
})
