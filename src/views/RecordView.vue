<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { NButton, NTag, useDialog, useMessage, type DataTableColumns } from 'naive-ui'
import { useRecordStore } from '../stores/records'
import { useOperatorStore } from '../stores/operators'
import { useSettingsStore } from '../stores/settings'
import { printServerClient } from '../services/printServer'
import { buildShiftHandoverRequest, buildReceiptRequests } from '../services/printItems'
import { semanticColors } from '../theme/cappuccino'
import type { ExpenseRecord, RecordStatus } from '../types/schema'

const recordStore = useRecordStore()
const operatorStore = useOperatorStore()
const settingsStore = useSettingsStore()
const dialog = useDialog()
const message = useMessage()

/* ---------- 篩選 ---------- */
const statusFilter = ref<RecordStatus | 'all'>('activate')
const statusOptions = [
  { label: '櫃檯內', value: 'activate' },
  { label: '已核銷', value: 'turn_in' },
  { label: '已作廢', value: 'deprecated' },
  { label: '全部', value: 'all' },
] as const

/** 單號/對象姓名關鍵字搜尋 */
const searchKeyword = ref('')
/** [起, 迄] 毫秒時間戳，n-date-picker daterange 的值格式 */
const dateRange = ref<[number, number] | null>(null)

const filteredRecords = computed(() =>
  [...recordStore.records]
    .filter((r) => statusFilter.value === 'all' || r.status === statusFilter.value)
    .filter((r) => {
      const kw = searchKeyword.value.trim()
      if (!kw) return true
      return r.receipt_no.includes(kw) || partyLabel(r).includes(kw)
    })
    .filter((r) => {
      if (!dateRange.value) return true
      const [start, end] = dateRange.value
      return r.timestamp >= start && r.timestamp <= end
    })
    .sort((a, b) => b.timestamp - a.timestamp),
)

/* ---------- 作廢 ---------- */
function confirmDeprecate(record: ExpenseRecord) {
  dialog.warning({
    title: '作廢單據',
    content: `確定要作廢單號 ${record.receipt_no}（${record.category_name_snapshot}，$${record.final_amount}）嗎？作廢後不計入櫃內金額。`,
    positiveText: '確認作廢',
    negativeText: '取消',
    onPositiveClick: () => {
      recordStore.markDeprecated(record.id)
      message.success('已作廢')
    },
  })
}

/* ---------- 補印 ---------- */
async function reprintRecord(record: ExpenseRecord) {
  const requests = buildReceiptRequests(settingsStore.orgName, ['業主收執聯', '社區備查聯'], record, {
    idMode: 'manual',
  })
  const results = await printServerClient.printAll(requests)
  const failed = results.find((r) => r.status === 'error')
  if (failed) {
    message.error(`補印失敗：${failed.error ?? '未知錯誤'}`)
  } else {
    message.success(`單號 ${record.receipt_no} 已補印`)
  }
}

/* ---------- 表格欄位 ---------- */
function statusTag(status: RecordStatus) {
  const map: Record<RecordStatus, { text: string; bg: string; color: string }> = {
    activate: { text: '櫃檯內', bg: semanticColors.statusActivateBg, color: semanticColors.statusActivateText },
    turn_in: { text: '已核銷', bg: semanticColors.statusTurnInBg, color: semanticColors.statusTurnInText },
    deprecated: { text: '已作廢', bg: semanticColors.statusDeprecatedBg, color: semanticColors.statusDeprecatedText },
  }
  const s = map[status]
  return h(
    NTag,
    { color: { color: s.bg, textColor: s.color, borderColor: s.bg }, round: true },
    { default: () => s.text },
  )
}

function partyLabel(record: ExpenseRecord): string {
  const p = record.party
  if (p.type === 'RESIDENT') return `${p.building ?? ''}${p.floor ?? ''}${p.unit ?? ''} ${p.name}`.trim()
  return p.name
}

