import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage'

/** 住戶三階連動：棟別 -> 樓層 -> 戶號 -> 姓名 */
export interface Resident {
  id: string
  building: string
  floor: string
  unit: string
  name: string
}

export interface ResidentState {
  residents: Resident[]
}

export const useResidentStore = defineStore('residents', {
  state: (): ResidentState => ({
    residents: loadFromStorage<Resident[]>(STORAGE_KEYS.residents) ?? [],
  }),

  getters: {
    buildings: (state): string[] => {
      const set = new Set(state.residents.map((r) => r.building))
      return Array.from(set).sort()
    },

    floorsOf:
      (state) =>
      (building: string): string[] => {
        const set = new Set(
          state.residents.filter((r) => r.building === building).map((r) => r.floor),
        )
        return Array.from(set).sort()
      },

    unitsOf:
      (state) =>
      (building: string, floor: string): string[] => {
        const set = new Set(
          state.residents
            .filter((r) => r.building === building && r.floor === floor)
            .map((r) => r.unit),
        )
        return Array.from(set).sort()
      },

    findResident:
      (state) =>
      (building: string, floor: string, unit: string): Resident | undefined =>
        state.residents.find(
          (r) => r.building === building && r.floor === floor && r.unit === unit,
        ),
  },

  actions: {
    persist() {
      saveToStorage(STORAGE_KEYS.residents, this.residents)
    },

    addResident(building: string, floor: string, unit: string, name: string): Resident {
      const existing = this.residents.find(
        (r) => r.building === building && r.floor === floor && r.unit === unit,
      )
      if (existing) {
        existing.name = name
        this.persist()
        return existing
      }

      const resident: Resident = { id: uuidv4(), building, floor, unit, name }
      this.residents.push(resident)
      this.persist()
      return resident
    },

    updateResident(id: string, patch: Partial<Omit<Resident, 'id'>>) {
      const resident = this.residents.find((r) => r.id === id)
      if (!resident) throw new Error(`找不到住戶 id=${id}`)
      Object.assign(resident, patch)
      this.persist()
    },

    removeResident(id: string) {
      this.residents = this.residents.filter((r) => r.id !== id)
      this.persist()
    },
  },
})
