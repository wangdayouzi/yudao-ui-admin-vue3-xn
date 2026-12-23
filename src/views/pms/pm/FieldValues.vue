<script setup lang="ts">
import { useFields, type Props } from './fields'
const props = defineProps<Props & { stage?: string }>()
const model = defineModel<string>()
const { fields, options, value, set } = useFields(props, model)
</script>
<template>
  <el-form-item
    v-for="f in fields"
    :key="f.id"
    :label="f.name"
    :required="f.required !== 'optional' && !f.disabled && (!stage || f.required === stage)"
  >
    <el-input-number
      v-if="['integer', 'number'].includes(f.type)"
      :model-value="value(f)"
      :precision="f.type === 'integer' ? 0 : undefined"
      :disabled="f.disabled"
      @update:model-value="set(f, $event)"
    />
    <el-date-picker
      v-else-if="f.type === 'date'"
      :model-value="value(f)"
      value-format="YYYY-MM-DD"
      :disabled="f.disabled"
      @update:model-value="set(f, $event)"
    />
    <el-select
      v-else-if="f.type === 'bool'"
      clearable
      :model-value="value(f)"
      :disabled="f.disabled"
      @update:model-value="set(f, $event)"
    >
      <el-option label="是" :value="true" /><el-option label="否" :value="false" />
    </el-select>
    <el-input
      v-else-if="['text', 'memo'].includes(f.type)"
      :type="f.type === 'memo' ? 'textarea' : 'text'"
      :model-value="value(f)"
      :disabled="f.disabled"
      @update:model-value="set(f, $event)"
    />
    <el-select
      v-else
      :model-value="value(f)"
      :multiple="f.type === 'many'"
      clearable
      filterable
      :disabled="f.disabled"
      @update:model-value="set(f, $event)"
    >
      <el-option
        v-for="o in options(f)"
        :key="o.id"
        :label="o.name"
        :value="o.id"
        :disabled="o.disabled"
      />
    </el-select>
    <small
      v-if="f.help || f.disabled || ['review', 'done'].includes(f.required)"
      class="w-full text-gray-500"
      >{{ f.help }}
      {{
        f.disabled
          ? '已停用'
          : f.required === 'review'
            ? '转交处理前必填'
            : f.required === 'done'
              ? '完成前必填'
              : ''
      }}</small
    >
  </el-form-item>
</template>
