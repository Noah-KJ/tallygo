import type { TimeUnit } from '../types/schema'

/**
 * byTime 品項的計價時間單位換算表 + 無條件進位計費。
 *
 * 舊版做法是「時間類品項的計費區隔」（settings.timeSlotMinutes 對齊到整點/半點）：
 * 所有品項共用一個全域區隔，預約/進場/離場的時間點都要先四捨五入對齊。
 * 現在改成每個品項自己設定 time_unit（15分鐘/30分鐘/1小時/2小時/12小時/1天），
 * 進場/離場記錄的是真實時間（不用再對齊），計費時才用「無條件進位」換算成幾個
 * time_unit（未滿一個單位也算一個單位，跟停車場計費邏輯一樣）。
 */

export interface TimeUnitOption {
  value: TimeUnit
  label: string
  minutes: number
}

export const TIME_UNIT_OPTIONS: TimeUnitOption[] = [
  { value: '15min', label: '15 分鐘', minutes: 15 },
  { value: '30min', label: '30 分鐘', minutes: 30 },
  { value: '1hr', label: '1 小時', minutes: 60 },
  { value: '2hr', label: '2 小時', minutes: 120 },
  { value: '12hr', label: '12 小時', minutes: 720 },
  { value: '1day', label: '1 天', minutes: 1440 },
]

const TIME_UNIT_MAP = new Map(TIME_UNIT_OPTIONS.map((o) => [o.value, o]))

export function timeUnitMinutes(unit: TimeUnit): number {
  return TIME_UNIT_MAP.get(unit)?.minutes ?? 30
}

export function timeUnitLabel(unit: TimeUnit): string {
  return TIME_UNIT_MAP.get(unit)?.label ?? unit
}

/** 無條件進位計費：兩個真實時間點的差，換算成幾個 time_unit（未滿一單位也算一單位） */
export function billableUnits(startMs: number, endMs: number, unit: TimeUnit): number {
  const elapsedMinutes = Math.max(0, (endMs - startMs) / 60000)
  const unitMinutes = timeUnitMinutes(unit)
  return Math.ceil(elapsedMinutes / unitMinutes)
}

/** 純粹給顯示用的實際使用時數（不進位，跟計費用的 billableUnits 分開） */
export function actualElapsedHours(startMs: number, endMs: number): number {
  return Math.max(0, (endMs - startMs) / (1000 * 60 * 60))
}
