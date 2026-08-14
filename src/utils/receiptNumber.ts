export type ReceiptNoDigits = 3 | 6

/**
 * decimal 流水號生成邏輯，位數可設定為 3 碼（000~999）或 6 碼（000000~999999），
 * 循環使用避免與手寫單號重複/錯漏。位數是全域設定（settings.receiptNoDigits），
 * 換位數之後既有紀錄的舊號碼長度不會回頭改，只影響新單。
 */
export function generateNextReceiptNo(currentMaxNo: string, digits: ReceiptNoDigits = 6): string {
  const parsed = parseInt(currentMaxNo, 10)
  const base = Number.isNaN(parsed) ? 0 : parsed
  const modulo = 10 ** digits
  const nextNo = (base + 1) % modulo
  return String(nextNo).padStart(digits, '0')
}

/**
 * 從既有紀錄中找出目前最大流水號並產生下一號。
 * 注意：流水號循環後可能出現「數字比較小但其實是新單」的情況，
 * 因此排序一律以 timestamp 為準，receipt_no 僅作顯示/防呆用途。
 */
export function nextReceiptNoFromRecords(existingReceiptNos: string[], digits: ReceiptNoDigits = 6): string {
  if (existingReceiptNos.length === 0) return generateNextReceiptNo('0', digits)
  const latest = existingReceiptNos.reduce((max, no) =>
    parseInt(no, 10) > parseInt(max, 10) ? no : max,
  )
  return generateNextReceiptNo(latest, digits)
}
