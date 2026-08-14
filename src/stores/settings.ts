import { defineStore } from 'pinia'
import { loadFromStorage, saveToStorage } from '../utils/storage'

const STORAGE_KEY = 'community_ops.settings'

export interface AppSettings {
  orgName: string
  /** 收據流水號位數，3 碼（000~999）或 6 碼（000000~999999），只影響新產生的單號 */
  receiptNoDigits: 3 | 6
}

const DEFAULTS: AppSettings = {
  orgName: '社區管理委員會',
  receiptNoDigits: 6,
}

export const useSettingsStore = defineStore('settings', {
  state: (): AppSettings => ({
    ...DEFAULTS,
    ...(loadFromStorage<AppSettings>(STORAGE_KEY) ?? {}),
  }),

  actions: {
    persist() {
      saveToStorage(STORAGE_KEY, {
        orgName: this.orgName,
        receiptNoDigits: this.receiptNoDigits,
      })
    },

    setOrgName(name: string) {
      this.orgName = name
      this.persist()
    },

    setReceiptNoDigits(digits: 3 | 6) {
      this.receiptNoDigits = digits
      this.persist()
    },
  },
})
