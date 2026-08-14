<script setup lang="ts">
import { h, ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import { NButton, NSwitch, useDialog, useMessage, type DataTableColumns } from 'naive-ui'
import { useVendorStore, type Vendor } from '../../stores/vendors'
import { exportRowsToXlsx, parseXlsxFile } from '../../utils/xlsxIO'
import { vendorsToRows, rowsToVendors } from '../../utils/xlsxSchemas'

const vendorStore = useVendorStore()
const message = useMessage()
const dialog = useDialog()

const name = ref('')
const contact = ref('')

function addVendor() {
  if (!name.value.trim()) {
    message.warning('請輸入廠商名稱')
    return
  }
  vendorStore.addVendor(name.value.trim(), contact.value.trim() || undefined)
  name.value = ''
  contact.value = ''
  message.success('已新增廠商')
}

/* ---------- xlsx 匯出/匯入 ---------- */
const fileInput = ref<HTMLInputElement | null>(null)

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

function exportXlsx() {
  exportRowsToXlsx(`廠商外賓名冊_${todayStamp()}.xlsx`, '廠商外賓名冊', vendorsToRows(vendorStore.vendors))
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

  const { valid, errors } = rowsToVendors(rows)
  if (valid.length === 0) {
    message.error(`沒有任何一列符合格式${errors.length ? '：' + errors[0] : ''}`)
    return
  }

  const errorNote = errors.length ? `，其中 ${errors.length} 列格式錯誤將被略過` : ''
  dialog.warning({
    title: '匯入廠商/外賓名冊',
    content: `即將用這個檔案的 ${valid.length} 筆資料，取代目前全部 ${vendorStore.vendors.length} 筆廠商${errorNote}，此動作無法復原，確定要繼續嗎？`,
    positiveText: '確認取代匯入',
    negativeText: '取消',
    onPositiveClick: () => {
      vendorStore.vendors = valid.map((v) => ({ ...v, id: uuidv4() }))
      vendorStore.persist()
      message.success(`已匯入 ${valid.length} 筆廠商${errorNote}`)
    },
  })
}

const columns: DataTableColumns<Vendor> = [
  { title: '名稱', key: 'name' },
  { title: '聯絡方式', key: 'contact', render: (row) => row.contact ?? '-' },
  {
    title: '啟用',
    key: 'is_active',
    width: 70,
    render: (row) =>
      h(NSwitch, {
        value: row.is_active,
        'onUpdate:value': (v: boolean) => vendorStore.setActive(row.id, v),
      }),
  },
]
</script>

<template>
  <div class="vendor-settings">
    <n-space :wrap="false" class="io-row">
      <n-button size="small" secondary @click="exportXlsx">匯出 xlsx</n-button>
      <n-button size="small" secondary @click="pickImportFile">匯入 xlsx（取代全部）</n-button>
      <input ref="fileInput" type="file" accept=".xlsx" style="display: none" @change="onFileChosen" />
    </n-space>

    <n-data-table :columns="columns" :data="vendorStore.vendors" size="small" />

    <n-divider>新增廠商/外賓</n-divider>
    <n-space vertical>
      <n-input v-model:value="name" placeholder="廠商/外賓名稱" size="large" />
      <n-input v-model:value="contact" placeholder="聯絡方式（選填）" size="large" />
      <n-button type="primary" size="large" block @click="addVendor">新增</n-button>
    </n-space>
  </div>
</template>

<style scoped>
.io-row {
  margin-bottom: 10px;
}
</style>
