<script setup lang="ts">
/**
 * 資料備份/還原：所有帳務資料都在瀏覽器 localStorage，沒有任何雲端同步，
 * 瀏覽器資料被清掉（手滑清快取、換電腦、Chrome 更新出包）就整批消失。
 * 這裡提供「匯出全量備份 JSON」（可還原）跟「匯出收支紀錄 CSV」（給 Excel/會計看)。
 */
import { ref } from 'vue'
import { useDialog, useMessage } from 'naive-ui'
import { useCategoryStore } from '../../stores/categories'
import { useRecordStore } from '../../stores/records'
import { useOperatorStore } from '../../stores/operators'
import { useResidentStore } from '../../stores/residents'
import { useVendorStore } from '../../stores/vendors'
import { useSettingsStore } from '../../stores/settings'
import {
  triggerDownload,
  readFileAsText,
  recordsToCsv,
  isBackupPayload,
  BACKUP_FORMAT_VERSION,
  type BackupPayload,
} from '../../utils/backup'

const categoryStore = useCategoryStore()
const recordStore = useRecordStore()
const operatorStore = useOperatorStore()
const residentStore = useResidentStore()
const vendorStore = useVendorStore()
const settingsStore = useSettingsStore()

const dialog = useDialog()
const message = useMessage()
const fileInput = ref<HTMLInputElement | null>(null)

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

function exportBackup() {
  const payload: BackupPayload = {
    version: BACKUP_FORMAT_VERSION,
    exported_at: new Date().toISOString(),
    categories: categoryStore.categories,
    records: recordStore.records,
    shiftSummaries: recordStore.shiftSummaries,
    openingFloat: recordStore.openingFloat,
    operators: operatorStore.accounts,
    residents: residentStore.residents,
    vendors: vendorStore.vendors,
    settings: {
      orgName: settingsStore.orgName,
      receiptNoDigits: settingsStore.receiptNoDigits,
    },
  }
  triggerDownload(`掌單備份_${todayStamp()}.json`, JSON.stringify(payload, null, 2), 'application/json')
  message.success('已下載備份檔')
}

function exportCsv() {
  if (!recordStore.records.length) {
    message.warning('目前沒有任何收支紀錄')
    return
  }
  triggerDownload(`收支紀錄_${todayStamp()}.csv`, recordsToCsv(recordStore.records), 'text/csv;charset=utf-8')
  message.success('已下載 CSV')
}

function pickRestoreFile() {
  fileInput.value?.click()
}

async function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 允許同一個檔案下次還能再選
  if (!file) return

  let payload: unknown
  try {
    payload = JSON.parse(await readFileAsText(file))
  } catch {
    message.error('檔案內容不是有效的 JSON')
    return
  }

  if (!isBackupPayload(payload)) {
    message.error('這不是掌單的備份檔格式')
    return
  }

  dialog.warning({
    title: '還原備份',
    content: `即將用備份檔（匯出於 ${new Date(payload.exported_at).toLocaleString('zh-TW')}）覆蓋目前所有資料，包含收支紀錄、品項、住戶、廠商、操作員帳號，此動作無法復原，確定要繼續嗎？`,
    positiveText: '確認還原',
    negativeText: '取消',
    onPositiveClick: () => restoreBackup(payload as BackupPayload),
  })
}

function restoreBackup(payload: BackupPayload) {
  categoryStore.categories = payload.categories
  categoryStore.persist()

  recordStore.records = payload.records
  recordStore.shiftSummaries = payload.shiftSummaries
  recordStore.openingFloat = payload.openingFloat ?? 0
  recordStore.persist()
  recordStore.persistShiftSummaries()
  recordStore.persistOpeningFloat()

  operatorStore.accounts = payload.operators
  operatorStore.persist()
  // 還原後強制重新驗證，避免用舊 session 對到已經被覆蓋掉的帳號資料
  operatorStore.signOut()

  residentStore.residents = payload.residents
  residentStore.persist()

  vendorStore.vendors = payload.vendors
  vendorStore.persist()

  settingsStore.setOrgName(payload.settings.orgName)
  if (payload.settings.receiptNoDigits) settingsStore.setReceiptNoDigits(payload.settings.receiptNoDigits)

  message.success('已還原備份，請重新選擇操作員')
}
</script>

<template>
  <div class="backup-settings">
    <n-space vertical size="large">
      <n-alert type="warning" title="資料只存在這台電腦的瀏覽器裡">
        沒有雲端同步，建議每天交班後都匯出一次備份，存到別的地方（雲端硬碟、隨身碟都好）。
      </n-alert>

      <n-space :wrap="false">
        <n-button type="primary" size="large" @click="exportBackup">匯出全量備份 (JSON)</n-button>
        <n-button size="large" @click="exportCsv">匯出收支紀錄 (CSV)</n-button>
      </n-space>

      <n-button size="large" dashed @click="pickRestoreFile">從備份檔還原</n-button>
      <input ref="fileInput" type="file" accept="application/json" style="display: none" @change="onFileChosen" />
    </n-space>
  </div>
</template>
