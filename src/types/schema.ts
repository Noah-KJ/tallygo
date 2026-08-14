/**
 * 核心資料模型
 *
 * 設計原則：把「收支品項」抽象成兩種計價類別（時間類 / 數量類），
 * 讓同一套資料層與 Print Server 通訊層可以套用在不同情境（社區庶務、
 * 餐飲訂單...）上，各情境只需換一套 Category 預設值與 UI 範本。
 *
 *   - byTime  時間類：以進場/離場時間差計費（場地租借、包廂時數...）
 *   - byCount 數量類：以固定單位數量計費（品項數量、單價 * 數量）
 *   - quota   定額類：單次固定金額（代收代付、押金...）
 */

export type BillingType = 'byTime' | 'byCount' | 'quota'

/**
 * byTime 品項的計價時間單位：unit_price 是「每 1 個此單位」的價格。
 * 離場結帳時用無條件進位計費（未滿一個單位也算一個單位，跟停車場計費邏輯一樣），
 * 取代舊版「時間類品項的計費區隔」（settings.timeSlotMinutes 對齊到整點/半點的做法）。
 * 換算表與計費函式在 src/utils/timeSlot.ts。
 */
export type TimeUnit = '15min' | '30min' | '1hr' | '2hr' | '12hr' | '1day'

export type DiscountType = 'PERCENTAGE' | 'FIXED_AMOUNT'

export interface DiscountRule {
  rule_id: string
  name: string
  type: DiscountType
  /** PERCENTAGE: 0~1 的乘數；FIXED_AMOUNT: 直接扣減金額 */
  value: number
}

/** 自訂收支品項（Setting Tab 維護） */
export interface CustomCategory {
  id: string // UUID v4
  name: string
  /** true = 收費（Income），false = 支出（Expense） */
  income: boolean
  billing_type: BillingType
  /** 基本單價：byTime 為每 1 個 time_unit 的單價 / byCount 為每 1 個 unit_label 的單價 / quota 為預設金額 */
  unit_price: number
  /** 最多支援任意組折扣規則，UI 上目前規劃 2 組快捷 */
  discount_rules: DiscountRule[]
  is_active: boolean

  /** byCount 專用：計量單位名稱（自由輸入，例如「件」「人次」），開單時顯示在數量輸入框旁 */
  unit_label?: string
  /** byTime 專用：計價時間單位，決定離場結帳時無條件進位到哪個顆粒度 */
  time_unit?: TimeUnit
  /** quota 專用：是否允許開立收據當下手動輸入金額（false 或未設定時用 unit_price 當固定金額） */
  quota_manual_amount?: boolean
}

export type RecordStatus = 'activate' | 'turn_in' | 'deprecated'

export interface TimeDetails {
  booking_time?: string // ISO 8601
  check_in_time?: string
  check_out_time?: string
  duration_hours?: number
}

export type PartyType = 'VENDOR' | 'RESIDENT' | 'OTHER'

export interface Party {
  type: PartyType
  id?: string
  name: string
  /** 住戶三重選單：棟別 / 樓層 / 戶號，非住戶時可留空 */
  building?: string
  floor?: string
  unit?: string
}

export type WorkType = '正班' | '機動'
export type Shift = '日班' | '夜班'
/** 主管：全部功能（開立收據 + 設定調整/補印/作廢/月結統計/期初底金/班別交接）。店員：只能開立/列印收據。 */
export type OperatorRole = '主管' | '店員'

export interface OperatorDetail {
  work_type: WorkType
  shift: Shift
  role: OperatorRole
}

export interface Operator {
  id: string
  name: string
  detail: OperatorDetail
}

/** 庶務收支紀錄（一筆交易） */
export interface ExpenseRecord {
  id: string // UUID v4
  receipt_no: string // 6 碼 decimal 流水號
  income: boolean
  timestamp: number // epoch ms
  status: RecordStatus

  category_id: string
  category_name_snapshot: string
  billing_type: BillingType

  /** 僅 billing_type === 'byTime' 時使用 */
  time_details?: TimeDetails

  /** 計費單位數：byTime 是無條件進位後的 time_unit 個數 / byCount 是數量 / quota 固定 1 */
  count: number
  original_amount: number
  /** 使用哪一組折扣規則的 index，無折扣則為 null */
  selected_discount_index: number | null
  final_amount: number
  /** 品項當時的計量單位顯示文字快照（byCount 的 unit_label 或 byTime 的 time_unit 中文標籤），quota 沒有這個概念 */
  unit_label_snapshot?: string

  party: Party
  operator: Operator
  note?: string
}

/** 班別交接／日結摘要 */
export interface ShiftSummary {
  operator_id: string
  shift_start: number
  shift_end: number
  opening_float: number // 期初底金
  total_income: number
  total_expense: number
  cash_on_hand: number
  record_ids: string[]
}

// Print Server 的傳遞格式（PrintItem/PrintRequest）是跨插件共用的契約，
// 定義在 src/services/printItems.ts，不放在這裡——這份 schema.ts 只放
// 這個插件自己的業務資料模型。
