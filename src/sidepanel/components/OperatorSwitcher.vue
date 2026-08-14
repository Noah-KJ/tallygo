<script setup lang="ts">
/**
 * Header 上的操作員切換元件。currentOperatorId 只存在 session 記憶體
 * （operators store 沒有 persist 這個欄位），所以每次開 side panel
 * 都要重新選擇/輸入密碼，符合「共用裝置、關掉就要重新驗證」的需求。
 */
import { computed, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useOperatorStore } from '../../stores/operators'

const operatorStore = useOperatorStore()
const message = useMessage()

const showModal = ref(false)
const selectedId = ref<string | null>(null)
const password = ref('')
const submitting = ref(false)

const operatorOptions = computed(() =>
  operatorStore.activeAccounts.map((a) => ({ label: `${a.name}（${a.detail.role}）`, value: a.id })),
)

function openModal() {
  selectedId.value = operatorStore.currentOperatorId
  password.value = ''
  showModal.value = true
}

async function onSubmit() {
  if (!selectedId.value) {
    message.warning('請選擇操作員')
    return
  }
  if (!password.value) {
    message.warning('請輸入密碼')
    return
  }
  submitting.value = true
  try {
    const ok = await operatorStore.switchOperator(selectedId.value, password.value)
    if (ok) {
      message.success(`已切換為 ${operatorStore.currentOperator?.name}`)
      showModal.value = false
    } else {
      message.error('密碼錯誤，請重新輸入')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="operator-switcher">
    <n-button size="large" secondary @click="openModal">
      {{ operatorStore.currentOperator ? `👤 ${operatorStore.currentOperator.name}` : '尚未選擇操作員' }}
    </n-button>

    <n-modal v-model:show="showModal" preset="card" title="切換操作員" style="width: 360px">
      <n-space vertical size="large">
        <n-select
          v-model:value="selectedId"
          :options="operatorOptions"
          placeholder="選擇操作員"
          size="large"
        />
        <n-input
          v-model:value="password"
          type="password"
          placeholder="輸入密碼"
          size="large"
          show-password-on="click"
          @keyup.enter="onSubmit"
        />
        <n-button type="primary" size="large" block :loading="submitting" @click="onSubmit">
          確認切換
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>
