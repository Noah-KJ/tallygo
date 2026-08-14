import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage'

/** 廠商/外賓名冊，對應 Party.type === 'VENDOR' */
export interface Vendor {
  id: string
  name: string
  contact?: string
  note?: string
  is_active: boolean
}

export interface VendorState {
  vendors: Vendor[]
}

export const useVendorStore = defineStore('vendors', {
  state: (): VendorState => ({
    vendors: loadFromStorage<Vendor[]>(STORAGE_KEYS.vendors) ?? [],
  }),

  getters: {
    activeVendors: (state) => state.vendors.filter((v) => v.is_active),
    byId: (state) => (id: string) => state.vendors.find((v) => v.id === id),
  },

  actions: {
    persist() {
      saveToStorage(STORAGE_KEYS.vendors, this.vendors)
    },

    addVendor(name: string, contact?: string, note?: string): Vendor {
      const vendor: Vendor = { id: uuidv4(), name, contact, note, is_active: true }
      this.vendors.push(vendor)
      this.persist()
      return vendor
    },

    updateVendor(id: string, patch: Partial<Omit<Vendor, 'id'>>) {
      const vendor = this.vendors.find((v) => v.id === id)
      if (!vendor) throw new Error(`找不到廠商 id=${id}`)
      Object.assign(vendor, patch)
      this.persist()
    },

    setActive(id: string, isActive: boolean) {
      this.updateVendor(id, { is_active: isActive })
    },
  },
})
