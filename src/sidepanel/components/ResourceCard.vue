<script setup lang="ts">
/**
 * 一個 byTime 品項 = 一個實體資源（車位/按摩椅/跑步機...）的狀態卡片。
 * 三種狀態：空閒 / 已預約（待報到）/ 使用中，各自對應不同動作。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useRecordStore } from '../../stores/records'
import { useCategoryStore } from '../../stores/categories'
import { useOperatorStore } from '../../stores/operators'
import { useSettingsStore } from '../../stores/settings'
import { printServerClient } from '../../services/printServer'
import { buildReceiptRequests } from '../../services/printItems'
import { billableUnits, timeUnitLabel } from '../../utils/timeSlot'
import { semanticColors } from '../../theme/cappuccino'
import PartySelector from './PartySelector.vue'
import type { CustomCategory, Party } from '../../types/schema'

const props = defineProps<{ category: CustomCategory }>()

const recordStore = useRecordStore()
const categoryStore = useCategoryStore()
const operatorStore = useOperatorStore()
const settingsStore = useSettingsStore()
const message = useMessage()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => (now.value = Date.now()), 1000)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
})

const inProgress = computed(() => recordStore.inProgressRecordByCategory(props.category.id))
const reservation = computed(() => recordStore.reservationRecordByCategory(props.category.id))
const cardState = computed<'idle' | 'reserved' | 'in_use'>(() => {
  if (inProgress.value) return 'in_use'
  if (reservation.value) return 'reserved'
  return 'idle'
})

function elapsedLabel(checkInIso: string): string {
  const ms = Math.max(0, now.value - new Date(checkInIso).getTime())
  const totalMinutes = Math.floor(ms / 60000)
  return `${Math.floor(totalMinutes / 60)} 小時 ${totalMinutes % 60} 分`
}

function requireOperator(): boolean {
  if (!operatorStore.currentOperator) {
    message.warning('請先在右上角選擇操作員')
    return false
  }
  return true
}

/* ---------- 直接入場 ---------- */
const checkInModalOpen = ref(false)
const checkInParty = ref<Party>({ type: 'RESIDENT', name: '' })

function openCheckInModal() {
  if (!requireOperator()) return
  checkInParty.value = { type: 'RESIDENT', name: '' }
  checkInModalOpen.value = true
}

function confirmCheckIn() {
  if (!operatorStore.currentOperator) return
  if (!checkInParty.value.name && checkInParty.value.type !== 'VENDOR') {
    message.warning('請填寫對象資訊')
    return
  }
  try {
    recordStore.checkIn({ categoryId: props.category.id, party: checkInParty.value, operator: operatorStore.currentOperator })
    checkInModalOpen.value = false
    message.success(`${props.category.name} 已進場`)
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  }
}

/* ---------- 預約 ---------- */
const reserveModalOpen = ref(false)
const reserveParty = ref<Party>({ type: 'RESIDENT', name: '' })
const reserveTime = ref<number | null>(Date.now())

function openReserveModal() {
  if (!requireOperator()) return
  reserveParty.value = { type: 'RESIDENT', name: '' }
  reserveTime.value = Date.now()
  reserveModalOpen.value = true
}

function confirmReserve() {
  if (!operatorStore.currentOperator) return
  if (!reserveParty.value.name && reserveParty.value.type !== 'VENDOR') {
    message.warning('請填寫對象資訊')
    return
  }
  if (!reserveTime.value) {
    message.warning('請選擇預約時間')
    return
  }
  try {
    recordStore.reserveResource({
      categoryId: props.category.id,
      bookingTime: new Date(reserveTime.value),
      party: reserveParty.value,
      operator: operatorStore.currentOperator,
    })
    reserveModalOpen.value = false
    message.success(`${props.category.name} 已預約`)
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  }
}

function cancelReservation() {
  if (!reservation.value) return
  recordStore.markDeprecated(reservation.value.id)
  message.success('已取消預約')
}

function checkInFromReservation() {
  if (!reservation.value) return
  try {
    recordStore.checkInFromReservation(reservation.value.id)
    message.success(`${props.category.name} 已報到入場`)
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  }
}

/* ---------- 離場結帳 ---------- */
const checkoutModalOpen = ref(false)
const checkoutDiscountIndex = ref<number>(-1)

function discountOptions(cat: CustomCategory) {
  return [
    { label: '不套用折扣', value: -1 },
    ...cat.discount_rules.map((r, i) => ({
      label: r.type === 'PERCENTAGE' ? `${r.name}（打 ${r.value * 10} 折）` : `${r.name}（折抵 $${r.value}）`,
      value: i,
    })),
  ]
}

function openCheckoutModal() {
  checkoutDiscountIndex.value = -1
  checkoutModalOpen.value = true
}

async function confirmCheckout() {
  if (!inProgress.value) return
  const idx = checkoutDiscountIndex.value === -1 ? null : checkoutDiscountIndex.value
  try {
    const record = recordStore.checkOut(inProgress.value.id, idx)
    checkoutModalOpen.value = false

    const requests = buildReceiptRequests(settingsStore.orgName, ['業主收執聯', '社區備查聯'], record)
    const results = await printServerClient.printAll(requests)
    const failed = results.find((r) => r.status === 'error')
    if (failed) {
      message.warning(`列印失敗：${failed.error ?? '未知錯誤'}（單據已建立，可到帳務紀錄補印）`)
    } else {
      message.success(`離場結帳完成，實收/實付 $${record.final_amount}`)
    }
  } catch (err) {
    message.error(err instanceof Error ? err.message : String(err))
  }
}

