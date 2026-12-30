<script setup lang="ts">
import { useQualityResponders } from './useQualityUsers'

const props = defineProps<{
  modelValue?: number | number[]
  multiple?: boolean
  responder?: boolean
  fallbackLabel?: string
  placeholder?: string
}>()
defineEmits<{ 'update:modelValue': [value: number | number[] | undefined] }>()
const { options, loading, load, responderIds, loadingResponders, loadResponders, canRespond } =
  useQualityResponders()
const keyword = ref('')
function filter(value: string) {
  keyword.value = value.trim().toLowerCase()
}
const available = computed(() => {
  if (!props.responder) {
    const value = props.modelValue
    if (
      props.fallbackLabel &&
      typeof value === 'number' &&
      !options.value.some((row) => row.value === value)
    ) {
      const label = props.fallbackLabel + '（历史）'
      return [...options.value, { value, label, search: label.toLowerCase(), disabled: true }]
    }
    return options.value
  }
  if (!responderIds.value) return []
  const rows = options.value.filter((row) => canRespond(row.value))
  // 旧名单中的失效人员必须能被移除，移除后不再作为候选项。
  const selected = Array.isArray(props.modelValue) ? props.modelValue : []
  for (const value of selected) {
    if (canRespond(value)) continue
    const name = options.value.find((row) => row.value === value)?.label || '#' + value
    const label = name + '（已失效，请移除）'
    rows.push({ value, label, search: label.toLowerCase() })
  }
  return rows
})
const visibleOptions = computed(() =>
  keyword.value
    ? available.value.filter((row) => row.search.includes(keyword.value))
    : available.value
)
function toggle(open: boolean) {
  if (!open) keyword.value = ''
  else if (props.responder && !responderIds.value) loadResponders()
  else if (!options.value.length) load()
}
</script>

<template>
  <el-select-v2
    :model-value="modelValue"
    :multiple="multiple"
    :collapse-tags="multiple"
    :collapse-tags-tooltip="multiple"
    :placeholder="placeholder || '请选择用户'"
    :options="visibleOptions"
    :loading="loading || (responder && loadingResponders)"
    :no-data-text="responder ? '暂无可回复人员，请联系管理员核对回复权限' : undefined"
    filterable
    clearable
    :filter-method="filter"
    @visible-change="toggle"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
