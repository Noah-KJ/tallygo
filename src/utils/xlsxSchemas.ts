import { v4 as uuidv4 } from 'uuid'
import type { Resident } from '../stores/residents'
import type { Vendor } from '../stores/vendors'
import type { BillingType, CustomCategory, DiscountRule, DiscountType, TimeUnit } from '../types/schema'
import { boolToCell, cellToNumber, cellToString, parseBoolCell } from './xlsxIO'
import { TIME_UNIT_OPTIONS } from './timeSlot'

export interface ImportResult<T> {
  valid: T[]
  errors: string[]
}

/* ============================== 住戶結構 ============================== */

export function residentsToRows(residents: Resident[]): Record<string, unknown>[] {
  return residents.map((r) => ({ 棟別: r.building, 樓層: r.floor, 戶號: r.unit, 姓名: r.name }))
}

export function rowsToResidents(rows: Record<string, unknown>[]): ImportResult<Omit<Resident, 'id'>> {
  const valid: Array<Omit<Resident, 'id'>> = []
  const errors: string[] = []
  rows.forEach((row, i) => {
    const building = cellToString(row['棟別'])
    const floor = cellToString(row['樓層'])
    const unit = cellToString(row['戶號'])
    const name = cellToString(row['姓名'])
    if (!building || !floor || !unit || !name) {
      errors.push(`第 ${i + 2} 列缺少必填欄位（棟別/樓層/戶號/姓名）`)
      return
    }
    valid.push({ building, floor, unit, name })
  })
  return { valid, errors }
}

/* ============================ 廠商/外賓名冊 ============================ */

export function vendorsToRows(vendors: Vendor[]): Record<string, unknown>[] {
  return vendors.map((v) => ({
    名稱: v.name,
    聯絡方式: v.contact ?? '',
    備註: v.note ?? '',
    啟用中: boolToCell(v.is_active),
  }))
}

export function rowsToVendors(rows: Record<string, unknown>[]): ImportResult<Omit<Vendor, 'id'>> {
  const valid: Array<Omit<Vendor, 'id'>> = []
  const errors: string[] = []
  rows.forEach((row, i) => {
    const name = cellToString(row['名稱'])
    if (!name) {
      errors.push(`第 ${i + 2} 列缺少必填欄位（名稱）`)
      return
    }
    valid.push({
      name,
      contact: cellToString(row['聯絡方式']) || undefined,
      note: cellToString(row['備註']) || undefined,
      is_active: row['啟用中'] === undefined || row['啟用中'] === '' ? true : parseBoolCell(row['啟用中']),
    })
  })
  return { valid, errors }
}

/* ========================== 收支品項與折扣 ========================== */

const BILLING_TYPE_LABELS: Record<BillingType, string> = {
  byTime: '時間類',
  byCount: '數量類',
  quota: '定額類',
}
const BILLING_TYPE_FROM_LABEL = new Map(
  Object.entries(BILLING_TYPE_LABELS).map(([type, label]) => [label, type as BillingType]),
)

const DISCOUNT_TYPE_LABELS: Record<DiscountType, string> = {
  PERCENTAGE: '折扣',
  FIXED_AMOUNT: '折抵金額',
}
const DISCOUNT_TYPE_FROM_LABEL = new Map(
  Object.entries(DISCOUNT_TYPE_LABELS).map(([type, label]) => [label, type as DiscountType]),
)

const TIME_UNIT_LABEL_MAP = new Map(TIME_UNIT_OPTIONS.map((o) => [o.value, o.label]))
const TIME_UNIT_FROM_LABEL = new Map(TIME_UNIT_OPTIONS.map((o) => [o.label, o.value]))

const DISCOUNT_SLOTS = 3

function discountValueToCell(rule: DiscountRule): number {
  // PERCENTAGE 內部存 0~1 的乘數，表格上顯示成「幾折」比較符合現場習慣（0.9 -> 9）
  return rule.type === 'PERCENTAGE' ? Math.round(rule.value * 10 * 100) / 100 : rule.value
}

function discountValueFromCell(type: DiscountType, cellValue: number): number {
  return type === 'PERCENTAGE' ? cellValue / 10 : cellValue
}

