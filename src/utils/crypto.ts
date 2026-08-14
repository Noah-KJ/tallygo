/**
 * 操作員切換帳號時的密碼驗證
 * 使用 Web Crypto API 做 Salt + SHA-256，salt 與 hash 存在本機，
 * 密碼本身不落地、不外傳（純前端本機驗證，非帳號系統等級安全性，
 * 僅用於防止誤觸切換操作員）。
 */

export function generateSalt(length = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(password + salt)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface StoredCredential {
  salt: string
  hash: string
}

export async function createCredential(password: string): Promise<StoredCredential> {
  const salt = generateSalt()
  const hash = await hashPassword(password, salt)
  return { salt, hash }
}

export async function verifyPassword(
  password: string,
  credential: StoredCredential,
): Promise<boolean> {
  const hash = await hashPassword(password, credential.salt)
  return timingSafeEqual(hash, credential.hash)
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let result = 0
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return result === 0
}
