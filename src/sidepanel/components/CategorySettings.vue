<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { NButton, NSwitch, NTag, useDialog, useMessage, type DataTableColumns } from 'naive-ui'
import { useCategoryStore } from '../../stores/categories'
import { semanticColors } from '../../theme/cappuccino'
import { TIME_UNIT_OPTIONS } from '../../utils/timeSlot'
import { exportRowsToXlsx, parseXlsxFile } from '../../utils/xlsxIO'
import { categoriesToRows, rowsToCategories } from '../../utils/xlsxSchemas'
import type { BillingType, CustomCategory, DiscountType, TimeUnit } from '../../types/schema'

const categoryStore = useCategoryStore()
const message = useMessage()
const dialog = useDialog()

const billingTypeOptions: Array<{ label: string; value: BillingType }> = [
  { label: '時間類（byTime）', value: 'byTime' },
  { label: '數量類（byCount）', value: 'byCount' },
  { label: '定額類（quota）', value: 'quota' },
]

const timeUnitOptions = TIME_UNIT_OPTIONS.map((o) => ({ label: o.label, value: o.value }))

/* ---------- 新增品項 ---------- */
const newName = ref('')
const newIncome = ref(true)
const newBillingType = ref<BillingType>('quota')
const newUnitPrice = ref(0)
const newUnitLabel = ref('')
const newTimeUnit = ref<TimeUnit>('30min')
const newQuotaManualAmount = ref(false)

function resetAddForm() {
  newName.value = ''
  newUnitPrice.value = 0
  newUnitLabel.value = ''
  newTimeUnit.value = '30min'
  newQuotaManualAmount.value = false
}

function addCategory() {
  if (!newName.value.trim()) {
    message.warning('請輸入品項名稱')
    return
  }
  categoryStore.addCategory({
    name: newName.value.trim(),
    income: newIncome.value,
    billing_type: newBillingType.value,
    unit_price: newUnitPrice.value,
    discount_rules: [],
    unit_label: newBillingType.value === 'byCount' ? newUnitLabel.value.trim() || undefined : undefined,
    time_unit: newBillingType.value === 'byTime' ? newTimeUnit.value : undefined,
    quota_manual_amount: newBillingType.value === 'quota' ? newQuotaManualAmount.value : undefined,
  })
  resetAddForm()
  message.success('已新增品項')
}

/* ---------- 編輯品項 ---------- */
const editCategoryId = ref<string | null>(null)
const editName = ref('')
const editIncome = ref(true)
const editBillingType = ref<BillingType>('quota')
const editUnitPrice = ref(0)
const editUnitLabel = ref('')
const editTimeUnit = ref<TimeUnit>('30min')
const editQuotaManualAmount = ref(false)

function openEditModal(cat: CustomCategory) {
  editCategoryId.value = cat.id
  editName.value = cat.name
  editIncome.value = cat.income
  editBillingType.value = cat.billing_type
  editUnitPrice.value = cat.unit_price
  editUnitLabel.value = cat.unit_label ?? ''
  editTimeUnit.value = cat.time_unit ?? '30min'
  editQuotaManualAmount.value = cat.quota_manual_amount ?? false
}

function saveEdit() {
  if (!editCategoryId.value) return
  if (!editName.value.trim()) {
    message.warning('請輸入品項名稱')
    return
  }
  categoryStore.updateCategory(editCategoryId.value, {
    name: editName.value.trim(),
    income: editIncome.value,
    billing_type: editBillingType.value,
    unit_price: editUnitPrice.value,
    unit_label: editBillingType.value === 'byCount' ? editUnitLabel.value.trim() || undefined : undefined,
    time_unit: editBillingType.value === 'byTime' ? editTimeUnit.value : undefined,
    quota_manual_amount: editBillingType.value === 'quota' ? editQuotaManualAmount.value : undefined,
  })
  message.success('已更新品項')
  editCategoryId.value = null
}

/* ---------- 折扣規則 ---------- */
const discountModalCategoryId = ref<string | null>(null)
const discountModalCategory = computed(() =>
  discountModalCategoryId.value ? categoryStore.byId(discountModalCategoryId.value) : undefined,
)
const ruleName = ref('')
const ruleType = ref<DiscountType>('PERCENTAGE')
const ruleValue = ref(0)

