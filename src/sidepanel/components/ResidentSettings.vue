<script setup lang="ts">
import { h, ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { NButton, useDialog, useMessage, type DataTableColumns } from 'naive-ui'
import { useResidentStore, type Resident } from '../../stores/residents'
import { exportRowsToXlsx, parseXlsxFile } from '../../utils/xlsxIO'
import { residentsToRows, rowsToResidents } from '../../utils/xlsxSchemas'

const residentStore = useResidentStore()
const message = useMessage()
const dialog = useDialog()

const building = ref('')
const floor = ref('')
const unit = ref('')
const name = ref('')

function addResident() {
  if (!building.value || !floor.value || !unit.value || !name.value) {
    message.warning('棟別/樓層/戶號/姓名都要填')
    return
  }
  residentStore.addResident(building.value.trim(), floor.value.trim(), unit.value.trim(), name.value.trim())
  building.value = ''
  floor.value = ''
  unit.value = ''
  name.value = ''
  message.success('已新增住戶')
}

/* ---------- xlsx 匯出/匯入 ---------- */
const fileInput = ref<HTMLInputElement | null>(null)

function exportXlsx() {
  exportRowsToXlsx(`住戶結構_${todayStamp()}.xlsx`, '住戶結構', residentsToRows(residentStore.residents))
  message.success('已下載 xlsx')
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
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

  const { valid, errors } = rowsToResidents(rows)
  if (valid.length === 0) {
    message.error(`沒有任何一列符合格式${errors.length ? '：' + errors[0] : ''}`)
    return
  }

  const errorNote = errors.length ? `，其中 ${errors.length} 列格式錯誤將被略過` : ''
  dialog.warning({
    title: '匯入住戶結構',
    content: `即將用這個檔案的 ${valid.length} 筆資料，取代目前全部 ${residentStore.residents.length} 筆住戶${errorNote}，此動作無法復原，確定要繼續嗎？`,
    positiveText: '確認取代匯入',
    negativeText: '取消',
    onPositiveClick: () => {
      residentStore.residents = valid.map((r) => ({ ...r, id: uuidv4() }))
      residentStore.persist()
      message.success(`已匯入 ${valid.length} 筆住戶${errorNote}`)
    },
  })
}

const columns: DataTableColumns<Resident> = [
  { title: '棟別', key: 'building', width: 80 },
  { title: '樓層', key: 'floor', width: 80 },
  { title: '戶號', key: 'unit', width: 80 },
  { title: '姓名', key: 'name' },
  {
    title: '操作',
    key: 'actions',
    width: 70,
    render: (row) =>
      h(
        NButton,
        { size: 'small', type: 'error', text: true, onClick: () => residentStore.removeResident(row.id) },
        { default: () => '刪除' },
      ),
  },
]
</script>

<template>
  <div class="resident-settings">
    <n-space :wrap="false" class="io-row">
      <n-button size="small" secondary @click="exportXlsx">匯出 xlsx</n-button>
      <n-button size="small" secondary @click="pickImportFile">匯入 xlsx（取代全部）</n-button>
      <input ref="fileInput" type="file" accept=".xlsx" style="display: none" @change="onFileChosen" />
    </n-space>

    <n-data-table :columns="columns" :data="residentStore.residents" size="small" />

    <n-divider>新增住戶</n-divider>
    <n-space vertical>
      <n-space :wrap="false">
        <n-input v-model:value="building" placeholder="棟別，例如 A棟" size="large" />
        <n-input v-model:value="floor" placeholder="樓層，例如 8樓" size="large" />
        <n-input v-model:value="unit" placeholder="戶號，例如 1號" size="large" />
      </n-space>
      <n-input v-model:value="name" placeholder="姓名" size="large" />
      <n-button type="primary" size="large" block @click="addResident">新增</n-button>
    </n-space>
  </div>
</template>

<style scoped>
.io-row {
  margin-bottom: 10px;
}
</style>
