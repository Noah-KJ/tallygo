import type { ExpenseRecord, ShiftSummary } from '../types/schema'

/**
 * 共用 Print Server（Go 寫的，其他插件也在用）的傳遞格式。
 * 這裡的型別對應 main.go 的 PrintItem / PrintRequest，是共用契約，
 * 不屬於這個插件自己的資料模型（那些在 types/schema.ts），改動要跟
 * 維護 Print Server 的人對過，不能只改這邊。
 */

export type PrintFormat = 'qrcode' | 'barcode' | 'text' | 'value'
export type PrintSize = 'tiny' | 'small' | 'medium' | 'large' | 'huge'
export type PrintAlign = 'left' | 'right' | 'center' | 'justify'

/** 預設 dtype：伺服器會自動展開成對應的 format/size/align，不用自己填 */
export type PrintPreset = 'qrcode' | 'barcode' | 'date' | 'label' | 'amount' | 'note'

export interface PresetPrintItem {
  dtype: PrintPreset
  val: string
}

export interface CustomPrintItem {
  dtype: 'custom'
  val: string
  format: PrintFormat
  size: PrintSize
  align: PrintAlign
}

export type PrintItem = PresetPrintItem | CustomPrintItem

export interface PrintRequest {
  id: string
  items: PrintItem[]
  watermark?: boolean
}

/** 手動觸發的列印（補印/測試連線）用這個 id：伺服器對它不查重也不記錄 */
export const MANUAL_PRINT_ID = 'dummy_id'

function label(val: string): PrintItem {
  return { dtype: 'label', val }
}
function note(val: string): PrintItem {
  return { dtype: 'note', val }
}
function amount(val: string): PrintItem {
  return { dtype: 'amount', val }
}
function date(val: string): PrintItem {
  return { dtype: 'date', val }
}
/** 一般文字行（單號/對象/品項這類「標籤：內容」的敘述行），伺服器沒有現成 preset，用 custom */
function line(val: string): PrintItem {
  return { dtype: 'custom', val, format: 'text', size: 'medium', align: 'left' }
}
function centerSmall(val: string): PrintItem {
  return { dtype: 'custom', val, format: 'text', size: 'small', align: 'center' }
}

function partyLabel(record: ExpenseRecord): string {
  const p = record.party
  if (p.type === 'RESIDENT') return `${p.building ?? ''}${p.floor ?? ''}${p.unit ?? ''} ${p.name}`.trim()
  return p.name
}

function billingSummaryLines(record: ExpenseRecord): PrintItem[] {
  if (record.billing_type === 'byTime' && record.time_details) {
    const { check_in_time, check_out_time, duration_hours } = record.time_details
    const unitLabel = record.unit_label_snapshot ?? '單位'
    return [
      line(`進場：${check_in_time ?? '-'}`),
      line(`離場：${check_out_time ?? '-'}`),
      line(`實際使用：${duration_hours != null ? duration_hours.toFixed(1) : '-'} 小時`),
      line(`計費：${record.count} 個 ${unitLabel}`),
    ]
  }
  if (record.billing_type === 'byCount') {
    const unitLabel = record.unit_label_snapshot ?? ''
    return [line(`數量：${record.count}${unitLabel}`)]
  }
  return []
}

/**
 * 把一筆收支紀錄組成收據的 PrintRequest，一份 copy 就是一個獨立的
 * PrintRequest（server 沒有「一次印多張、中間切紙」的概念，一個 request
 * 對應一張實體單據），所以雙聯收據會回傳 2 個 PrintRequest。
 *
 * idMode 'auto'：id 帶 record.id + copy 索引，24 小時內重送會被伺服器去重
 *（避免網路重試/手滑連點造成重複印）。
 * idMode 'manual'：id 固定用 dummy_id，用在「補印」這種使用者主動要求
 * 再印一次的情境，伺服器對這個 id 不查重、也不會擋。
 */
export function buildReceiptRequests(
  orgName: string,
  copies: Array<'業主收執聯' | '社區備查聯'>,
  record: ExpenseRecord,
  options: { idMode?: 'auto' | 'manual'; watermark?: boolean } = {},
): PrintRequest[] {
  const idMode = options.idMode ?? 'auto'
  const partyText = partyLabel(record)

  return copies.map((copyLabel, index) => {
    const items: PrintItem[] = [
      label(orgName),
      centerSmall(record.income ? '收據' : '支出單'),
      centerSmall(`【${copyLabel}】`),
      line(`單號：${record.receipt_no}`),
      date(new Date(record.timestamp).toLocaleString('zh-TW', { hour12: false })),
      line(`對象：${partyText}`),
      line(`項目：${record.category_name_snapshot}`),
      ...billingSummaryLines(record),
      amount(`原始金額：$${record.original_amount}`),
      amount(`實收/實付：$${record.final_amount}`),
      line(`經手：${record.operator.name}`),
      note('社區防偽章：______________'),
    ]
    if (record.note) items.push(note(`備註：${record.note}`))

    return {
      id: idMode === 'manual' ? MANUAL_PRINT_ID : `${record.id}__copy${index}`,
      items,
      watermark: options.watermark ?? false,
    }
  })
}

export function buildShiftHandoverRequest(
  orgName: string,
  summary: ShiftSummary,
  operatorName: string,
  options: { idMode?: 'auto' | 'manual'; watermark?: boolean } = {},
): PrintRequest {
  const idMode = options.idMode ?? 'auto'

  const items: PrintItem[] = [
    label(orgName),
    centerSmall('班別交接存根'),
    line(`交班人：${operatorName}`),
    date(new Date(summary.shift_start).toLocaleString('zh-TW', { hour12: false })),
    date(new Date(summary.shift_end).toLocaleString('zh-TW', { hour12: false })),
    line(`單據筆數：${summary.record_ids.length} 筆`),
    amount(`期初底金：$${summary.opening_float}`),
    amount(`本班收入：$${summary.total_income}`),
    amount(`本班支出：$${summary.total_expense}`),
    amount(`應繳現金：$${summary.cash_on_hand}`),
    note('交班簽名：______________'),
    note('接班簽名：______________'),
  ]

  return {
    id: idMode === 'manual' ? MANUAL_PRINT_ID : `shift__${summary.operator_id}__${summary.shift_end}`,
    items,
    watermark: options.watermark ?? false,
  }
}
