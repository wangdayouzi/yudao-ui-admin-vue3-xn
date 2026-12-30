<script setup lang="ts">
import type { FindingTiming, ReportForm } from '@/api/quality'
import { isAnswered } from '@/api/quality'
import { findingReplyStatus, hasDelayPlan, today } from './replyTiming'

const props = defineProps<{
  row: ReportForm['findings'][number]
  timing?: FindingTiming
  dueDate?: string
  frozenOn?: string
}>()

const status = computed(() => {
  const { row, timing, dueDate, frozenOn } = props
  const asOf = frozenOn || today()
  const answered = isAnswered(row)
  const registered = hasDelayPlan(row)
  const late = !!timing?.overdue
  const state = findingReplyStatus({
    answered,
    registered,
    late,
    dueDate,
    asOf,
    mode: row.overdueMode
  })
  if (answered) {
    const modified = row.firstAnsweredAt && row.firstAnsweredAt !== row.answeredAt
    return {
      ...state,
      due: undefined,
      reference: modified ? `首次回复 ${row.firstAnsweredAt}` : ''
    }
  }
  if (registered) return { ...state, due: undefined, reference: frozenOn ? `截至 ${asOf}` : '' }
  return {
    ...state,
    due: dueDate && `回复截止 ${dueDate}`,
    reference: frozenOn || late ? `截至 ${asOf}` : dueDate === asOf ? '今天截止' : ''
  } as const
})
</script>

<template>
  <span class="finding-status">
    <template v-if="timing">
      <el-tag :type="status.tone" size="small">{{ status.text }}</el-tag>
      <span v-if="status.due || status.reference" class="dates">
        <span v-if="status.due">{{ status.due }}</span>
        <span v-if="status.reference">{{ status.reference }}</span>
      </span>
    </template>
    <span v-else>尚未提交</span>
  </span>
</template>

<style scoped>
.finding-status,
.dates {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  align-items: center;
  font-size: 13px;
  color: var(--el-text-color-regular);
  font-variant-numeric: tabular-nums;
}
.el-tag--success {
  color: var(--el-color-success-dark-2);
}
.el-tag--warning {
  color: var(--el-color-warning-dark-2);
}
.el-tag--danger {
  color: var(--el-color-danger-dark-2);
}
</style>
