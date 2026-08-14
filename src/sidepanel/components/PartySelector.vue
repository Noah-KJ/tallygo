<script setup lang="ts">
/** 對象選擇：住戶（棟/樓/戶三階連動）／廠商（下拉選單）／其他（自由輸入姓名） */
import { computed, watch } from 'vue'
import { useResidentStore } from '../../stores/residents'
import { useVendorStore } from '../../stores/vendors'
import type { Party, PartyType } from '../../types/schema'

const props = defineProps<{ modelValue: Party }>()
const emit = defineEmits<{ 'update:modelValue': [Party] }>()

const residentStore = useResidentStore()
const vendorStore = useVendorStore()

function update(patch: Partial<Party>) {
  emit('update:modelValue', { ...props.modelValue, ...patch })
}

const partyType = computed<PartyType>({
  get: () => props.modelValue.type,
  set: (type) => update({ type, name: '', building: undefined, floor: undefined, unit: undefined, id: undefined }),
})

const buildingOptions = computed(() => residentStore.buildings.map((b) => ({ label: b, value: b })))
const floorOptions = computed(() =>
  props.modelValue.building ? residentStore.floorsOf(props.modelValue.building).map((f) => ({ label: f, value: f })) : [],
)
const unitOptions = computed(() =>
  props.modelValue.building && props.modelValue.floor
    ? residentStore.unitsOf(props.modelValue.building, props.modelValue.floor).map((u) => ({ label: u, value: u }))
    : [],
)

const vendorOptions = computed(() =>
  vendorStore.activeVendors.map((v) => ({ label: v.name, value: v.id })),
)

// 棟/樓/戶都選好之後自動帶出姓名（找不到就留空讓操作員手動輸入）
watch(
  () => [props.modelValue.building, props.modelValue.floor, props.modelValue.unit],
  ([building, floor, unit]) => {
    if (props.modelValue.type !== 'RESIDENT' || !building || !floor || !unit) return
    const resident = residentStore.findResident(building, floor, unit)
    update({ name: resident?.name ?? '' })
  },
)

function onVendorSelect(vendorId: string | null) {
  const vendor = vendorId ? vendorStore.byId(vendorId) : undefined
  update({ id: vendorId ?? undefined, name: vendor?.name ?? '' })
}
</script>

<template>
  <div class="party-selector">
    <n-radio-group v-model:value="partyType" size="large">
      <n-radio-button value="RESIDENT">住戶</n-radio-button>
      <n-radio-button value="VENDOR">廠商</n-radio-button>
      <n-radio-button value="OTHER">其他</n-radio-button>
    </n-radio-group>

    <template v-if="partyType === 'RESIDENT'">
      <div class="cascade-row">
        <n-select
          :value="modelValue.building ?? null"
          :options="buildingOptions"
          placeholder="棟別"
          size="large"
          filterable
          tag
          @update:value="(v: string) => update({ building: v ?? undefined, floor: undefined, unit: undefined })"
        />
        <n-select
          :value="modelValue.floor ?? null"
          :options="floorOptions"
          placeholder="樓層"
          size="large"
          filterable
          tag
          :disabled="!modelValue.building"
          @update:value="(v: string) => update({ floor: v ?? undefined, unit: undefined })"
        />
        <n-select
          :value="modelValue.unit ?? null"
          :options="unitOptions"
          placeholder="戶號"
          size="large"
          filterable
          tag
          :disabled="!modelValue.floor"
          @update:value="(v: string) => update({ unit: v ?? undefined })"
        />
      </div>
      <n-input
        :value="modelValue.name"
        placeholder="姓名（找不到住戶時手動輸入）"
        size="large"
        @update:value="(v: string) => update({ name: v })"
      />
    </template>

    <template v-else-if="partyType === 'VENDOR'">
      <n-select
        :value="modelValue.id ?? null"
        :options="vendorOptions"
        placeholder="選擇廠商"
        size="large"
        filterable
        @update:value="onVendorSelect"
      />
    </template>

    <template v-else>
      <n-input
        :value="modelValue.name"
        placeholder="姓名/單位"
        size="large"
        @update:value="(v: string) => update({ name: v })"
      />
    </template>
  </div>
</template>

<style scoped>
.party-selector {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cascade-row {
  display: flex;
  gap: 8px;
}
.cascade-row > * {
  flex: 1;
}
</style>
