<script setup lang="ts">
import { computed } from 'vue'
import { useFields, type Field, type Props } from './fields'
const props = defineProps<Props & { values?: string }>()
const { fields, options, value } = useFields(
  props,
  computed(() => props.values)
)
function display(f: Field) {
  const v = value(f)
  if (v == null || v === '') return '未填写'
  if (f.type === 'bool') return v ? '是' : '否'
  if (['one', 'many', 'user', 'dept'].includes(f.type))
    return [v]
      .flat()
      .map((id) => options(f).find((o) => o.id === id)?.name || '—')
      .join('、')
  return String(v)
}
</script>
<template>
  <div v-for="f in fields" :key="f.id" class="my-8px break-words"
    ><span class="mr-10px text-gray-500"
      >{{ f.name }}{{ f.required !== 'optional' ? ' *' : '' }}</span
    >{{ display(f) }}</div
  >
</template>
