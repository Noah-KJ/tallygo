<script setup lang="ts">
import { ref, watch } from 'vue'
import { useSettingsStore } from '../../stores/settings'
import PrintServerSetup from '../../components/PrintServerSetup.vue'

const settingsStore = useSettingsStore()
const orgNameInput = ref(settingsStore.orgName)

watch(orgNameInput, (v) => {
  settingsStore.setOrgName(v)
})

const receiptNoDigitsOptions = [
  { label: '3 碼（000~999）', value: 3 },
  { label: '6 碼（000000~999999）', value: 6 },
]

function onReceiptNoDigitsChange(v: 3 | 6) {
  settingsStore.setReceiptNoDigits(v)
}
</script>

<template>
  <div class="org-settings">
    <n-space vertical size="large">
      <div>
        <div class="label">社區/單位名稱（列印在收據抬頭）</div>
        <n-input v-model:value="orgNameInput" size="large" />
      </div>
      <div>
        <div class="label">收據流水號位數</div>
        <n-select
          :value="settingsStore.receiptNoDigits"
          :options="receiptNoDigitsOptions"
          size="large"
          @update:value="onReceiptNoDigitsChange"
        />
        <div class="hint">只影響之後新產生的單號，換位數不會回頭改既有紀錄的舊單號</div>
      </div>
      <div>
        <div class="label">Print Server 連線</div>
        <PrintServerSetup />
      </div>
    </n-space>
  </div>
</template>

<style scoped>
.label {
  margin-bottom: 6px;
  color: var(--capp-coffee);
  font-weight: 600;
}
.hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--capp-milk);
}
</style>
