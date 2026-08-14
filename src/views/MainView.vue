<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useCategoryStore } from '../stores/categories'
import { useRecordStore } from '../stores/records'
import { useOperatorStore } from '../stores/operators'
import { useSettingsStore } from '../stores/settings'
import { printServerClient } from '../services/printServer'
import { buildReceiptRequests } from '../services/printItems'
import { semanticColors } from '../theme/cappuccino'
import PartySelector from '../sidepanel/components/PartySelector.vue'
import ResourceCard from '../sidepanel/components/ResourceCard.vue'
import type { CustomCategory, Party, ExpenseRecord } from '../types/schema'

const categoryStore = useCategoryStore()
const recordStore = useRecordStore()
const operatorStore = useOperatorStore()
const settingsStore = useSettingsStore()
const message = useMessage()

/* ---------- 計時資源（byTime）：一個品項一張卡片，狀態跟動作都在 ResourceCard 裡 ---------- */
const timeResourceCategories = computed(() =>
  categoryStore.activeCategories.filter((c) => c.billing_type === 'byTime'),
)

/* ---------- 開立收據（byCount / quota，一次選一次建單） ---------- */
const quickCategories = computed(() =>
  categoryStore.activeCategories.filter((c) => c.billing_type !== 'byTime'),
)

const party = ref<Party>({ type: 'RESIDENT', name: '' })
const selectedCategoryId = ref<string | null>(null)
const count = ref(1)
const manualAmount = ref(0)
const discountIndex = ref<number>(-1)
const submitting = ref(false)

const selectedCategory = computed<CustomCategory | undefined>(() =>
  selectedCategoryId.value ? categoryStore.byId(selectedCategoryId.value) : undefined,
)

function selectCategory(cat: CustomCategory) {
  selectedCategoryId.value = cat.id
  count.value = 1
  manualAmount.value = cat.unit_price
  discountIndex.value = -1
}

function discountOptions(cat: CustomCategory) {
  return [
    { label: '不套用折扣', value: -1 },
    ...cat.discount_rules.map((r, i) => ({
      label: r.type === 'PERCENTAGE' ? `${r.name}（打 ${r.value * 10} 折）` : `${r.name}（折抵 $${r.value}）`,
      value: i,
    })),
  ]
}

function resetOrderForm() {
  party.value = { type: 'RESIDENT', name: '' }
  selectedCategoryId.value = null
  count.value = 1
  manualAmount.value = 0
  discountIndex.value = -1
}

async function printReceipt(record: ExpenseRecord) {
  const requests = buildReceiptRequests(settingsStore.orgName, ['業主收執聯', '社區備查聯'], record)
  const results = await printServerClient.printAll(requests)
  const failed = results.find((r) => r.status === 'error')
  if (failed) {
    message.warning(`列印失敗：${failed.error ?? '未知錯誤'}（單據已建立，可到帳務紀錄補印）`)
  }
}

async function onCreateAndPrint() {
  if (!selectedCategory.value) return
  if (!operatorStore.currentOperator) {
    message.warning('請先在右上角選擇操作員')
    return
  }
  if (!party.value.name && party.value.type !== 'VENDOR') {
    message.warning('請填寫對象資訊')
    return
  }
  const useManualAmount = selectedCategory.value.billing_type === 'quota' && selectedCategory.value.quota_manual_amount
  if (useManualAmount && manualAmount.value <= 0) {
    message.warning('請輸入金額')
    return
  }
  submitting.value = true
  try {
    const idx = discountIndex.value === -1 ? null : discountIndex.value
    const record = recordStore.createRecord({
      categoryId: selectedCategory.value.id,
      count: selectedCategory.value.billing_type === 'byCount' ? count.value : 1,
      selectedDiscountIndex: idx,
      party: party.value,
      operator: operatorStore.currentOperator,
      overrideAmount: useManualAmount ? manualAmount.value : undefined,
    })
    await printReceipt(record)
    message.success(`已建立單據，實收/實付 $${record.final_amount}`)
    resetOrderForm()
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="main-view">
    <section v-if="timeResourceCategories.length" class="section">
      <h3 class="section-title">計時資源</h3>
      <div class="resource-grid">
        <ResourceCard v-for="cat in timeResourceCategories" :key="cat.id" :category="cat" />
      </div>
    </section>

    <section class="section">
      <h3 class="section-title">開立收據（數量／定額品項）</h3>
      <n-space vertical size="large">
        <PartySelector v-model="party" />

        <div class="category-grid">
          <n-button
            v-for="cat in quickCategories"
            :key="cat.id"
            size="large"
            :type="selectedCategoryId === cat.id ? 'primary' : 'default'"
            @click="selectCategory(cat)"
          >
            <span
              class="dot"
              :style="{ background: cat.income ? semanticColors.income : semanticColors.expense }"
            />
            {{ cat.name }}
          </n-button>
          <n-empty
            v-if="!quickCategories.length && !timeResourceCategories.length"
            description="尚未設定收支品項，請先到系統設定新增"
          />
        </div>

        <template v-if="selectedCategory">
          <div v-if="selectedCategory.billing_type === 'byCount'">
            <n-input-number v-model:value="count" :min="1" size="large" style="width: 100%" placeholder="數量">
              <template v-if="selectedCategory.unit_label" #suffix>{{ selectedCategory.unit_label }}</template>
            </n-input-number>
          </div>
          <n-input-number
            v-if="selectedCategory.billing_type === 'quota' && selectedCategory.quota_manual_amount"
            v-model:value="manualAmount"
            :min="0"
            size="large"
            style="width: 100%"
            placeholder="請輸入金額"
          />
          <n-select v-model:value="discountIndex" :options="discountOptions(selectedCategory)" size="large" />
          <n-button type="primary" size="large" block :loading="submitting" @click="onCreateAndPrint">
            建立並列印（{{ selectedCategory.name }}）
          </n-button>
        </template>
      </n-space>
    </section>
  </div>
</template>

<style scoped>
.main-view {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.section-title {
  margin: 0 0 10px;
  color: var(--capp-coffee);
}
.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px;
}
.category-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 8px;
}
.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
}
</style>
