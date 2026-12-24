<script setup lang="ts">
import type { Row } from '@/api/quality'
import { getReview } from '@/api/quality'

const props = defineProps<{ modelValue?: number; label?: string; disabled?: boolean }>()
const emit = defineEmits(['update:modelValue', 'selected'])
const pageSize = 30
const list = ref<Row[]>([])
const selected = ref<Row>()
const keyword = ref('')
const page = ref(1)
const total = ref(0)
const pages = computed(() => Math.ceil(total.value / pageSize))
const loading = ref(false)
let seq = 0
// Only reuse the unfiltered first page in this selector. The editor destroys it on close.
let firstPage: { rows: Row[]; total: number; expires: number } | undefined

const currentLabel = computed(() =>
  selected.value?.id === props.modelValue ? selected.value?.baseId : props.label
)
const options = computed(() => {
  const id = props.modelValue
  if (!id || keyword.value || page.value !== 1 || !currentLabel.value) return list.value
  const current = list.value.find((p) => p.id === id) || { id, baseId: currentLabel.value }
  return [current, ...list.value.filter((p) => p.id !== id)]
})

async function load(query: string, pageNo: number) {
  if (loading.value && query === keyword.value && pageNo === page.value) return
  const current = ++seq
  keyword.value = query
  page.value = pageNo
  const initial = !query && pageNo === 1
  if (initial && firstPage && Date.now() < firstPage.expires) {
    list.value = firstPage.rows
    total.value = firstPage.total
    loading.value = false
    return
  }
  loading.value = true
  list.value = []
  total.value = 0
  try {
    const r = await getReview('project-options', { keyword: query, pageNo, pageSize })
    if (current !== seq) return
    const defaults = new Map(r.defaults?.map((row: Row) => [row.projectId, row.platformCode]))
    const rows = r.list.map((row: Row) => ({
      id: row.id,
      baseId: row.baseId,
      platformCode: defaults.get(row.id)
    }))
    list.value = rows
    total.value = r.total
    if (initial) firstPage = { rows, total: r.total, expires: Date.now() + 15000 }
  } finally {
    if (current === seq) loading.value = false
  }
}

function search(value: string) {
  return load(value.trim(), 1)
}
function change(id?: number) {
  selected.value = options.value.find((p) => p.id === id)
  emit('update:modelValue', id)
  emit('selected', selected.value)
}
</script>
<template>
  <el-select
    :model-value="modelValue"
    filterable
    remote
    remote-show-suffix
    clearable
    :disabled="disabled"
    :remote-method="search"
    :debounce="160"
    :loading="loading"
    placeholder="搜索项目号"
    no-data-text="未找到匹配的项目号"
    @change="change"
  >
    <template #label="{ label: optionLabel }">{{ currentLabel || optionLabel }}</template>
    <el-option v-for="p in options" :key="p.id" :value="p.id" :label="p.baseId" />
    <template v-if="pages > 1" #footer>
      <div class="project-pages" @mousedown.prevent>
        <el-button link :disabled="page <= 1" @click="load(keyword, page - 1)">上一页</el-button>
        <span>{{ page }} / {{ pages }}</span>
        <el-button link :disabled="page >= pages" @click="load(keyword, page + 1)"
          >下一页</el-button
        >
      </div>
    </template>
  </el-select>
</template>
<style scoped>
.project-pages {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
