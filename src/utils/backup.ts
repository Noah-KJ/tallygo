import type { ExpenseRecord, CustomCategory, ShiftSummary } from '../types/schema'
import type { OperatorAccount } from '../stores/operators'
import type { Resident } from '../stores/residents'
import type { Vendor } from '../stores/vendors'

export const BACKUP_FORMAT_VERSION = 1

/** 全量備份格式，涵蓋所有會落地的 store。操作員的密碼欄位只有 Salt+Hash，
 *  不是明碼，備份檔外流不會直接洩漏密碼，但還是建議當敏感檔案保管。 */
export interface BackupPayload {
  version: number
  exported_at: string
  categories: CustomCategory[]
  records: ExpenseRecord[]
  shiftSummaries: ShiftSummary[]
  openingFloat?: number
  operators: OperatorAccount[]
  residents: Resident[]
  vendors: Vendor[]
  settings: { orgName: string; timeSlotMinutes?: number; receiptNoDigits?: 3 | 6 }
}

export function isBackupPayload(data: unknown): data is BackupPayload {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  return (
    typeof d.version === 'number' &&
    Array.isArray(d.categories) &&
    Array.isArray(d.records) &&
    Array.isArray(d.operators) &&
    Array.isArray(d.residents) &&
    Array.isArray(d.vendors)
  )
}

/** 觸發瀏覽器下載，純用 <a download> + Blob，不需要額外的 chrome.downloads 權限 */
export function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('讀取檔案失敗'))
    reader.readAsText(file, 'utf-8')
  })
}

function csvEscape(value: string | number): string {
  const s = String(value)
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/** 收支紀錄攤平成 CSV，給 Excel/會計用，不含折扣規則/操作員細節等巢狀欄位 */
export function recordsToCsv(records: ExpenseRecord[]): string {
  const header = [
    '單號',
    '時間',
    '收支',
    '品項',
    '對象',
    '數量/時數',
    '原始金額',
    '實收實付',
    '狀態',
    '經手人',
    '備註',
  ]

  const rows = records.map((r) => {
    const partyLabel =
      r.party.type === 'RESIDENT'
        ? `${r.party.building ?? ''}${r.party.floor ?? ''}${r.party.unit ?? ''} ${r.party.name}`.trim()
        : r.party.name

    return [
      r.receipt_no,
      new Date(r.timestamp).toLocaleString('zh-TW', { hour12: false }),
      r.income ? '收入' : '支出',
      r.category_name_snapshot,
      partyLabel,
      r.count,
      r.original_amount,
      r.final_amount,
      r.status,
      r.operator.name,
      r.note ?? '',
    ]
      .map(csvEscape)
      .join(',')
  })

  // 加 BOM 避免 Excel 開啟中文亂碼
  return '﻿' + [header.join(','), ...rows].join('\n')
}
