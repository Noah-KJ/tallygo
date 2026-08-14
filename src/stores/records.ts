import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import type { CustomCategory, ExpenseRecord, Operator, Party, ShiftSummary, TimeDetails } from '../types/schema'
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage'
import { nextReceiptNoFromRecords } from '../utils/receiptNumber'
import { useCategoryStore, applyDiscount } from './categories'
import { useSettingsStore } from './settings'
import { billableUnits, actualElapsedHours, timeUnitLabel } from '../utils/timeSlot'

export interface RecordState {
  records: ExpenseRecord[]
  shiftSummaries: ShiftSummary[]
  openingFloat: number // 期初底金
}

interface CreateRecordInput {
  categoryId: string
  count: number
  selectedDiscountIndex: number | null
  party: Party
  operator: Operator
  note?: string
  timeDetails?: TimeDetails
  /** quota 品項若開啟 quota_manual_amount，開單時直接帶入的金額，取代 unit_price*count 的計算 */
  overrideAmount?: number
}

interface CheckInInput {
  categoryId: string
  party: Party
  operator: Operator
  note?: string
}

interface ReserveInput {
  categoryId: string
  bookingTime: Date
  party: Party
  operator: Operator
  note?: string
}

/** 品項當下的計量單位顯示文字快照，quota 沒有這個概念 */
function unitLabelSnapshotOf(category: CustomCategory): string | undefined {
  if (category.billing_type === 'byCount') return category.unit_label || undefined
  if (category.billing_type === 'byTime' && category.time_unit) return timeUnitLabel(category.time_unit)
  return undefined
}

