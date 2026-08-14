import * as XLSX from 'xlsx'

/**
 * xlsx 讀寫的最小共用層，給住戶結構/廠商名冊/收支品項與折扣三個設定畫面用。
 *
 * 安全性備註：npm 上公開的 "xlsx" 套件（SheetJS Community Edition）版本停留在
 * 有已知高風險漏洞（Prototype Pollution / ReDoS）的舊版，官方已不再透過 npm
 * 發布修補版，改成只發布在 https://cdn.sheetjs.com/。這個專案的 package.json
 * 因此把 xlsx 依賴指到 cdn.sheetjs.com 的修補版 tarball，而不是 npm registry
 * 版本——執行 `npm install` 時要能連到 cdn.sheetjs.com 才抓得到正確版本。
 */

export function exportRowsToXlsx(filename: string, sheetName: string, rows: Record<string, unknown>[]): void {
  const worksheet = XLSX.utils.json_to_sheet(rows)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)
  XLSX.writeFile(workbook, filename)
}

/** 讀第一個工作表，每一列變成一個 { 欄位名: 值 } 的物件，欄位名取自表頭 */
export async function parseXlsxFile(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) return []
  const worksheet = workbook.Sheets[firstSheetName]
  return XLSX.utils.sheet_to_json(worksheet, { defval: '' })
}

/** 匯入用的寬鬆布林解析：是/true/TRUE/1 都算 true，其餘算 false */
export function parseBoolCell(value: unknown): boolean {
  const s = String(value ?? '').trim().toLowerCase()
  return s === '是' || s === 'true' || s === '1' || s === 'yes'
}

export function boolToCell(value: boolean): string {
  return value ? '是' : '否'
}

/** 讀字串欄位，trim 過，undefined/null 當空字串 */
export function cellToString(value: unknown): string {
  return String(value ?? '').trim()
}

/** 讀數字欄位，空值或無法解析回傳 undefined */
export function cellToNumber(value: unknown): number | undefined {
  const s = cellToString(value)
  if (!s) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}