export function categoriesToRows(categories: CustomCategory[]): Record<string, unknown>[] {
  return categories.map((c) => {
    const row: Record<string, unknown> = {
      品項名稱: c.name,
      收支別: c.income ? '收入' : '支出',
      計價類別: BILLING_TYPE_LABELS[c.billing_type],
      計量單位: c.billing_type === 'byCount' ? (c.unit_label ?? '') : '',
      時間單位: c.billing_type === 'byTime' ? (TIME_UNIT_LABEL_MAP.get(c.time_unit ?? '30min') ?? '') : '',
      '單價/預設金額': c.unit_price,
      定額開單時可調整金額: c.billing_type === 'quota' ? boolToCell(!!c.quota_manual_amount) : '',
      啟用中: boolToCell(c.is_active),
    }
    for (let i = 0; i < DISCOUNT_SLOTS; i++) {
      const rule = c.discount_rules[i]
      row[`折扣${i + 1}名稱`] = rule?.name ?? ''
      row[`折扣${i + 1}類型`] = rule ? DISCOUNT_TYPE_LABELS[rule.type] : ''
      row[`折扣${i + 1}數值`] = rule ? discountValueToCell(rule) : ''
    }
    return row
  })
}

export interface CategoryImportRow {
  name: string
  income: boolean
  billing_type: BillingType
  unit_price: number
  discount_rules: DiscountRule[]
  is_active: boolean
  unit_label?: string
  time_unit?: TimeUnit
  quota_manual_amount?: boolean
}

export function rowsToCategories(rows: Record<string, unknown>[]): ImportResult<CategoryImportRow> {
  const valid: CategoryImportRow[] = []
  const errors: string[] = []

  rows.forEach((row, i) => {
    const rowNo = i + 2
    const name = cellToString(row['品項名稱'])
    if (!name) {
      errors.push(`第 ${rowNo} 列缺少品項名稱`)
      return
    }

    const incomeLabel = cellToString(row['收支別'])
    if (incomeLabel !== '收入' && incomeLabel !== '支出') {
      errors.push(`第 ${rowNo} 列「收支別」要填「收入」或「支出」`)
      return
    }

    const billingLabel = cellToString(row['計價類別'])
    const billing_type = BILLING_TYPE_FROM_LABEL.get(billingLabel)
    if (!billing_type) {
      errors.push(`第 ${rowNo} 列「計價類別」無法辨識（要填「時間類」/「數量類」/「定額類」），目前是「${billingLabel}」`)
      return
    }

    const unit_price = cellToNumber(row['單價/預設金額'])
    if (unit_price === undefined) {
      errors.push(`第 ${rowNo} 列「單價/預設金額」不是有效數字`)
      return
    }

    let unit_label: string | undefined
    let time_unit: TimeUnit | undefined
    if (billing_type === 'byCount') {
      unit_label = cellToString(row['計量單位']) || undefined
    } else if (billing_type === 'byTime') {
      const timeUnitLabelCell = cellToString(row['時間單位'])
      time_unit = TIME_UNIT_FROM_LABEL.get(timeUnitLabelCell)
      if (!time_unit) {
        errors.push(`第 ${rowNo} 列「時間單位」無法辨識（要填 15分鐘/30分鐘/1小時/2小時/12小時/1天 其中一種）`)
        return
      }
    }

    const discount_rules: DiscountRule[] = []
    for (let slot = 0; slot < DISCOUNT_SLOTS; slot++) {
      const ruleName = cellToString(row[`折扣${slot + 1}名稱`])
      if (!ruleName) continue
      const typeLabel = cellToString(row[`折扣${slot + 1}類型`])
      const type = DISCOUNT_TYPE_FROM_LABEL.get(typeLabel)
      if (!type) {
        errors.push(`第 ${rowNo} 列「折扣${slot + 1}類型」無法辨識（要填「折扣」或「折抵金額」）`)
        return
      }
      const cellValue = cellToNumber(row[`折扣${slot + 1}數值`])
      if (cellValue === undefined) {
        errors.push(`第 ${rowNo} 列「折扣${slot + 1}數值」不是有效數字`)
        return
      }
      discount_rules.push({
        rule_id: uuidv4(),
        name: ruleName,
        type,
        value: discountValueFromCell(type, cellValue),
      })
    }

    valid.push({
      name,
      income: incomeLabel === '收入',
      billing_type,
      unit_price,
      discount_rules,
      is_active: row['啟用中'] === undefined || row['啟用中'] === '' ? true : parseBoolCell(row['啟用中']),
      unit_label,
      time_unit,
      quota_manual_amount: billing_type === 'quota' ? parseBoolCell(row['定額開單時可調整金額']) : undefined,
    })
  })

  return { valid, errors }
}