function openDiscountModal(cat: CustomCategory) {
  discountModalCategoryId.value = cat.id
  ruleName.value = ''
  ruleType.value = 'PERCENTAGE'
  ruleValue.value = 0
}

function addRule() {
  if (!discountModalCategoryId.value || !ruleName.value.trim()) {
    message.warning('請輸入折扣名稱')
    return
  }
  categoryStore.addDiscountRule(discountModalCategoryId.value, {
    name: ruleName.value.trim(),
    type: ruleType.value,
    value: ruleValue.value,
  })
  ruleName.value = ''
  ruleValue.value = 0
}

function removeRule(ruleId: string) {
  if (!discountModalCategoryId.value) return
  categoryStore.removeDiscountRule(discountModalCategoryId.value, ruleId)
}

/* ---------- xlsx 匯出/匯入 ---------- */
const fileInput = ref<HTMLInputElement | null>(null)

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

function exportXlsx() {
  exportRowsToXlsx(`收支品項與折扣_${todayStamp()}.xlsx`, '收支品項與折扣', categoriesToRows(categoryStore.categories))
  message.success('已下載 xlsx')
}

function pickImportFile() {
  fileInput.value?.click()
}

async function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  let rows: Record<string, unknown>[]
  try {
    rows = await parseXlsxFile(file)
  } catch {
    message.error('無法讀取這個檔案，請確認是有效的 xlsx')
    return
  }

  const { valid, errors } = rowsToCategories(rows)
  if (valid.length === 0) {
    message.error(`沒有任何一列符合格式${errors.length ? '：' + errors[0] : ''}`)
    return
  }

  const errorNote = errors.length ? `，其中 ${errors.length} 列格式錯誤將被略過` : ''
  dialog.warning({
    title: '匯入收支品項與折扣',
    content: `即將用這個檔案的 ${valid.length} 筆資料，取代目前全部 ${categoryStore.categories.length} 筆品項${errorNote}，此動作無法復原，確定要繼續嗎？`,
    positiveText: '確認取代匯入',
    negativeText: '取消',
    onPositiveClick: () => {
      categoryStore.categories = valid.map((c) => ({ ...c, id: uuidv4(), is_active: c.is_active }))
      categoryStore.persist()
      message.success(`已匯入 ${valid.length} 筆品項${errorNote}`)
    },
  })
}

/* ---------- 表格 ---------- */
function unitDisplay(cat: CustomCategory): string {
  if (cat.billing_type === 'byCount') return cat.unit_label || '-'
  if (cat.billing_type === 'byTime') {
    return TIME_UNIT_OPTIONS.find((o) => o.value === cat.time_unit)?.label ?? '-'
  }
  return cat.quota_manual_amount ? '開單時輸入' : '-'
}

const columns: DataTableColumns<CustomCategory> = [
  { title: '名稱', key: 'name' },
  {
    title: '收/支',
    key: 'income',
    width: 70,
    render: (row) =>
      h(
        NTag,
        { color: { color: row.income ? semanticColors.income : semanticColors.expense, textColor: '#fff' }, round: true },
        { default: () => (row.income ? '收' : '支') },
      ),
  },
  { title: '計價類別', key: 'billing_type', width: 110 },
  { title: '計量單位', key: 'unit', width: 100, render: (row) => unitDisplay(row) },
  { title: '單價', key: 'unit_price', width: 80 },
  {
    title: '折扣',
    key: 'discount_rules',
    width: 90,
    render: (row) => h(NButton, { size: 'small', text: true, onClick: () => openDiscountModal(row) }, { default: () => `${row.discount_rules.length} 組` }),
  },
  {
    title: '啟用',
    key: 'is_active',
    width: 70,
    render: (row) =>
      h(NSwitch, {
        value: row.is_active,
        'onUpdate:value': (v: boolean) => categoryStore.setActive(row.id, v),
      }),
  },
  {
    title: '操作',
    key: 'actions',
    width: 70,
    render: (row) => h(NButton, { size: 'small', text: true, onClick: () => openEditModal(row) }, { default: () => '編輯' }),
  },
]
</script>