export const useRecordStore = defineStore('records', {
  state: (): RecordState => ({
    records: loadFromStorage<ExpenseRecord[]>(STORAGE_KEYS.records) ?? [],
    shiftSummaries: loadFromStorage<ShiftSummary[]>(STORAGE_KEYS.shiftSummaries) ?? [],
    openingFloat: loadFromStorage<number>(STORAGE_KEYS.openingFloat) ?? 0,
  }),

  getters: {
    activeRecords: (state) => state.records.filter((r) => r.status === 'activate'),

    cashOnHand(state): number {
      const active = state.records.filter((r) => r.status === 'activate')
      const income = active.filter((r) => r.income).reduce((sum, r) => sum + r.final_amount, 0)
      const expense = active.filter((r) => !r.income).reduce((sum, r) => sum + r.final_amount, 0)
      return state.openingFloat + income - expense
    },

    /** 已進場、尚未離場（不分品項，保留給其他地方用） */
    inProgressTimeRecords: (state) =>
      state.records.filter(
        (r) =>
          r.status === 'activate' &&
          r.billing_type === 'byTime' &&
          r.time_details?.check_in_time &&
          !r.time_details?.check_out_time,
      ),

    /** 某個 byTime 品項目前使用中的那一筆（一個資源同時最多一筆） */
    inProgressRecordByCategory:
      (state) =>
      (categoryId: string): ExpenseRecord | undefined =>
        state.records.find(
          (r) =>
            r.status === 'activate' &&
            r.category_id === categoryId &&
            r.time_details?.check_in_time &&
            !r.time_details?.check_out_time,
        ),

    /** 某個 byTime 品項目前待報到的預約（一個資源同時最多一筆待報到） */
    reservationRecordByCategory:
      (state) =>
      (categoryId: string): ExpenseRecord | undefined =>
        state.records.find(
          (r) =>
            r.status === 'activate' &&
            r.category_id === categoryId &&
            r.time_details?.booking_time &&
            !r.time_details?.check_in_time,
        ),
  },

  actions: {
    persist() {
      saveToStorage(STORAGE_KEYS.records, this.records)
    },

    persistShiftSummaries() {
      saveToStorage(STORAGE_KEYS.shiftSummaries, this.shiftSummaries)
    },

    persistOpeningFloat() {
      saveToStorage(STORAGE_KEYS.openingFloat, this.openingFloat)
    },

    /** 手動設定期初底金（開班前手動點鈔用），只有在目前櫃檯內沒有任何收支紀錄時才允許調整，
     *  避免跟已經動過的櫃內金額混在一起算不清楚 */
    setOpeningFloat(amount: number) {
      if (this.activeRecords.length > 0) {
        throw new Error('目前櫃檯內已有收支紀錄，無法直接調整期初底金，請先交班')
      }
      this.openingFloat = amount
      this.persistOpeningFloat()
    },

    createRecord(input: CreateRecordInput): ExpenseRecord {
      const categoryStore = useCategoryStore()
      const category = categoryStore.byId(input.categoryId)
      if (!category) throw new Error(`找不到品項 id=${input.categoryId}`)
      const settingsStore = useSettingsStore()

      const originalAmount = input.overrideAmount ?? category.unit_price * input.count
      const finalAmount = applyDiscount(originalAmount, category, input.selectedDiscountIndex)

      const record: ExpenseRecord = {
        id: uuidv4(),
        receipt_no: nextReceiptNoFromRecords(
          this.records.map((r) => r.receipt_no),
          settingsStore.receiptNoDigits,
        ),
        income: category.income,
        timestamp: Date.now(),
        status: 'activate',
        category_id: category.id,
        category_name_snapshot: category.name,
        billing_type: category.billing_type,
        time_details: input.timeDetails,
        count: input.count,
        original_amount: originalAmount,
        selected_discount_index: input.selectedDiscountIndex,
        final_amount: finalAmount,
        unit_label_snapshot: unitLabelSnapshotOf(category),
        party: input.party,
        operator: input.operator,
        note: input.note,
      }

      this.records.push(record)
      this.persist()
      return record
    },

    /** 直接進場（不經預約），記錄真實時間，不再對齊到全域區隔 */
    checkIn(input: CheckInInput): ExpenseRecord {
      const categoryStore = useCategoryStore()
      const category = categoryStore.byId(input.categoryId)
      if (!category) throw new Error(`找不到品項 id=${input.categoryId}`)
      if (category.billing_type !== 'byTime') {
        throw new Error('checkIn 僅適用於 byTime 類型品項')
      }
      if (this.inProgressRecordByCategory(input.categoryId)) {
        throw new Error('這個資源目前使用中，無法重複進場')
      }

      const settingsStore = useSettingsStore()
      const checkInTime = new Date()

      const record: ExpenseRecord = {
        id: uuidv4(),
        receipt_no: nextReceiptNoFromRecords(
          this.records.map((r) => r.receipt_no),
          settingsStore.receiptNoDigits,
        ),
        income: category.income,
        timestamp: Date.now(),
        status: 'activate',
        category_id: category.id,
        category_name_snapshot: category.name,
        billing_type: 'byTime',
        time_details: { check_in_time: checkInTime.toISOString() },
        count: 0,
        original_amount: 0,
        selected_discount_index: null,
        final_amount: 0,
        unit_label_snapshot: unitLabelSnapshotOf(category),
        party: input.party,
        operator: input.operator,
        note: input.note,
      }

      this.records.push(record)
      this.persist()
      return record
    },

    /** 預約：只記錄 booking_time，不立刻進場。同資源同時只能有一筆待報到的預約 */
    reserveResource(input: ReserveInput): ExpenseRecord {
      const categoryStore = useCategoryStore()
      const category = categoryStore.byId(input.categoryId)
      if (!category) throw new Error(`找不到品項 id=${input.categoryId}`)
      if (category.billing_type !== 'byTime') {
        throw new Error('reserveResource 僅適用於 byTime 類型品項')
      }
      if (this.inProgressRecordByCategory(input.categoryId)) {
        throw new Error('這個資源目前使用中，無法預約')
      }
      if (this.reservationRecordByCategory(input.categoryId)) {
        throw new Error('這個資源已經有一筆待報到的預約，請先取消或報到入場')
      }

      const settingsStore = useSettingsStore()

      const record: ExpenseRecord = {
        id: uuidv4(),
        receipt_no: nextReceiptNoFromRecords(
          this.records.map((r) => r.receipt_no),
          settingsStore.receiptNoDigits,
        ),
        income: category.income,
        timestamp: Date.now(),
        status: 'activate',
        category_id: category.id,
        category_name_snapshot: category.name,
        billing_type: 'byTime',
        time_details: { booking_time: input.bookingTime.toISOString() },
        count: 0,
        original_amount: 0,
        selected_discount_index: null,
        final_amount: 0,
        unit_label_snapshot: unitLabelSnapshotOf(category),
        party: input.party,
        operator: input.operator,
        note: input.note,
      }

      this.records.push(record)
      this.persist()
      return record
    },

    /** 已預約的資源報到入場：補上真實的 check_in_time，不改 booking_time 留作紀錄 */
    checkInFromReservation(recordId: string): ExpenseRecord {
      const record = this.records.find((r) => r.id === recordId)
      if (!record) throw new Error(`找不到紀錄 id=${recordId}`)
      if (record.billing_type !== 'byTime' || !record.time_details?.booking_time || record.time_details.check_in_time) {
        throw new Error('此紀錄不是有效的待報到預約')
      }

      record.time_details.check_in_time = new Date().toISOString()

      this.persist()
      return record
    },

    /**
     * 離場結帳：check_out_time 記錄真實時間，計費用「無條件進位」換算成幾個
     * 品項自訂的 time_unit（未滿一個單位也算一個單位），不再依賴全域時間區隔。
     */
    checkOut(recordId: string, selectedDiscountIndex: number | null): ExpenseRecord {
      const record = this.records.find((r) => r.id === recordId)
      if (!record) throw new Error(`找不到紀錄 id=${recordId}`)
      if (record.billing_type !== 'byTime' || !record.time_details?.check_in_time) {
        throw new Error('此紀錄非有效的進場中時間類品項')
      }

      const categoryStore = useCategoryStore()
      const category = categoryStore.byId(record.category_id)
      if (!category) throw new Error(`找不到品項 id=${record.category_id}`)
      const timeUnit = category.time_unit ?? '30min'

      const checkInMs = new Date(record.time_details.check_in_time).getTime()
      const checkOutTime = new Date()
      const checkOutMs = checkOutTime.getTime()

      const units = billableUnits(checkInMs, checkOutMs, timeUnit)
      const elapsedHours = actualElapsedHours(checkInMs, checkOutMs)

      const originalAmount = category.unit_price * units
      const finalAmount = applyDiscount(originalAmount, category, selectedDiscountIndex)

      record.time_details.check_out_time = checkOutTime.toISOString()
      record.time_details.duration_hours = elapsedHours
      record.count = units
      record.original_amount = originalAmount
      record.selected_discount_index = selectedDiscountIndex
      record.final_amount = finalAmount
      record.unit_label_snapshot = unitLabelSnapshotOf(category)

      this.persist()
      return record
    },

    markDeprecated(recordId: string) {
      const record = this.records.find((r) => r.id === recordId)
      if (!record) return
      record.status = 'deprecated'
      this.persist()
    },

    turnInShift(operatorId: string, shiftStart: number): ShiftSummary {
      const active = this.records.filter((r) => r.status === 'activate')
      const income = active.filter((r) => r.income).reduce((sum, r) => sum + r.final_amount, 0)
      const expense = active.filter((r) => !r.income).reduce((sum, r) => sum + r.final_amount, 0)

      const summary: ShiftSummary = {
        operator_id: operatorId,
        shift_start: shiftStart,
        shift_end: Date.now(),
        opening_float: this.openingFloat,
        total_income: income,
        total_expense: expense,
        cash_on_hand: this.openingFloat + income - expense,
        record_ids: active.map((r) => r.id),
      }

      active.forEach((r) => {
        r.status = 'turn_in'
      })

      this.shiftSummaries.push(summary)
      this.persist()
      this.persistShiftSummaries()

      this.openingFloat = summary.cash_on_hand
      this.persistOpeningFloat()

      return summary
    },
  },
})