const columns: DataTableColumns<ExpenseRecord> = [
  { title: '單號', key: 'receipt_no', width: 90 },
  {
    title: '時間',
    key: 'timestamp',
    width: 140,
    render: (row) => new Date(row.timestamp).toLocaleString('zh-TW', { hour12: false }),
  },
  { title: '對象', key: 'party', render: (row) => partyLabel(row) },
  { title: '品項', key: 'category_name_snapshot' },
  {
    title: '金額',
    key: 'final_amount',
    width: 110,
    render: (row) =>
      h(
        'span',
        { style: { color: row.income ? semanticColors.income : semanticColors.expense, fontWeight: 700 } },
        `${row.income ? '+' : '-'}$${row.final_amount}`,
      ),
  },
  { title: '狀態', key: 'status', width: 90, render: (row) => statusTag(row.status) },
  {
    title: '操作',
    key: 'actions',
    width: 170,
    render: (row) =>
      h('div', { style: { display: 'flex', gap: '6px' } }, [
        h(NButton, { size: 'small', secondary: true, onClick: () => reprintRecord(row) }, { default: () => '補印' }),
        row.status === 'activate'
          ? h(
              NButton,
              { size: 'small', type: 'error', secondary: true, onClick: () => confirmDeprecate(row) },
              { default: () => '作廢' },
            )
          : null,
      ]),
  },
]

/* ---------- 期初底金 ---------- */
const openingFloatModalVisible = ref(false)
const openingFloatInput = ref(recordStore.openingFloat)

function openOpeningFloatModal() {
  if (recordStore.activeRecords.length > 0) {
    message.warning('目前櫃檯內已有收支紀錄，無法調整期初底金，請先交班後再設定')
    return
  }
  openingFloatInput.value = recordStore.openingFloat
  openingFloatModalVisible.value = true
}

function confirmOpeningFloat() {
  try {
    recordStore.setOpeningFloat(openingFloatInput.value ?? 0)
    message.success('已更新期初底金')
    openingFloatModalVisible.value = false
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  }
}

/* ---------- 班別交接 ---------- */
async function confirmShiftHandover() {
  const operator = operatorStore.currentOperator
  if (!operator) {
    message.warning('請先選擇操作員')
    return
  }
  const shiftStart = operatorStore.currentShiftStart ?? Date.now()
  const preview = recordStore.cashOnHand

  dialog.warning({
    title: '班別交接',
    content: `即將結算並交班，目前櫃內金額為 $${preview}，交接後這筆金額會歸零重計，確定嗎？`,
    positiveText: '確認交接並列印',
    negativeText: '取消',
    onPositiveClick: async () => {
      const summary = recordStore.turnInShift(operator.id, shiftStart)
      const request = buildShiftHandoverRequest(settingsStore.orgName, summary, operator.name)
      const result = await printServerClient.print(request)
      if (result.status === 'error') {
        message.warning(`交接完成，但列印失敗：${result.error ?? '未知錯誤'}`)
      } else {
        message.success('交接完成，交接單已列印')
      }
      operatorStore.signOut()
    },
  })
}
</script>

<template>
  <div class="record-view">
    <div class="cash-card">
      <div>
        <div class="cash-label">目前櫃內金額（期初底金 ${{ recordStore.openingFloat }}）</div>
        <div class="cash-value">${{ recordStore.cashOnHand }}</div>
      </div>
      <n-space :wrap="false">
        <n-button size="large" @click="openOpeningFloatModal">設定期初底金</n-button>
        <n-button type="primary" size="large" @click="confirmShiftHandover">班別交接</n-button>
      </n-space>
    </div>

    <n-modal v-model:show="openingFloatModalVisible" preset="dialog" title="設定期初底金">
      <n-space vertical size="large">
        <div class="hint">請先實際點鈔清點櫃內現金，再填入正確金額。目前櫃檯內有收支紀錄時不能調整，請先交班。</div>
        <n-input-number v-model:value="openingFloatInput" :min="0" size="large" style="width: 100%" />
      </n-space>
      <template #action>
        <n-button @click="openingFloatModalVisible = false">取消</n-button>
        <n-button type="primary" @click="confirmOpeningFloat">確認</n-button>
      </template>
    </n-modal>

    <n-radio-group v-model:value="statusFilter" size="large">
      <n-radio-button v-for="opt in statusOptions" :key="opt.value" :value="opt.value">
        {{ opt.label }}
      </n-radio-button>
    </n-radio-group>

    <n-space :wrap="false" class="search-row">
      <n-input v-model:value="searchKeyword" placeholder="搜尋單號或對象姓名" clearable style="flex: 1" />
      <n-date-picker v-model:value="dateRange" type="daterange" clearable style="flex: 1" />
    </n-space>

    <n-data-table :columns="columns" :data="filteredRecords" :pagination="{ pageSize: 10 }" size="small" />
  </div>
</template>

<style scoped>
.record-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.cash-card {
  background: var(--capp-paper);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.cash-label {
  color: var(--capp-text);
  font-size: 14px;
}
.cash-value {
  font-size: 28px;
  font-weight: 700;
  color: var(--capp-coffee);
}
.hint {
  font-size: 12px;
  color: var(--capp-milk);
}
</style>
