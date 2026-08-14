<script setup lang="ts">
/**
 * 獨立分頁的殼：月結統計/帳務紀錄/系統設定都是各自獨立的瀏覽器分頁
 * （不再擠在 Side Panel 裡），page.html?view=xxx 的 view 參數決定顯示
 * 哪一個畫面。分頁的開啟/聚焦（確保同一個 view 只會有一個分頁）由
 * background.ts 負責，這裡只單純依照網址參數渲染對應內容。
 */
import { computed, onMounted, type Component } from 'vue'
import { NConfigProvider, NMessageProvider, NDialogProvider } from 'naive-ui'
import { cappuccinoThemeOverrides } from '../theme/cappuccino'
import RecordView from '../views/RecordView.vue'
import StatsView from '../views/StatsView.vue'
import SettingView from '../views/SettingView.vue'
import { useOperatorStore } from '../stores/operators'

type ViewName = 'stats' | 'record' | 'setting'

const viewMeta: Record<ViewName, { title: string; component: Component }> = {
  stats: { title: '月結統計', component: StatsView },
  record: { title: '帳務紀錄', component: RecordView },
  setting: { title: '系統設定', component: SettingView },
}

const params = new URLSearchParams(window.location.search)
const requestedView = params.get('view')
const view = computed<ViewName>(() =>
  requestedView && requestedView in viewMeta ? (requestedView as ViewName) : 'record',
)
const meta = computed(() => viewMeta[view.value])

const operatorStore = useOperatorStore()

onMounted(async () => {
  document.title = `掌單 · ${meta.value.title}`
  await operatorStore.ensureDefaultManager()
  await operatorStore.hydrateSession()
  operatorStore.subscribeToSessionSync()
})
</script>

<template>
  <n-config-provider :theme-overrides="cappuccinoThemeOverrides">
    <n-message-provider>
      <n-dialog-provider>
        <div class="page-shell">
          <header class="page-header">
            <h1 class="page-title">☕ 掌單 · {{ meta.title }}</h1>
          </header>
          <main class="page-body">
            <template v-if="operatorStore.isManager">
              <component :is="meta.component" />
            </template>
            <div v-else class="access-denied">
              <p class="access-denied-title">此頁面僅主管可以使用</p>
              <p class="access-denied-detail">
                <template v-if="operatorStore.currentOperator">
                  目前登入：{{ operatorStore.currentOperator.name }}（{{ operatorStore.currentOperator.detail.role }}）
                </template>
                <template v-else> 目前尚未登入操作員 </template>
              </p>
              <p class="access-denied-detail">請回到側邊欄，用主管帳號切換操作員。</p>
            </div>
          </main>
        </div>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style scoped>
.page-shell {
  min-height: 100vh;
  background: var(--capp-bg);
}
.page-header {
  padding: 16px 24px;
  border-bottom: 1px solid var(--capp-border);
}
.page-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--capp-coffee);
  margin: 0;
}
.page-body {
  max-width: 960px;
  margin: 0 auto;
  padding: 20px 24px 40px;
}
.access-denied {
  background: var(--capp-paper);
  border-radius: 14px;
  padding: 32px 24px;
  text-align: center;
}
.access-denied-title {
  font-size: 18px;
  font-weight: 700;
  color: var(--capp-coffee);
  margin: 0 0 12px;
}
.access-denied-detail {
  font-size: 14px;
  color: var(--capp-text);
  margin: 4px 0;
}
</style>