const checkoutCategory = computed(() => categoryStore.byId(props.category.id))

/** 離場結帳前的預估：用目前時間即時試算會計費幾個 time_unit、大約多少錢，幫操作員在確認前先有概念 */
const checkoutPreview = computed(() => {
  if (!inProgress.value?.time_details?.check_in_time || !checkoutCategory.value) return null
  const checkInMs = new Date(inProgress.value.time_details.check_in_time).getTime()
  const unit = checkoutCategory.value.time_unit ?? '30min'
  const units = billableUnits(checkInMs, now.value, unit)
  return {
    units,
    unitLabel: timeUnitLabel(unit),
    amount: checkoutCategory.value.unit_price * units,
  }
})
</script>

<template>
  <div class="resource-card" :class="`state-${cardState}`">
    <div class="rc-header">
      <span class="rc-name">{{ category.name }}</span>
      <span
        class="rc-badge"
        :style="{
          background:
            cardState === 'in_use'
              ? semanticColors.statusActivateBg
              : cardState === 'reserved'
                ? semanticColors.statusTurnInBg
                : 'transparent',
          color:
            cardState === 'in_use'
              ? semanticColors.statusActivateText
              : cardState === 'reserved'
                ? semanticColors.statusTurnInText
                : 'var(--capp-milk)',
        }"
      >
        {{ cardState === 'in_use' ? '使用中' : cardState === 'reserved' ? '已預約' : '空閒' }}
      </span>
    </div>

    <template v-if="cardState === 'in_use' && inProgress">
      <div class="rc-party">{{ inProgress.party.name }}</div>
      <div class="rc-timer">{{ elapsedLabel(inProgress.time_details!.check_in_time!) }}</div>
      <n-button type="primary" size="large" block @click="openCheckoutModal">離場結帳</n-button>
    </template>

    <template v-else-if="cardState === 'reserved' && reservation">
      <div class="rc-party">{{ reservation.party.name }}</div>
      <div class="rc-booking">
        預約時間：{{ new Date(reservation.time_details!.booking_time!).toLocaleString('zh-TW', { hour12: false }) }}
      </div>
      <n-space :wrap="false">
        <n-button size="large" style="flex: 1" @click="checkInFromReservation">報到入場</n-button>
        <n-button size="large" type="error" secondary style="flex: 1" @click="cancelReservation">取消預約</n-button>
      </n-space>
    </template>

    <template v-else>
      <n-space :wrap="false">
        <n-button size="large" type="primary" style="flex: 1" @click="openCheckInModal">直接入場</n-button>
        <n-button size="large" style="flex: 1" @click="openReserveModal">預約</n-button>
      </n-space>
    </template>

    <!-- 直接入場彈窗 -->
    <n-modal
      :show="checkInModalOpen"
      preset="card"
      :title="`${category.name} - 直接入場`"
      style="width: 340px"
      @update:show="(v: boolean) => (checkInModalOpen = v)"
    >
      <n-space vertical size="large">
        <PartySelector v-model="checkInParty" />
        <n-button type="primary" size="large" block @click="confirmCheckIn">確認進場</n-button>
      </n-space>
    </n-modal>

    <!-- 預約彈窗 -->
    <n-modal
      :show="reserveModalOpen"
      preset="card"
      :title="`${category.name} - 預約`"
      style="width: 340px"
      @update:show="(v: boolean) => (reserveModalOpen = v)"
    >
      <n-space vertical size="large">
        <PartySelector v-model="reserveParty" />
        <n-date-picker v-model:value="reserveTime" type="datetime" size="large" style="width: 100%" />
        <n-button type="primary" size="large" block @click="confirmReserve">確認預約</n-button>
      </n-space>
    </n-modal>

    <!-- 離場結帳彈窗 -->
    <n-modal
      :show="checkoutModalOpen"
      preset="card"
      :title="`${category.name} - 離場結帳`"
      style="width: 340px"
      @update:show="(v: boolean) => (checkoutModalOpen = v)"
    >
      <n-space v-if="checkoutCategory" vertical size="large">
        <div v-if="checkoutPreview" class="checkout-preview">
          預估：{{ checkoutPreview.units }} 個 {{ checkoutPreview.unitLabel }}，原始金額 ${{ checkoutPreview.amount }}
        </div>
        <n-select v-model:value="checkoutDiscountIndex" :options="discountOptions(checkoutCategory)" size="large" />
        <n-button type="primary" size="large" block @click="confirmCheckout">確認離場並列印</n-button>
      </n-space>
    </n-modal>
  </div>
</template>

<style scoped>
.resource-card {
  background: var(--capp-foam);
  border: 1px solid var(--capp-border);
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.state-in_use {
  border-color: var(--capp-coffee);
}
.state-reserved {
  border-color: var(--capp-milk);
}
.rc-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.rc-name {
  font-weight: 700;
  color: var(--capp-text);
  font-size: 15px;
}
.rc-badge {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
}
.rc-party {
  color: var(--capp-text);
  font-size: 13px;
}
.rc-timer {
  font-size: 18px;
  font-weight: 700;
  color: var(--capp-coffee);
}
.rc-booking {
  font-size: 13px;
  color: var(--capp-milk);
}
.checkout-preview {
  font-size: 13px;
  color: var(--capp-coffee);
  background: var(--capp-cream-muted);
  border-radius: 8px;
  padding: 8px 10px;
}
</style>
