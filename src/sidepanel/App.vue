<script setup lang="ts">
/**
 * Side Panel 現在只留給「開立收據」——現場最頻繁的操作，畫面小但常駐在旁邊
 * 剛好。帳務紀錄／月結統計／系統設定改成獨立分頁（見 src/page/），這裡只
 * 放三個導覽按鈕，點了送訊息給 background 開啟或聚焦對應分頁。
 */
import { onMounted } from 'vue'
import { NConfigProvider, NMessageProvider, NDialogProvider } from 'naive-ui'
import { cappuccinoThemeOverrides } from '../theme/cappuccino'
import OperatorSwitcher from './components/OperatorSwitcher.vue'
import MainView from '../views/MainView.vue'
import { openPage, type PageView } from '../services/pageNav'
import { useOperatorStore } from '../stores/operators'

const operatorStore = useOperatorStore()

onMounted(async () => {
  await operatorStore.ensureDefaultManager()
  await operatorStore.hydrateSession()
  operatorStore.subscribeToSessionSync()
})

const pageLinks: Array<{ view: PageView; label: string }> = [
  { view: 'stats', label: '月結統計' },
  { view: 'record', label: '帳務紀錄' },
  { view: 'setting', label: '系統設定' },
]
</script>

<template>
  <n-config-provider :theme-overrides="cappuccinoThemeOverrides">
    <n-message-provider>
      <n-dialog-provider>
        <div class="app-shell">
          <header class="app-header">
            <h1 class="app-title">☕ 掌單</h1>
            <OperatorSwitcher />
          </header>

          <nav v-if="operatorStore.isManager" class="page-nav">
            <n-button v-for="link in pageLinks" :key="link.view" size="small" secondary @click="openPage(link.view)">
              {{ link.label }}↗
            </n-button>
          </nav>

          <div class="main-panel">
            <h2 class="main-panel-title">開立收據</h2>
            <MainView />
          </div>
        </div>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  background: var(--capp-bg);
  padding: 12px 16px 24px;
  box-sizing: border-box;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.app-title {
  font-size: 20px;
  font-weight: 700;
  color: var(--capp-coffee);
  margin: 0;
}

.page-nav {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.main-panel {
  background: var(--capp-paper);
  border-radius: 14px;
  padding: 16px;
  box-shadow: 0 2px 8px var(--capp-shadow);
}

.main-panel-title {
  margin: 0 0 14px;
  color: var(--capp-coffee);
  font-size: 17px;
}
</style>
