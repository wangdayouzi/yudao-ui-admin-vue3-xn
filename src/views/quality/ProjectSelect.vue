<script setup lang="ts">
import type { Row } from '@/api/quality'
import { ElMessage } from 'element-plus'
import { getReview } from '@/api/quality'
import { MAX_PROJECT_LENGTH, projectNumberError } from './projectNumber'
import { useQualityTenant } from './useQualityTenant'
const isCurrent = useQualityTenant()

const props = defineProps<{
  modelValue?: string
  disabled?: boolean
  includeDefaults?: boolean
}>()
const emit = defineEmits(['update:modelValue', 'selected'])
const pageSize = 30
const list = ref<Row[]>([])
const keyword = ref('')
const draft = ref<string>()
const autocomplete = ref<{ close(): void }>()
let suggest: ((rows: Row[]) => void) | undefined
const page = ref(1)
const total = ref(0)
const pages = computed(() => Math.ceil(total.value / pageSize))
const pending = shallowRef<Promise<Row>>()
let selection = 0
onBeforeUnmount(() => {
  pending.value = undefined
  selection++
})

function queryOptions(query: string, pageNo: number) {
  return getReview('project-options', {
    keyword: query,
    pageNo,
    pageSize,
    includeDefaults: !!props.includeDefaults
  })
}

async function load(query: string, pageNo: number) {
  if (!isCurrent()) return
  if (pending.value && query === keyword.value && pageNo === page.value) return
  keyword.value = query
  page.value = pageNo
  list.value = []
  total.value = 0
  const request = queryOptions(query, pageNo)
  pending.value = request
  try {
    const r = await request
    if (request !== pending.value || !isCurrent()) return
    const defaults = new Map(r.defaults?.map((row: Row) => [row.baseId, row.platformCode]))
    list.value = r.list.map((baseId: string) => ({
      baseId,
      platformCode: defaults.get(baseId)
    }))
    total.value = r.total
    suggest?.(list.value)
  } catch (error) {
    if (request === pending.value && isCurrent()) {
      suggest?.([])
      throw error
    }
  } finally {
    if (request === pending.value) pending.value = undefined
  }
}

function search(value: string, callback?: (rows: Row[]) => void) {
  const query = value.trim()
  suggest = callback
  if (query.length > MAX_PROJECT_LENGTH) return callback?.([])
  return load(query, 1)
}
function edit(text: string) {
  if (props.disabled || !isCurrent()) return
  // 防抖期间旧建议不能再被回车选中。期初只在确认后查号，编辑报告时文本直接入表。
  selection++
  draft.value = text
  const id = text.trim()
  if (id !== keyword.value) {
    pending.value = undefined
    suggest?.([])
    list.value = []
    total.value = 0
  }
  if (props.includeDefaults) emit('update:modelValue', id || undefined)
  else if (props.modelValue) emit('update:modelValue', undefined)
}
function pick(item: Row) {
  // 点击或用方向键选择时返回建议项，直接回车时返回输入原文。
  nextTick(() => autocomplete.value?.close())
  return change(item.baseId ?? item.value, item.baseId ? item : undefined)
}
function commitText() {
  if (draft.value !== undefined) return change(draft.value)
}
async function change(value?: string, picked?: Row) {
  if (props.disabled || !isCurrent()) return
  const current = ++selection
  const baseId = value?.trim() || undefined
  const error = baseId && projectNumberError(baseId)
  if (error) {
    emit('update:modelValue', undefined)
    return ElMessage.warning(error)
  }
  draft.value = undefined
  emit('update:modelValue', baseId)
  if (!baseId) return emit('selected', undefined)
  const suggestion = picked ?? list.value.find((p) => p.baseId === baseId)
  if (suggestion || !props.includeDefaults) return emit('selected', suggestion || { baseId })
  // 手输后立刻回车时，建议可能尚未返回。只认大小写完全一致的项目。
  const sameQuery = keyword.value === baseId && page.value === 1
  if (sameQuery && !pending.value && list.value.length) return emit('selected', { baseId })
  try {
    const result = await (sameQuery && pending.value ? pending.value : queryOptions(baseId, 1))
    if (current !== selection || !isCurrent()) return
    const platform = result.defaults?.find((item: Row) => item.baseId === baseId)
    emit('selected', platform ? { baseId, platformCode: platform.platformCode } : { baseId })
  } catch (error) {
    if (current === selection && isCurrent()) throw error
  }
}
</script>
<template>
  <el-autocomplete
    ref="autocomplete"
    :model-value="draft ?? modelValue ?? ''"
    :fetch-suggestions="search"
    value-key="baseId"
    select-when-unmatched
    :highlight-first-item="false"
    clearable
    :disabled="disabled"
    :debounce="160"
    placeholder="输入项目号或选择建议"
    @input="edit"
    @select="pick"
    @change="commitText"
    @blur="commitText"
    @clear="change()"
  >
    <template #default="{ item }"
      ><span :title="item.baseId">{{ item.baseId }}</span></template
    >
    <template v-if="pages > 1" #footer>
      <div class="project-pages" @mousedown.prevent>
        <el-button link :disabled="page <= 1" @click="load(keyword, page - 1)">上一页</el-button>
        <span>{{ page }} / {{ pages }}</span>
        <el-button link :disabled="page >= pages" @click="load(keyword, page + 1)"
          >下一页</el-button
        >
      </div>
    </template>
  </el-autocomplete>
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
