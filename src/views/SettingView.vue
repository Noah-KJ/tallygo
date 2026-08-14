<script setup lang="ts">
import { ref } from 'vue'
import OrgSettings from '../sidepanel/components/OrgSettings.vue'
import CategorySettings from '../sidepanel/components/CategorySettings.vue'
import ResidentSettings from '../sidepanel/components/ResidentSettings.vue'
import VendorSettings from '../sidepanel/components/VendorSettings.vue'
import OperatorSettings from '../sidepanel/components/OperatorSettings.vue'
import BackupSettings from '../sidepanel/components/BackupSettings.vue'

const expanded = ref<string[]>(['org'])
</script>

<template>
  <n-collapse v-model:expanded-names="expanded" class="setting-view">
    <n-collapse-item title="基本設定 / Print Server" name="org">
      <OrgSettings />
    </n-collapse-item>
    <n-collapse-item title="收支品項與折扣" name="categories">
      <CategorySettings />
    </n-collapse-item>
    <n-collapse-item title="住戶結構" name="residents">
      <ResidentSettings />
    </n-collapse-item>
    <n-collapse-item title="廠商/外賓名冊" name="vendors">
      <VendorSettings />
    </n-collapse-item>
    <n-collapse-item title="操作員帳號" name="operators">
      <OperatorSettings />
    </n-collapse-item>
    <n-collapse-item title="資料備份/匯出" name="backup">
      <BackupSettings />
    </n-collapse-item>
  </n-collapse>
</template>

<style scoped>
.setting-view {
  background: var(--capp-paper);
  border-radius: 12px;
  padding: 4px 12px;
}
</style>
