<script setup lang="ts">
import type { FindingTiming, ReportForm, Row } from '@/api/quality'
import { isAnswered, types } from '@/api/quality'
import FindingReplyStatus from '../FindingReplyStatus.vue'
import { canAllowNormalReply, expectedLabel, hasDelayPlan, today } from '../replyTiming'

const props = defineProps<{
  form: ReportForm
  snapshot: Row
  timings: Record<string, FindingTiming>
  frozenOn?: string
  focusNo?: number
  canAdjust: boolean
  questions: { field: string; reason: string; label: string }[]
}>()
defineEmits<{ adjust: [index: number] }>()

const info = computed(() => [
  ['项目号', props.form.baseId],
  ['统计平台', props.snapshot.platformName || props.form.platformCode],
  ['专题负责人 · SD', props.snapshot.sdName],
  ['QC 审查员', props.snapshot.qcName],
  ['审核日期', props.form.reviewDate],
  ['发送给 SD 的日期', props.form.sentDate],
  ['回复截止日期', props.form.dueDate || 'NA']
])
const showChecks = computed(
  () =>
    props.form.items.some((item) => item.itemType === 'FOLDER') ||
    props.questions.some((q) => props.form[q.field] != null)
)
const findings = computed(() => {
  const items = new Map(props.form.items.map((item) => [item.itemKey, item]))
  const asOf = props.frozenOn || today()
  return props.form.findings.map((row) => {
    const answered = isAnswered(row)
    const timing = props.timings[row.findingKey]
    const item = row.itemKey ? items.get(row.itemKey) : undefined
    return {
      row,
      item,
      answered,
      timing,
      registered: hasDelayPlan(row),
      expected: !answered && timing?.expectedDatePassed ? expectedLabel(row.expectedDate, asOf) : ''
    }
  })
})
</script>

<template>
  <article class="detail">
    <dl class="info">
      <div v-for="[label, value] in info" :key="label">
        <dt>{{ label }}</dt>
        <dd>{{ value || '—' }}</dd>
      </div>
      <div v-if="form.hasFinding">
        <dt>指定回复人</dt>
        <dd>{{ form.response?.names || '—' }}</dd>
      </div>
    </dl>
    <h3
      >审核内容 <small>{{ form.items.length }} 项</small></h3
    >
    <div v-for="item in form.items" :key="item.itemKey" class="reviewed">
      <b>{{ types[item.itemType] }}</b>
      <p>{{ item.content }}</p>
    </div>
    <template v-if="showChecks">
      <h3>记录本检查</h3>
      <div v-for="q in questions" :key="q.field" class="check">
        <span>{{ q.label }}</span>
        <b :class="{ negative: form[q.field] === false }">
          {{ form[q.field] == null ? '未填写' : form[q.field] ? '是' : '否' }}
        </b>
        <p v-if="form[q.field] === false && form[q.reason]">原因　{{ form[q.reason] }}</p>
      </div>
    </template>
    <h3>
      发现项
      <small v-if="findings.length">共 {{ findings.length }} 条</small>
      <small v-else>无发现项</small>
    </h3>
    <section
      v-for="({ row, item, answered, timing, registered, expected }, i) in findings"
      :id="'qc-finding-' + (i + 1)"
      :key="row.findingKey"
      class="finding"
      :class="{ focused: focusNo === i + 1 }"
    >
      <header>
        <b>发现项 {{ i + 1 }}</b>
        <el-tag v-if="item" size="small" type="info">{{ types[item.itemType] }}</el-tag>
        <FindingReplyStatus
          :row="row"
          :timing="timing"
          :due-date="form.dueDate"
          :frozen-on="frozenOn"
        />
        <el-button
          v-if="canAdjust && canAllowNormalReply(row, timing)"
          link
          type="primary"
          @click="$emit('adjust', i)"
        >
          允许改为正常回复
        </el-button>
      </header>
      <p v-if="item" class="context">关联审核内容　{{ item.content }}</p>
      <p class="description">{{ row.description }}</p>
      <div
        v-if="registered || timing?.missingDelay || (!answered && timing?.overdue)"
        class="delay"
      >
        <template v-if="registered">
          <span>预计完成日期　{{ row.expectedDate }}</span>
          <el-tag v-if="expected" type="danger" size="small">{{ expected }}</el-tag>
          <p>延期原因　{{ row.overdueReason }}</p>
        </template>
        <span v-else-if="frozenOn">此版本尚未登记延期信息。</span>
        <span v-else>尚未登记延期。项目组需在「发现项回复」填写预计完成日期和延期原因，保存后才列入报告延期表。</span>
      </div>
      <div v-if="answered || row.adjustmentReason" class="reply">
        <template v-if="answered">
          <header>
            <b>回复</b>
            <span>{{ row.replyAuthor }}</span>
            <small
              >{{
                row.firstAnsweredAt && row.firstAnsweredAt !== row.answeredAt
                  ? '最近修改'
                  : '回复时间'
              }}　{{ row.answeredAt }}</small
            >
          </header>
          <p>{{ row.reply }}</p>
        </template>
        <p v-if="row.adjustmentReason" class="context">QC 操作原因　{{ row.adjustmentReason }}</p>
      </div>
    </section>
  </article>
</template>

<style scoped>
.detail {
  line-height: 1.65;
  color: var(--el-text-color-primary);
}
.info {
  display: grid;
  padding: 14px 18px;
  margin: 0;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px 24px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
}
dt,
small,
.context {
  font-size: 13px;
  font-weight: 400;
  color: var(--el-text-color-regular);
}
dd,
p {
  margin: 0;
  white-space: pre-wrap;
}
dd {
  font-weight: 600;
}
h3 {
  margin: 18px 0 6px;
  font-size: 16px;
}
h3 small {
  margin-left: 8px;
}
.reviewed,
.check {
  display: grid;
  align-items: baseline;
  padding: 8px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  grid-template-columns: 110px minmax(0, 1fr);
}
.check {
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 4px 12px;
}
.check p {
  color: var(--el-text-color-regular);
  grid-column: 1/-1;
}
.negative {
  color: var(--el-color-danger);
}
.finding {
  padding: 14px 18px;
  margin-top: 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
}
.focused {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 2px var(--el-color-primary-light-8);
}
header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 12px;
}
header .el-button {
  margin-left: auto;
}
.context,
.reply p {
  margin-top: 6px;
}
.description {
  margin: 10px 0;
}
.delay {
  padding: 10px 14px;
  margin-bottom: 12px;
  background: var(--el-fill-color-light);
  border-radius: 4px;
}
.delay .el-tag {
  margin-left: 12px;
  color: var(--el-color-danger-dark-2);
}
.reply {
  padding-top: 10px;
  border-top: 1px solid var(--el-border-color-lighter);
}
@media (max-width: 800px) {
  header .finding-status {
    order: 1;
    flex-basis: 100%;
  }
  .info {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .reviewed {
    grid-template-columns: 1fr;
  }
}
</style>
