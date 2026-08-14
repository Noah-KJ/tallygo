import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import type { Operator, OperatorDetail } from '../types/schema'
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage'
import { createCredential, verifyPassword, type StoredCredential } from '../utils/crypto'

/**
 * 主管/店員帳號。密碼本身不落地，只存 Salt+Hash（見 utils/crypto.ts）。
 * 帳號清單走跟 categories/records 一樣的 lz-string 壓縮 localStorage 層。
 */
export interface OperatorAccount extends Operator {
  credential: StoredCredential
  is_active: boolean
}

export interface OperatorState {
  accounts: OperatorAccount[]
  /** 目前切換中的操作員 id。這個不是純 in-memory 了——側邊欄跟帳務紀錄/月結統計/
   *  系統設定這幾個獨立分頁是不同的 JS context，要讓大家看到「同一個人現在登入」，
   *  得靠 chrome.storage.session 同步（見下面 hydrateSession/subscribeToSessionSync）。
   *  用 session（不是 local）是因為瀏覽器整個關掉才會清空，符合「共用裝置、
   *  關掉瀏覽器就要重新驗證」的需求，但同一個瀏覽器 session 裡開多個分頁不用重複登入。 */
  currentOperatorId: string | null
  /** 這次切換成功的時間戳，班別交接（turnInShift）算「上班時間」用這個 */
  currentShiftStart: number | null
}

const SESSION_STORAGE_KEY = 'community_ops.current_session'

interface SessionPayload {
  operatorId: string | null
  shiftStart: number | null
}

async function readSession(): Promise<SessionPayload> {
  const result = await chrome.storage.session.get(SESSION_STORAGE_KEY)
  return (result[SESSION_STORAGE_KEY] as SessionPayload | undefined) ?? { operatorId: null, shiftStart: null }
}

async function writeSession(session: SessionPayload): Promise<void> {
  await chrome.storage.session.set({ [SESSION_STORAGE_KEY]: session })
}

let sessionSyncSubscribed = false

export const useOperatorStore = defineStore('operators', {
  state: (): OperatorState => ({
    accounts: loadFromStorage<OperatorAccount[]>(STORAGE_KEYS.operators) ?? [],
    currentOperatorId: null,
    currentShiftStart: null,
  }),

  getters: {
    activeAccounts: (state) => state.accounts.filter((a) => a.is_active),
    byId: (state) => (id: string) => state.accounts.find((a) => a.id === id),
    currentOperator(state): OperatorAccount | null {
      if (!state.currentOperatorId) return null
      return state.accounts.find((a) => a.id === state.currentOperatorId) ?? null
    },
    /** 主管：全部功能都能用。店員：只能開立/列印收據（Side Panel 的導覽按鈕、獨立分頁都會用這個做權限判斷） */
    isManager(): boolean {
      return this.currentOperator?.detail.role === '主管'
    },
  },

  actions: {
    persist() {
      saveToStorage(STORAGE_KEYS.operators, this.accounts)
    },

    /** 從 chrome.storage.session 讀回目前登入的操作員，側邊欄跟每個獨立分頁的 App.vue 都要在掛載時呼叫一次 */
    async hydrateSession() {
      const session = await readSession()
      this.currentOperatorId = session.operatorId
      this.currentShiftStart = session.shiftStart
    },

    /** 訂閱 session storage 變化，讓其他分頁切換/登出操作員時，這個分頁也會即時同步（只需要註冊一次） */
    subscribeToSessionSync() {
      if (sessionSyncSubscribed) return
      sessionSyncSubscribed = true
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'session' || !changes[SESSION_STORAGE_KEY]) return
        this.hydrateSession()
      })
    },

    /**
     * 第一次使用時，操作員名單是空的——但系統設定（含操作員管理）本身只有主管能進，
     * 會變成沒有帳號就永遠進不去系統設定新增帳號的雞生蛋問題。這裡在名單完全是空的
     * 時候，自動種一個 admin/admin 的主管帳號讓你能先登入，之後記得改密碼或直接
     * 新增一個真的主管帳號、把 admin 停用掉。只有 accounts.length === 0 才會種，
     * 不會覆蓋或干擾任何已經存在的帳號。
     */
    async ensureDefaultManager() {
      if (this.accounts.length > 0) return
      await this.addOperator('admin', { work_type: '正班', shift: '日班', role: '主管' }, 'admin')
    },

    async addOperator(name: string, detail: OperatorDetail, password: string): Promise<OperatorAccount> {
      const credential = await createCredential(password)
      const account: OperatorAccount = {
        id: uuidv4(),
        name,
        detail,
        credential,
        is_active: true,
      }
      this.accounts.push(account)
      this.persist()
      return account
    },

    updateOperatorDetail(id: string, detail: Partial<OperatorDetail>) {
      const account = this.accounts.find((a) => a.id === id)
      if (!account) throw new Error(`找不到操作員 id=${id}`)
      account.detail = { ...account.detail, ...detail }
      this.persist()
    },

    setActive(id: string, isActive: boolean) {
      const account = this.accounts.find((a) => a.id === id)
      if (!account) throw new Error(`找不到操作員 id=${id}`)
      account.is_active = isActive
      this.persist()
      // 停用中的操作員不該繼續留在 session 裡
      if (!isActive && this.currentOperatorId === id) {
        this.signOut()
      }
    },

    async changePassword(id: string, oldPassword: string, newPassword: string): Promise<boolean> {
      const account = this.accounts.find((a) => a.id === id)
      if (!account) throw new Error(`找不到操作員 id=${id}`)

      const ok = await verifyPassword(oldPassword, account.credential)
      if (!ok) return false

      account.credential = await createCredential(newPassword)
      this.persist()
      return true
    },

    /** 切換操作員：驗證密碼通過才更新 currentOperatorId，並同步寫進 chrome.storage.session */
    async switchOperator(id: string, password: string): Promise<boolean> {
      const account = this.accounts.find((a) => a.id === id && a.is_active)
      if (!account) return false

      const ok = await verifyPassword(password, account.credential)
      if (!ok) return false

      this.currentOperatorId = id
      this.currentShiftStart = Date.now()
      await writeSession({ operatorId: this.currentOperatorId, shiftStart: this.currentShiftStart })
      return true
    },

    async signOut() {
      this.currentOperatorId = null
      this.currentShiftStart = null
      await writeSession({ operatorId: null, shiftStart: null })
    },
  },
})
