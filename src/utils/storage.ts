import LZString from 'lz-string'

/**
 * localStorage 壓縮存取層
 *
 * chrome.storage.local 沒有 5MB 的嚴格上限問題（quota 較寬鬆，預設 10MB，
 * 且可透過 unlimitedStorage 權限解除），但為了讓 UI 元件可以同步讀取
 * （chrome.storage 是非同步 API），這裡仍採 localStorage + lz-string
 * 壓縮，並提供 quota 超限時的錯誤處理與簡單的容量檢查。
 *
 * 注意：這層只適合放「記帳資料」這種只在 popup/options 頁面存取的內容。
 * 像 Print Server 連線設定這種需要在 background/service worker 也能讀到
 * 的設定，改用 chrome.storage.local（見 src/services/printServer.ts）。
 */

const QUOTA_WARNING_BYTES = 4.5 * 1024 * 1024 // 5MB 上限前預留緩衝

export class StorageQuotaError extends Error {
  constructor(key: string) {
    super(`localStorage 容量已滿，寫入 key="${key}" 失敗`)
    this.name = 'StorageQuotaError'
  }
}

export function saveToStorage<T>(key: string, data: T): void {
  const jsonString = JSON.stringify(data)
  const compressed = LZString.compressToUTF16(jsonString)

  const estimatedSize = getEstimatedStorageBytes() + compressed.length * 2
  if (estimatedSize > QUOTA_WARNING_BYTES) {
    console.warn(`[storage] key="${key}" 即將超過容量警戒值，建議做歷史資料歸檔`)
  }

  try {
    localStorage.setItem(key, compressed)
  } catch (err) {
    throw new StorageQuotaError(key)
  }
}

export function loadFromStorage<T>(key: string): T | null {
  const compressed = localStorage.getItem(key)
  if (!compressed) return null
  try {
    const decompressed = LZString.decompressFromUTF16(compressed)
    if (!decompressed) return null
    return JSON.parse(decompressed) as T
  } catch (err) {
    console.error(`[storage] key="${key}" 解壓縮/解析失敗`, err)
    return null
  }
}

export function removeFromStorage(key: string): void {
  localStorage.removeItem(key)
}

function getEstimatedStorageBytes(): number {
  let total = 0
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k) continue
    total += (localStorage.getItem(k)?.length ?? 0) * 2 // UTF-16 每字元 2 bytes
  }
  return total
}

/** Storage key 命名空間，避免不同模組互相覆蓋 */
export const STORAGE_KEYS = {
  categories: 'community_ops.categories',
  records: 'community_ops.records',
  operators: 'community_ops.operators',
  residents: 'community_ops.residents',
  vendors: 'community_ops.vendors',
  shiftSummaries: 'community_ops.shift_summaries',
  currentOperator: 'community_ops.current_operator',
  openingFloat: 'community_ops.opening_float',
} as const
