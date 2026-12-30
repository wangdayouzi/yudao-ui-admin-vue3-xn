<script setup lang="ts">
import type { QualityPlatform, Row } from '@/api/quality'
import type { ReplyScope } from './replyScope'
import UserSelect from './QualityUserSelect.vue'
import ProjectSelect from './ProjectSelect.vue'
import dayjs from 'dayjs'
import { period } from '@/api/quality'
import ReplyScopeFilter from './ReplyScopeFilter.vue'
import { incompatibleProgress, replyMetrics } from './replyScope'
defineProps<{ review?: boolean; platforms: QualityPlatform[] }>()
const emit = defineEmits(['search', 'reset'])
const form = ref<Row>({})
const current = dayjs()
const quarter = current.month(Math.floor(current.month() / 3) * 3)
const shortcuts = [
  { text: '本月', value: [current.startOf('month').toDate(), current.endOf('month').toDate()] },
  {
    text: '上月',
    value: [
      current.subtract(1, 'month').startOf('month').toDate(),
      current.subtract(1, 'month').endOf('month').toDate()
    ]
  },
  {
    text: '本季度',
    value: [quarter.startOf('month').toDate(), quarter.add(2, 'month').endOf('month').toDate()]
  },
  { text: '本年', value: [current.startOf('year').toDate(), current.endOf('year').toDate()] }
]
const range = ref([period().startDate, period().endDate])
const advanced = ref(false)
const extraFilters = computed(
  () =>
    ['sdUserId', 'qcUserId', 'replyStatus', 'dueDate', 'reportNo', 'status', 'hasFinding'].filter(
      (key) => ![null, undefined, ''].includes(form.value[key])
    ).length
)
const allDates = computed(() => !!form.value.replyScope)
function currentFilters(): Row {
  const query = { ...form.value }
  if (!allDates.value) {
    query.startDate = range.value?.[0]
    query.endDate = range.value?.[1]
  }
  return query
}
function matches(applied: Row) {
  const current = currentFilters()
  const value = (query: Row, key: string) => {
    return query[key] === '' ? undefined : (query[key] ?? undefined)
  }
  return Object.keys({ ...applied, ...current }).every(
    (key) => value(current, key) === value(applied, key)
  )
}
defineExpose({ matches, submit })
function submit() {
  emit('search', currentFilters())
}
const unpublished = computed(() => ['DRAFT', 'VOID'].includes(form.value.status))
function disabledProgress(status: string) {
  const f = form.value
  if (unpublished.value || incompatibleProgress(f.replyScope, status)) return true
  if (status === '无需回复') return f.hasFinding === true || !!f.replyUserId
  return f.hasFinding === false
}
function normalizeProgress() {
  const f = form.value
  if (f.replyUserId && f.hasFinding === false) delete f.hasFinding
  if (f.replyStatus && disabledProgress(f.replyStatus)) delete f.replyStatus
}
function changeScope(scope: ReplyScope) {
  const f = form.value
  if (scope) f.replyScope = scope
  else delete f.replyScope
  if (allDates.value) {
    if (f.status !== 'CONFIRMED') delete f.status
    if (f.hasFinding === false) delete f.hasFinding
    normalizeProgress()
  }
  submit()
}
function reset() {
  emit('reset')
  form.value = {}
  advanced.value = false
  range.value = [period().startDate, period().endDate]
  submit()
}
</script>
<template>
  <el-form inline class="filters" :class="{ 'review-filters': review }" @submit.prevent="submit">
    <el-form-item v-if="review">
      <ReplyScopeFilter :model-value="form.replyScope || ''" @update:model-value="changeScope" />
    </el-form-item>
    <el-form-item v-if="!allDates" label="发送日期">
      <el-date-picker
        v-model="range"
        type="daterange"
        value-format="YYYY-MM-DD"
        range-separator="至"
        :clearable="false"
        :shortcuts="shortcuts"
        :style="{ width: review ? '248px' : '260px' }"
      />
    </el-form-item>
    <el-form-item v-else><span class="date-note">不限发送日期</span></el-form-item>
    <el-form-item label="项目"
      ><ProjectSelect v-model="form.baseId" :style="{ width: review ? '166px' : '196px' }"
    /></el-form-item>
    <el-form-item label="平台"
      ><el-select
        v-model="form.platformCode"
        clearable
        :style="{ width: review ? '110px' : '140px' }"
        ><el-option
          v-for="x in platforms"
          :key="x.value"
          :value="x.value"
          :label="x.label" /></el-select
    ></el-form-item>
    <el-form-item v-if="review" label="指定回复人">
      <UserSelect
        v-model="form.replyUserId"
        style="width: 136px"
        @update:model-value="normalizeProgress"
      />
    </el-form-item>
    <el-form-item v-if="review">
      <el-button type="primary" native-type="submit"
        ><Icon icon="ep:search" class="mr-5px" />查询</el-button
      >
      <el-button @click="reset">重置</el-button>
      <el-button link type="primary" :aria-expanded="advanced" @click="advanced = !advanced">
        {{ advanced ? '收起' : '更多筛选'
        }}{{ !advanced && extraFilters ? '（' + extraFilters + '）' : '' }}
        <Icon :icon="advanced ? 'ep:arrow-up' : 'ep:arrow-down'" class="ml-4px" />
      </el-button>
    </el-form-item>
    <div v-show="!review || advanced" :class="{ extra: review, inline: !review }">
      <el-form-item label="SD"
        ><UserSelect v-model="form.sdUserId" style="width: 155px"
      /></el-form-item>
      <el-form-item label="QC"
        ><UserSelect v-model="form.qcUserId" style="width: 155px"
      /></el-form-item>
      <template v-if="review">
        <el-form-item label="回复进度"
          ><el-select
            v-model="form.replyStatus"
            clearable
            :disabled="unpublished"
            :placeholder="unpublished ? '不适用' : '全部'"
            style="width: 140px"
            ><el-option
              v-for="{ label: s } in replyMetrics"
              :key="s"
              :disabled="disabledProgress(s)"
              :value="s" /></el-select
        ></el-form-item>
        <el-form-item label="回复截止日期"
          ><el-date-picker
            v-model="form.dueDate"
            value-format="YYYY-MM-DD"
            type="date"
            style="width: 150px"
        /></el-form-item>
        <el-form-item label="报告编号"
          ><el-input v-model="form.reportNo" clearable style="width: 200px"
        /></el-form-item>
        <el-form-item label="报告状态"
          ><el-select
            v-model="form.status"
            clearable
            @change="normalizeProgress"
            style="width: 120px"
            ><el-option
              v-for="(v, k) in { DRAFT: '草稿', CONFIRMED: '已提交', VOID: '已作废' }"
              :key="k"
              :disabled="allDates && k !== 'CONFIRMED'"
              :label="v"
              :value="k" /></el-select
        ></el-form-item>
        <el-form-item label="发现项"
          ><el-select
            v-model="form.hasFinding"
            clearable
            @change="normalizeProgress"
            style="width: 110px"
            ><el-option label="有" :value="true" /><el-option
              label="无"
              :value="false"
              :disabled="allDates || !!form.replyUserId" /></el-select
        ></el-form-item>
      </template>
    </div>
    <slot :form="form"></slot>
    <el-form-item v-if="!review">
      <el-button type="primary" native-type="submit"
        ><Icon icon="ep:search" class="mr-5px" />查询</el-button
      >
      <el-button @click="reset">重置</el-button>
    </el-form-item>
  </el-form>
</template>
<style scoped>
.inline {
  display: contents;
}

.extra {
  padding-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}

.date-note {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.filters :deep(.el-form-item) {
  margin: 0 16px 12px 0;
}

.review-filters :deep(.el-form-item) {
  margin-right: 12px;
}
</style>