<template>
  <div class="category-settings">
    <n-space :wrap="false" class="io-row">
      <n-button size="small" secondary @click="exportXlsx">匯出 xlsx</n-button>
      <n-button size="small" secondary @click="pickImportFile">匯入 xlsx（取代全部）</n-button>
      <input ref="fileInput" type="file" accept=".xlsx" style="display: none" @change="onFileChosen" />
    </n-space>

    <n-data-table :columns="columns" :data="categoryStore.categories" size="small" />

    <n-divider>新增品項</n-divider>
    <n-space vertical>
      <n-input v-model:value="newName" placeholder="品項名稱" size="large" />
      <n-space align="center">
        <span>收費</span>
        <n-switch v-model:value="newIncome" />
        <span>{{ newIncome ? '收入' : '支出' }}</span>
      </n-space>
      <n-select v-model:value="newBillingType" :options="billingTypeOptions" size="large" />
      <n-input-number v-model:value="newUnitPrice" placeholder="基本單價" size="large" style="width: 100%" />

      <n-input
        v-if="newBillingType === 'byCount'"
        v-model:value="newUnitLabel"
        placeholder="計量單位名稱，例如：件、人次"
        size="large"
      />
      <n-select
        v-if="newBillingType === 'byTime'"
        v-model:value="newTimeUnit"
        :options="timeUnitOptions"
        placeholder="計價時間單位"
        size="large"
      />
      <n-space v-if="newBillingType === 'quota'" align="center">
        <span>開單時可調整金額</span>
        <n-switch v-model:value="newQuotaManualAmount" />
      </n-space>

      <n-button type="primary" size="large" block @click="addCategory">新增</n-button>
    </n-space>

    <n-modal
      :show="discountModalCategoryId != null"
      preset="card"
      :title="`折扣設定 - ${discountModalCategory?.name ?? ''}`"
      style="width: 380px"
      @update:show="(v: boolean) => !v && (discountModalCategoryId = null)"
    >
      <n-space v-if="discountModalCategory" vertical>
        <div v-for="rule in discountModalCategory.discount_rules" :key="rule.rule_id" class="rule-row">
          <span>{{ rule.name }}（{{ rule.type === 'PERCENTAGE' ? `${rule.value * 10} 折` : `折抵 $${rule.value}` }}）</span>
          <n-button size="small" type="error" text @click="removeRule(rule.rule_id)">刪除</n-button>
        </div>
        <n-divider>新增折扣</n-divider>
        <n-input v-model:value="ruleName" placeholder="折扣名稱" />
        <n-radio-group v-model:value="ruleType">
          <n-radio-button value="PERCENTAGE">百分比</n-radio-button>
          <n-radio-button value="FIXED_AMOUNT">定額折抵</n-radio-button>
        </n-radio-group>
        <n-input-number
          v-model:value="ruleValue"
          style="width: 100%"
          :placeholder="ruleType === 'PERCENTAGE' ? '0.8 代表打 8 折' : '折抵金額'"
          :step="ruleType === 'PERCENTAGE' ? 0.05 : 1"
        />
        <n-button type="primary" block @click="addRule">新增折扣規則</n-button>
      </n-space>
    </n-modal>

    <n-modal
      :show="editCategoryId != null"
      preset="card"
      title="編輯品項"
      style="width: 380px"
      @update:show="(v: boolean) => !v && (editCategoryId = null)"
    >
      <n-space vertical>
        <n-input v-model:value="editName" placeholder="品項名稱" size="large" />
        <n-space align="center">
          <span>收費</span>
          <n-switch v-model:value="editIncome" />
          <span>{{ editIncome ? '收入' : '支出' }}</span>
        </n-space>
        <n-select v-model:value="editBillingType" :options="billingTypeOptions" size="large" />
        <n-input-number v-model:value="editUnitPrice" placeholder="基本單價" size="large" style="width: 100%" />

        <n-input
          v-if="editBillingType === 'byCount'"
          v-model:value="editUnitLabel"
          placeholder="計量單位名稱，例如：件、人次"
          size="large"
        />
        <n-select
          v-if="editBillingType === 'byTime'"
          v-model:value="editTimeUnit"
          :options="timeUnitOptions"
          placeholder="計價時間單位"
          size="large"
        />
        <n-space v-if="editBillingType === 'quota'" align="center">
          <span>開單時可調整金額</span>
          <n-switch v-model:value="editQuotaManualAmount" />
        </n-space>

        <n-button type="primary" size="large" block @click="saveEdit">儲存</n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<style scoped>
.rule-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.io-row {
  margin-bottom: 10px;
}
</style>
