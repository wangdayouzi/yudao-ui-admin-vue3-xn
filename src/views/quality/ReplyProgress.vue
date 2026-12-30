<script setup lang="ts">
import type { Row } from '@/api/quality'
import type { ReplyScope } from './replyScope'
import { overdueTypes } from '@/api/quality'
import { expectedLabel, findingReplyStatus, overdueLabel, replyDueLabel, today } from './replyTiming'

const props = defineProps<{ row: Row; finding?: boolean; scope?: ReplyScope }>()
const progress = computed(() => {
  const { row, finding } = props
  if (!finding && (row.status === 'DRAFT' || row.status === 'VOID')) {
    return { text: row.status === 'DRAFT' ? '草稿' : '已作废', tone: 'muted' }
  }
  if (!finding && !row.findingCount) return { text: '无需回复', tone: 'muted' }
  const asOf = row.asOfDate || today()
  const due = row.dueDate === asOf ? '今日截止' : row.dueDate ? `回复截止 ${row.dueDate}` : ''
  const deadline = row.dueDate && `回复截止日期　${row.dueDate}`
  if (finding) {
    // 明细只读本条的状态，不能继承同一份报告中其他发现项的逾期提醒。
    const answered = !!row.firstAnsweredAt
    const registered = !!row.findingDeferred
    const late = !!row.findingOverdue
    const state = findingReplyStatus({ answered, registered, late })
    const pending = registered
      ? expectedLabel(row.expectedDate, asOf)
      : replyDueLabel(row.dueDate, asOf, late)
    return {
      ...state,
      sub: answered ? '' : pending,
      passed: !answered && registered && row.expectedDatePassed,
      detail: [
        deadline,
        row.expectedDate && `预计完成日期　${row.expectedDate}`,
        row.overdueReason && `延期原因　${row.overdueReason}`,
        answered && `首次回复　${row.firstAnsweredAt}`,
        answered &&
          row.answeredAt &&
          row.answeredAt !== row.firstAnsweredAt &&
          `最近修改　${row.answeredAt}`,
        row.replyAuthor && `回复人　${row.replyAuthor}`
      ].filter(Boolean)
    }
  }
  const pending = row.findingCount - row.repliedCount
  const deferring = row.deferredPendingCount || 0
  const unplanned = Math.max(0, pending - deferring)
  const lateCount = Math.min(unplanned, row.latePendingCount ?? (row.overdue ? unplanned : 0))
  const passed = deferring > 0 && row.pastExpectedCount > 0
  const detail = [
    `${row.findingCount} 条发现项，已回复 ${row.repliedCount} 条`,
    deadline,
    lateCount > 0 && `逾期未回复　${lateCount} 条`,
    row.deferredCount > 0 && `已登记延期（含已回复）　${row.deferredCount} 条`,
    deferring > 0 && `${overdueTypes.DEFERRING}　${deferring} 条`,
    row.missingDelayCount > 0 && `已回复但缺少延期信息　${row.missingDelayCount} 条`,
    deferring > 0 && row.nextExpectedDate && `未回复项最早预计完成日期　${row.nextExpectedDate}`,
    passed && `超过预计完成日期仍未回复　${row.pastExpectedCount} 条`,
    row.answeredAt && `最近回复　${row.answeredAt}`,
    row.replyAuthor && `回复人　${row.replyAuthor}`
  ].filter(Boolean)
  // 报告进度只看实际回复条数。逾期、延期、超过预计日期可以同时命中同一份报告。
  const done = row.replyStatus === '已回复'
  const historical =
    props.scope === 'DEFERRED' && row.deferredCount > deferring
      ? `已登记延期 ${row.deferredCount} 条`
      : ''
  const late = lateCount ? `${lateCount} 条${overdueLabel(row.dueDate, asOf)}` : ''
  const extension = deferring ? `${overdueTypes.DEFERRING} ${deferring} 条` : ''
  let estimate = ''
  if (passed) {
    estimate = `${row.pastExpectedCount} 条超预计`
  } else if (deferring && !unplanned && row.nextExpectedDate) {
    const first = deferring > 1
    estimate =
      row.nextExpectedDate === asOf
        ? first
          ? '最早预计今天完成'
          : '预计今天完成'
        : (first ? '最早 ' : '预计 ') + row.nextExpectedDate
  }
  let tone = 'normal'
  if (done) tone = 'success'
  else if (late || passed) tone = 'danger'
  else if (deferring || row.dueDate === asOf) tone = 'warning'
  const sub = done ? '' : extension || due
  return {
    text: row.replyStatus,
    aside: `${row.repliedCount}/${row.findingCount}`,
    tone,
    late,
    passed,
    estimate,
    sub,
    note: [historical, row.missingDelayCount ? `${row.missingDelayCount} 条缺少延期信息` : '']
      .filter(Boolean)
      .join(' · '),
    detail
  }
})
</script>
<template>
  <el-tooltip :disabled="!progress.detail?.length" placement="top-start" :show-after="300">
    <template #content>
      <div class="progress-detail">
        <div v-for="line in progress.detail" :key="line">{{ line }}</div>
      </div>
    </template>
    <div class="reply-progress">
      <div class="progress-line">
        <span :class="['headline', progress.tone]">{{ progress.text }}</span>
        <span v-if="progress.aside" class="aside">{{ progress.aside }}</span>
        <span v-if="progress.late" class="sub danger">{{ progress.late }}</span>
      </div>
      <div v-if="progress.sub" class="sub" :class="{ passed: progress.passed && finding }">
        {{ progress.sub
        }}<span v-if="progress.estimate" class="estimate" :class="{ passed: progress.passed }">
          · {{ progress.estimate }}</span
        >
      </div>
      <div v-if="progress.note" class="sub">{{ progress.note }}</div>
    </div>
  </el-tooltip>
</template>
<style scoped>
.reply-progress {
  line-height: 20px;
  font-variant-numeric: tabular-nums;
}

.estimate {
  white-space: nowrap;
}

.progress-line {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  align-items: baseline;
}

.headline {
  font-weight: 600;
}

.normal {
  color: var(--el-text-color-primary);
}

.muted,
.info,
.aside,
.sub {
  font-weight: 400;
  color: var(--el-text-color-regular);
}

.sub,
.aside {
  font-size: 12px;
}

.danger,
.passed {
  font-weight: 600;
  color: var(--el-color-danger-dark-2);
}

.warning {
  color: var(--el-color-warning-dark-2);
}

.success {
  color: var(--el-color-success-dark-2);
}

.progress-detail {
  max-width: 360px;
  max-height: min(50vh, 350px);
  overflow-y: auto;
  line-height: 1.75;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
