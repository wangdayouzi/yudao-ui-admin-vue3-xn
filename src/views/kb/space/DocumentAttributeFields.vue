<template>
  <el-form-item
    v-for="field in enabledFields"
    :key="field.code"
    :label="field.name"
    :required="field.required"
    class="kb-attribute-field"
  >
    <el-input
      v-if="field.type === 'TEXT' || field.type === 'TEXTAREA'"
      :model-value="modelValue[field.code] || ''"
      :type="field.type === 'TEXTAREA' ? 'textarea' : 'text'"
      :rows="field.type === 'TEXTAREA' ? 3 : undefined"
      clearable
      @update:model-value="setValue(field.code, $event)"
    />
    <el-input-number
      v-else-if="field.type === 'NUMBER'"
      class="!w-full"
      :model-value="numberValue(modelValue[field.code])"
      controls-position="right"
      @update:model-value="setValue(field.code, $event == null ? '' : String($event))"
    />
    <el-date-picker
      v-else-if="field.type === 'DATE'"
      class="!w-full"
      type="date"
      value-format="YYYY-MM-DD"
      :model-value="modelValue[field.code] || ''"
      @update:model-value="setValue(field.code, $event ? String($event) : '')"
    />
    <el-select
      v-else-if="field.type === 'SELECT'"
      class="!w-full"
      clearable
      placeholder="请选择"
      :model-value="modelValue[field.code] || ''"
      @update:model-value="setValue(field.code, $event ? String($event) : '')"
    >
      <el-option v-for="option in field.options" :key="option" :label="option" :value="option" />
    </el-select>
    <el-select
      v-else-if="field.type === 'MULTISELECT'"
      class="!w-full"
      multiple
      clearable
      placeholder="请选择"
      :model-value="multiValues(modelValue[field.code])"
      @update:model-value="setValue(field.code, JSON.stringify($event ?? []))"
    >
      <el-option v-for="option in field.options" :key="option" :label="option" :value="option" />
    </el-select>
    <el-input
      v-else
      :model-value="modelValue[field.code] || ''"
      clearable
      placeholder="请输入用户 ID"
      @update:model-value="setValue(field.code, $event)"
    />
  </el-form-item>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { AttributeDefinition } from '@/api/kb/metadata'
import { multiValues } from './kbAttributes'

defineOptions({ name: 'KbDocumentAttributeFields' })

const props = defineProps<{
  definitions: AttributeDefinition[]
  modelValue: Record<string, string>
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Record<string, string>] }>()

/** 与库设置里的启用顺序保持一致，禁用的字段不参与录入。 */
const enabledFields = computed(() =>
  props.definitions
    .filter((field) => field.enabled !== false)
    .slice()
    .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0))
)

function setValue(code: string, value: string) {
  emit('update:modelValue', { ...props.modelValue, [code]: value })
}

function numberValue(value?: string) {
  const parsed = Number(value)
  return value === '' || value === undefined || Number.isNaN(parsed) ? undefined : parsed
}

/** 发布前提示：必填字段为空时返回第一个字段名，全部满足返回 undefined。 */
function missingRequired() {
  return enabledFields.value.find((field) => {
    if (!field.required) return false
    const value = props.modelValue[field.code]
    return field.type === 'MULTISELECT'
      ? !multiValues(value).length
      : !value || !String(value).trim()
  })?.name
}

defineExpose({ missingRequired })
</script>

<style lang="scss" scoped>
.kb-attribute-field :deep(.el-form-item__content) {
  min-width: 0;
  width: 100%;
}
</style>
