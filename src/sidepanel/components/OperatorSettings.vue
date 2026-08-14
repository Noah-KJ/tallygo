<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { NButton, NSwitch, useMessage, type DataTableColumns } from 'naive-ui'
import { useOperatorStore, type OperatorAccount } from '../../stores/operators'
import type { OperatorRole, Shift, WorkType } from '../../types/schema'

const operatorStore = useOperatorStore()
const message = useMessage()

/** 第一次使用時系統會自動種一個 admin/admin 的主管帳號讓你能先登入系統設定，看到這個帳號還在就提醒改密碼或換成真帳號 */
const hasDefaultAdmin = computed(() => operatorStore.accounts.some((a) => a.name === 'admin'))

const name = ref('')
const password = ref('')
const workType = ref<WorkType>('正班')
const shift = ref<Shift>('日班')
const role = ref<OperatorRole>('店員')

const workTypeOptions: WorkType[] = ['正班', '機動']
const shiftOptions: Shift[] = ['日班', '夜班']
const roleOptions: OperatorRole[] = ['主管', '店員']

async function addOperator() {
  if (!name.value.trim() || !password.value) {
    message.warning('姓名跟密碼都要填')
    return
  }
  await operatorStore.addOperator(name.value.trim(), { work_type: workType.value, shift: shift.value, role: role.value }, password.value)
  name.value = ''
  password.value = ''
  message.success('已新增操作員')
}

/* ---------- 改密碼 ---------- */
const changePwOperatorId = ref<string | null>(null)
const oldPassword = ref('')
const newPassword = ref('')
const newPasswordConfirm = ref('')
const changing = ref(false)

const changePwOperator = computed(() =>
  changePwOperatorId.value ? operatorStore.byId(changePwOperatorId.value) : undefined,
)

function openChangePassword(row: OperatorAccount) {
  changePwOperatorId.value = row.id
  oldPassword.value = ''
  newPassword.value = ''
  newPasswordConfirm.value = ''
}

async function submitChangePassword() {
  if (!changePwOperatorId.value) return
  if (!oldPassword.value || !newPassword.value) {
    message.warning('舊密碼跟新密碼都要填')
    return
  }
  if (newPassword.value !== newPasswordConfirm.value) {
    message.warning('兩次輸入的新密碼不一致')
    return
  }
  changing.value = true
  try {
    const ok = await operatorStore.changePassword(changePwOperatorId.value, oldPassword.value, newPassword.value)
    if (ok) {
      message.success('密碼已更新')
      changePwOperatorId.value = null
    } else {
      message.error('舊密碼錯誤')
    }
  } finally {
    changing.value = false
  }
}

const columns: DataTableColumns<OperatorAccount> = [
  { title: '姓名', key: 'name' },
  { title: '身分', key: 'role', width: 70, render: (row) => row.detail.role },
  { title: '班別', key: 'shift', width: 70, render: (row) => row.detail.shift },
  { title: '工別', key: 'work_type', width: 70, render: (row) => row.detail.work_type },
  {
    title: '啟用',
    key: 'is_active',
    width: 70,
    render: (row) =>
      h(NSwitch, {
        value: row.is_active,
        'onUpdate:value': (v: boolean) => operatorStore.setActive(row.id, v),
      }),
  },
  {
    title: '操作',
    key: 'actions',
    width: 90,
    render: (row) =>
      h(
        NButton,
        { size: 'small', text: true, onClick: () => openChangePassword(row) },
        { default: () => '改密碼' },
      ),
  },
]
</script>

<template>
  <div class="operator-settings">
    <n-alert v-if="hasDefaultAdmin" type="warning" title="還在用系統預設帳號" style="margin-bottom: 12px">
      目前有一個系統自動建立的預設帳號「admin」（密碼 admin），建議改密碼，或新增真正的主管帳號後把 admin 停用。
    </n-alert>

    <n-data-table :columns="columns" :data="operatorStore.accounts" size="small" />

    <n-divider>新增操作員</n-divider>
    <n-space vertical>
      <n-input v-model:value="name" placeholder="姓名" size="large" />
      <n-input v-model:value="password" type="password" show-password-on="click" placeholder="密碼" size="large" />
      <n-space :wrap="false">
        <n-select v-model:value="role" :options="roleOptions.map((r) => ({ label: r, value: r }))" size="large" />
        <n-select v-model:value="shift" :options="shiftOptions.map((s) => ({ label: s, value: s }))" size="large" />
        <n-select v-model:value="workType" :options="workTypeOptions.map((w) => ({ label: w, value: w }))" size="large" />
      </n-space>
      <div class="hint">主管：可使用所有功能。店員：只能開立/列印收據，看不到帳務紀錄/月結統計/系統設定。</div>
      <n-button type="primary" size="large" block @click="addOperator">新增</n-button>
    </n-space>

    <n-modal
      :show="changePwOperatorId != null"
      preset="card"
      :title="`改密碼 - ${changePwOperator?.name ?? ''}`"
      style="width: 340px"
      @update:show="(v: boolean) => !v && (changePwOperatorId = null)"
    >
      <n-space vertical size="large">
        <n-input v-model:value="oldPassword" type="password" show-password-on="click" placeholder="舊密碼" size="large" />
        <n-input v-model:value="newPassword" type="password" show-password-on="click" placeholder="新密碼" size="large" />
        <n-input
          v-model:value="newPasswordConfirm"
          type="password"
          show-password-on="click"
          placeholder="再次輸入新密碼"
          size="large"
          @keyup.enter="submitChangePassword"
        />
        <n-button type="primary" size="large" block :loading="changing" @click="submitChangePassword">
          確認更新
        </n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<style scoped>
.hint {
  font-size: 12px;
  color: var(--capp-milk);
}
</style>
