import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import type { CustomCategory, DiscountRule } from '../types/schema'
import { loadFromStorage, saveToStorage, STORAGE_KEYS } from '../utils/storage'

export interface CategoryState {
  categories: CustomCategory[]
}

export const useCategoryStore = defineStore('categories', {
  state: (): CategoryState => ({
    categories: loadFromStorage<CustomCategory[]>(STORAGE_KEYS.categories) ?? [],
  }),

  getters: {
    activeCategories: (state) => state.categories.filter((c) => c.is_active),
    incomeCategories: (state) => state.categories.filter((c) => c.is_active && c.income),
    expenseCategories: (state) => state.categories.filter((c) => c.is_active && !c.income),
    byId: (state) => (id: string) => state.categories.find((c) => c.id === id),
  },

  actions: {
    persist() {
      saveToStorage(STORAGE_KEYS.categories, this.categories)
    },

    addCategory(input: Omit<CustomCategory, 'id' | 'is_active'>): CustomCategory {
      const category: CustomCategory = {
        ...input,
        id: uuidv4(),
        is_active: true,
      }
      this.categories.push(category)
      this.persist()
      return category
    },

    updateCategory(id: string, patch: Partial<Omit<CustomCategory, 'id'>>) {
      const category = this.categories.find((c) => c.id === id)
      if (!category) throw new Error(`找不到品項 id=${id}`)
      Object.assign(category, patch)
      this.persist()
    },

    setActive(id: string, isActive: boolean) {
      this.updateCategory(id, { is_active: isActive })
    },

    addDiscountRule(categoryId: string, rule: Omit<DiscountRule, 'rule_id'>) {
      const category = this.categories.find((c) => c.id === categoryId)
      if (!category) throw new Error(`找不到品項 id=${categoryId}`)
      category.discount_rules.push({ ...rule, rule_id: uuidv4() })
      this.persist()
    },

    removeDiscountRule(categoryId: string, ruleId: string) {
      const category = this.categories.find((c) => c.id === categoryId)
      if (!category) return
      category.discount_rules = category.discount_rules.filter((r) => r.rule_id !== ruleId)
      this.persist()
    },
  },
})

/** 折扣計算：依 selected index 套用 PERCENTAGE 或 FIXED_AMOUNT */
export function applyDiscount(
  originalAmount: number,
  category: CustomCategory,
  selectedIndex: number | null,
): number {
  if (selectedIndex == null) return originalAmount
  const rule = category.discount_rules[selectedIndex]
  if (!rule) return originalAmount

  const amount =
    rule.type === 'PERCENTAGE' ? originalAmount * rule.value : originalAmount - rule.value

  return Math.max(0, Math.round(amount))
}
