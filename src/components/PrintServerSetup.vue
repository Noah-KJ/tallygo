<script setup lang="ts">
/**
 * 系統設定裡的 Print Server 連線設定：
 * 使用者輸入一次網址、按確認後送一個 dummy_id 空請求驗證連得到，成功就把
 * 設定存進 chrome.storage.local，之後開側邊欄就不再顯示輸入框，只留一個
 * 「更換」連結可以重新設定。
 *
 * Print Server 是跨插件共用的基礎設施（Go 寫的，不是這個專案的一部分），
 * 預設埠 5001。這裡不用 chrome.permissions.request() 要 host permission
 * ——存取控制改成純 CORS，由 Print Server 那端的 allowed_origins.txt 認這個
 * 擴充功能的 origin，extension 端完全不用宣告 host_permissions，也就不會
 * 影響 Chrome Web Store 審核時間。
 */
import { onMounted, ref } from 'vue'
import {
  loadPrintServerConfig,
  savePrintServerConfig,
  clearPrintServerConfig,
  parseConfigFromUrl,
  printServerClient,
} from '../services/printServer'

const DEFAULT_URL = 'http://localhost:5001'

const confirmed = ref(false)
const inputUrl = ref(DEFAULT_URL)
const loading = ref(false)
const errorMsg = ref('')

function configToUrl(host: string, port: number, useTLS?: boolean): string {
  return `${useTLS ? 'https' : 'http'}://${host}:${port}`
}

onMounted(async () => {
  const config = await loadPrintServerConfig()
  if (!config) return

  printServerClient.configure(config)
  inputUrl.value = configToUrl(config.host, config.port, config.useTLS)

  // 每次開 popup 都重新確認一次連得到，連不到就退回輸入畫面讓使用者處理
  // （常見原因：Print Server 沒開、位址換了、或這個擴充功能的 ID 還沒加進
  // allowed_origins.txt）
  const healthy = await printServerClient.checkHealth()
  confirmed.value = healthy
  if (!healthy) {
    errorMsg.value = '連不到已儲存的 Print Server，請確認伺服器已啟動、且此擴充功能 ID 已加入 allowed_origins.txt'
  }
})

async function onConfirm() {
  errorMsg.value = ''

  if (!inputUrl.value.trim()) {
    errorMsg.value = '請輸入 Print Server 網址'
    return
  }

  let config: ReturnType<typeof parseConfigFromUrl>
  try {
    config = parseConfigFromUrl(inputUrl.value)
  } catch {
    errorMsg.value = '網址格式不正確，例如 http://localhost:5001'
    return
  }

  loading.value = true
  try {
    printServerClient.configure(config)
    const healthy = await printServerClient.checkHealth()
    if (!healthy) {
      errorMsg.value =
        '連不到這個位址，請確認 Print Server 已啟動、網址是否正確、且此擴充功能 ID 已加入 Print Server 的 allowed_origins.txt'
      return
    }

    await savePrintServerConfig(config)
    confirmed.value = true
  } catch (err) {
    errorMsg.value = err instanceof Error ? err.message : String(err)
  } finally {
    loading.value = false
  }
}

async function onChange() {
  await clearPrintServerConfig()
  confirmed.value = false
  errorMsg.value = ''
}
</script>

<template>
  <div class="print-server-setup">
    <template v-if="!confirmed">
      <label class="label" for="print-server-url">Print Server 網址</label>
      <div class="row">
        <input
          id="print-server-url"
          v-model="inputUrl"
          type="text"
          placeholder="http://localhost:5001"
          :disabled="loading"
        />
        <button type="button" :disabled="loading" @click="onConfirm">
          {{ loading ? '確認中…' : '確認' }}
        </button>
      </div>
      <p v-if="errorMsg" class="error">{{ errorMsg }}</p>
    </template>

    <template v-else>
      <p class="status">
        已連接 Print Server：<code>{{ inputUrl }}</code>
        <a href="#" class="change-link" @click.prevent="onChange">更換</a>
      </p>
    </template>
  </div>
</template>

<style scoped>
.print-server-setup {
  font-size: 13px;
}
.label {
  display: block;
  margin-bottom: 4px;
  color: #555;
}
.row {
  display: flex;
  gap: 6px;
}
input {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
}
button {
  padding: 6px 12px;
  border: none;
  border-radius: 4px;
  background: #2563eb;
  color: #fff;
  cursor: pointer;
}
button:disabled {
  opacity: 0.6;
  cursor: default;
}
.error {
  color: #dc2626;
  margin-top: 4px;
}
.status {
  color: #16a34a;
}
.change-link {
  margin-left: 8px;
  color: #2563eb;
}
</style>
