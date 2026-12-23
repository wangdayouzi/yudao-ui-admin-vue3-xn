<script setup lang="ts">
import type { Row } from '@/api/quality'
import { getReview } from '@/api/quality'
defineProps<{ modelValue?: number; label?: string; disabled?: boolean }>()
const emit = defineEmits(['update:modelValue', 'selected'])
const list = ref<Row[]>([]),
  page = ref(1),
  total = ref(0),
  loading = ref(false)
let keyword = '',
  seq = 0
async function load(pageNo: number) {
  const current = ++seq
  loading.value = true
  try {
    const r = await getReview('project-options', { keyword, pageNo })
    if (current !== seq) return
    page.value = pageNo
    total.value = r.total
    list.value = r.list.map((x: Row) => ({
      ...x,
      ...r.bindings.find((b: Row) => b.projectId === x.id)
    }))
  } finally {
    if (current === seq) loading.value = false
  }
}
function search(q: string) {
  keyword = q
  load(1)
}
function open(show: boolean) {
  if (show) search('')
}
const selected = ref<Row>()
function change(id?: number) {
  selected.value = list.value.find((p) => p.id === id)
  emit('update:modelValue', id)
  emit('selected', selected.value)
}
</script>
<template>
  <el-select
    :model-value="modelValue"
    filterable
    remote
    clearable
    :disabled="disabled"
    :remote-method="search"
    :loading="loading"
    placeholder="搜索项目号"
    @visible-change="open"
    @change="change"
  >
    <el-option
      v-if="modelValue && !list.some((p) => p.id === modelValue)"
      :value="modelValue"
      :label="label || (selected?.id === modelValue ? selected?.baseId : '')"
      hidden
    />
    <el-option v-for="p in list" :key="p.id" :value="p.id" :label="p.baseId" />
    <template v-if="total > 30" #footer
      ><el-pagination
        small
        layout="prev, pager, next"
        :total="total"
        :page-size="30"
        :current-page="page"
        @current-change="load"
    /></template>
  </el-select>
</template>
