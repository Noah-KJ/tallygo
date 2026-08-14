<script setup lang="ts">
/**
 * 月結統計彙總畫面：選一個月份，把該月範圍內非作廢的收支紀錄
 * 依「品項」與「對象」兩種維度分別彙總收入/支出/淨額，方便月底對帳。
 * 櫃檯內（activate）跟已核銷（turn_in）都算進來，只排除已作廢（deprecated）。
 */
import { computed, h, ref } from 'vue'
import type { DataTableColumns } from 'naive-ui'
import { useRecordStore } from '../stores/records'
import { semanticColors } from '../theme/cappuccino'
import type { ExpenseRecord } from '../types/schema'

const recordStore = useRecordStore()

/** 月份選擇，n-date-picker type="month" 給的是該月任一天的毫秒時間戳 */
const selectedMonth = ref<number>(Date.now())

const monthRange = computed(() => {
  const d = new Date(selectedMonth.value)
  const start = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime()
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0).getTime() - 1
  return { start, end }
})

function partyLabel(record: ExpenseRecord): string {
  const p = record.party
  if (p.type === 'RESIDENT') return `${p.building ?? ''}${p.floor ?? ''}${p.unit ?? ''} ${p.name}`.trim()
  return p.name
}

const monthRecords = computed(() =>
  recordStore.records.filter(
    (r) => r.status !== 'deprecated' && r.timestamp >= monthRange.value.start && r.timestamp <= monthRange.value.end,
  ),
)

interface AggRow {
  key: string
  count: number
  income: number
  expense: number
  net: number
}

function aggregate(records: ExpenseRecord[], keyFn: (r: ExpenseRecord) => string): AggRow[] {
  const map = new Map<string, AggRow>()
  for (const r of records) {
    const key = keyFn(r)
    const row = map.get(key) ?? { key, count: 0, income: 0, expense: 0, net: 0 }
    row.count += 1
    if (r.income) row.income += r.final_amount
    else row.expense += r.final_amount
    row.net = row.income - row.expense
    map.set(key, row)
  }
  return [...map.values()].sort((a, b) => b.net - a.net)
}

const byCategory = computed(() => aggregate(monthRecords.value, (r) => r.category_name_snapshot))
const byParty = computed(() => aggregate(monthRecords.value, (r) => partyLabel(r)))

const totalIncome = computed(() => monthRecords.value.filter((r) => r.income).reduce((s, r) => s + r.final_amount, 0))
const totalExpense = computed(() =>
  monthRecords.value.filter((r) => !r.income).reduce((s, r) => s + r.final_amount, 0),
)
const totalNet = computed(() => totalIncome.value - totalExpense.value)

function makeColumns(firstColTitle: string): DataTableColumns<AggRow> {
  return [
    { title: firstColTitle, key: 'key' },
    { title: '筆數', key: 'count', width: 70 },
    {
      title: '收入',
      key: 'income',
      width: 100,
      render: (row) => h('span', { style: { color: semanticColors.income } }, `$${row.income}`),
    },
    {
      title: '支出',
      key: 'expense',
      width: 100,
      render: (row) => h('span', { style: { color: semanticColors.expense } }, `$${row.expense}`),
    },
    {
      title: '淨額',
      key: 'net',
      width: 100,
      render: (row) =>
        h(
          'span',
          { style: { fontWeight: 700, color: row.net >= 0 ? semanticColors.income : semanticColors.expense } },
          `${row.net >= 0 ? '+' : ''}$${row.net}`,
        ),
    },
  ]
}

const categoryColumns = makeColumns('品項')
const partyColumns = makeColumns('對象')
</script>

<template>
  <div class="stats-view">
    <div class="month-row">
      <n-date-picker v-model:value="selectedMonth" type="month" size="large" style="width: 220px" />
      <div class="month-hint">共 {{ monthRecords.length }} 筆紀錄（不含已作廢）</div>
    </div>

    <div class="summary-cards">
      <div class="summary-card">
        <div class="summary-label">本月收入</div>
        <div class="summary-value" :style="{ color: semanticColors.income }">${{ totalIncome }}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">本月支出</div>
        <div class="summary-value" :style="{ color: semanticColors.expense }">${{ totalExpense }}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">淨額</div>
        <div class="summary-value" :style="{ color: totalNet >= 0 ? semanticColors.income : semanticColors.expense }">
          {{ totalNet >= 0 ? '+' : '' }}${{ totalNet }}
        </div>
      </div>
    </div>

    <n-collapse :default-expanded-names="['category']">
      <n-collapse-item title="依品項彙總" name="category">
        <n-data-table :columns="categoryColumns" :data="byCategory" size="small" :pagination="{ pageSize: 10 }" />
      </n-collapse-item>
      <n-collapse-item title="依對象彙總" name="party">
        <n-data-table :columns="partyColumns" :data="byParty" size="small" :pagination="{ pageSize: 10 }" />
      </n-collapse-item>
    </n-collapse>
  </div>
</template>

<style scoped>
.stats-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.month-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.month-hint {
  font-size: 13px;
  color: var(--capp-milk);
}
.summary-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.summary-card {
  background: var(--capp-paper);
  border-radius: 14px;
  padding: 16px;
  text-align: center;
}
.summary-label {
  font-size: 13px;
  color: var(--capp-text);
  margin-bottom: 6px;
}
.summary-value {
  font-size: 22px;
  font-weight: 700;
}
</style>
