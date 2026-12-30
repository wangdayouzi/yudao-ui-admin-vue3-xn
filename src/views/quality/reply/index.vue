<script setup lang="ts">
import type { FindingTiming, Row, ReportForm } from '@/api/quality'
import type { ReplyScope } from '../replyScope'
import dayjs from 'dayjs'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getReview, writeReview, types, isAnswered, overdueTypes } from '@/api/quality'
import { checkPermi } from '@/utils/permission'
import ReplyProgress from '../ReplyProgress.vue'
import ReplyScopeFilter from '../ReplyScopeFilter.vue'
import FindingLocator from '../FindingLocator.vue'
import { incompatibleProgress, matchingNumbers } from '../replyScope'
import FindingReplyStatus from '../FindingReplyStatus.vue'
import { expectedLabel, hasDelayPlan, today } from '../replyTiming'
import UserSelect from '../QualityUserSelect.vue'
import { provideQualityUsers } from '../useQualityUsers'
import { onQualityList, provideQualityTenant } from '../useQualityTenant'
defineOptions({ name: 'QualityReply' })
const { tenantActive, isCurrent } = provideQualityTenant()
provideQualityUsers(isCurrent)
const canSubmit = computed(() => checkPermi(['quality:reply:submit']))
const defaults = (): Row => ({})
const filters = ref(defaults())
const applied = ref(defaults())
const pageNo = ref(1),
  pageSize = ref(20),
  total = ref(0)
const rows = ref<Row[]>([])
const loading = ref(false),
  saving = ref(false),
  visible = ref(false)
const active = ref<Row>()
const replies = ref<Record<string, string>>({})
const issues = ref<HTMLElement>()
const delays = ref<Record<string, { expectedDate: string; overdueReason: string }>>({})
// 新选择只在当前弹窗有效。已登记的计划和实际逾期不能通过切换选项清空。
const plans = ref<Record<string, boolean>>({})
const attempted = ref(false)
const stale = ref(false)
const form = computed<ReportForm | undefined>(() => active.value?.version.snapshot.form)
const lines = computed(() =>
  (form.value?.findings || []).map((row) => ({
    ...row,
    reply: isAnswered(row) ? row.reply : '',
    registered: hasDelayPlan(row),
    timing: active.value?.findingTimings?.[row.findingKey] as FindingTiming | undefined
  }))
)
const replyStatus = computed(() => {
  const pending = lines.value.filter((row) => !row.reply)
  const count = lines.value.length - pending.length
  if (!count) return '待回复'
  return count < lines.value.length ? '部分回复' : '已回复'
})
const matchNos = computed(() =>
  matchingNumbers(applied.value.replyScope, form.value, active.value?.findingTimings)
)
const focusNo = ref<number>()
function locate(no?: number) {
  focusNo.value = no
  if (no)
    issues.value?.querySelector('#reply-finding-' + (no - 1))?.scrollIntoView({ block: 'center' })
}
const replyActions: Record<string, string> = {
  待回复: '回复',
  部分回复: '继续回复',
  已回复: '修改'
}
type ReplyRow = (typeof lines.value)[number]
function delayRequired(row: ReplyRow) {
  return !!(row.timing?.overdue || row.timing?.missingDelay || row.registered)
}
function isDeferred(row: ReplyRow) {
  return delayRequired(row) || !!plans.value[row.findingKey]
}
const changedLines = computed(() =>
  lines.value.filter((row) => {
    const key = row.findingKey
    if ((row.reply || '').trim() !== replies.value[key]?.trim()) return true
    if (!isDeferred(row)) return false
    if (!row.registered && plans.value[key]) return true
    return (
      (delays.value[key]?.expectedDate || '') !== (row.expectedDate || '') ||
      delays.value[key]?.overdueReason.trim() !== (row.overdueReason || '').trim()
    )
  })
)
const clearedReply = computed(() =>
  lines.value.some((row) => row.reply && !replies.value[row.findingKey]?.trim())
)
function dateError(date: string, row: ReplyRow) {
  if (!date) return '请选择预计完成日期'
  if (date === row.expectedDate) return ''
  if (date < today()) return '预计完成日期不能早于今天'
  if (form.value?.dueDate && date <= form.value.dueDate) {
    return '提前登记的预计完成日期须晚于回复截止日期'
  }
  return ''
}
// 只校验本次操作的行。尚未处理的发现项由其他回复人继续处理。
const errors = computed(() => {
  const issues: Record<string, { date: string; reason: string }> = {}
  for (const row of changedLines.value) {
    if (!isDeferred(row)) continue
    const delay = delays.value[row.findingKey]
    const date = dateError(delay.expectedDate, row)
    const reason = !delay.overdueReason.trim() ? '请填写延期原因' : ''
    if (date || reason) issues[row.findingKey] = { date, reason }
  }
  return issues
})
const savingDelayOnly = computed(
  () =>
    changedLines.value.length > 0 &&
    changedLines.value.every(
      (row) => isDeferred(row) && (row.reply || '').trim() === replies.value[row.findingKey].trim()
    )
)
let request = 0
async function load(): Promise<void> {
  if (!isCurrent()) return
  const seq = ++request
  loading.value = true
  try {
    const data = await getReview('reply-page', {
      ...applied.value,
      pageNo: pageNo.value,
      pageSize: pageSize.value
    })
    if (seq !== request || !isCurrent()) return
    total.value = data.total
    rows.value = data.list
    const lastPage = Math.max(1, Math.ceil(data.total / pageSize.value))
    if (pageNo.value > lastPage) {
      pageNo.value = lastPage
      await load()
    }
  } catch (error) {
    if (seq === request) {
      rows.value = []
      total.value = 0
      throw error
    }
  } finally {
    if (seq === request) loading.value = false
  }
}
function changeScope(scope: ReplyScope) {
  if (scope) filters.value.replyScope = scope
  else delete filters.value.replyScope
  if (incompatibleProgress(scope, filters.value.replyStatus)) delete filters.value.replyStatus
  search()
}
function search() {
  applied.value = { ...filters.value, replyStatus: filters.value.replyStatus || undefined }
  pageNo.value = 1
  load()
}
function reset() {
  filters.value = defaults()
  search()
}
async function open(row: Row) {
  if (loading.value || saving.value || visible.value) return
  const seq = ++request
  loading.value = true
  try {
    const detail = await getReview('reply-detail', { reviewId: row.reviewId })
    if (seq !== request || !isCurrent()) return
    active.value = detail
    replies.value = Object.fromEntries(lines.value.map((row) => [row.findingKey, row.reply || '']))
    delays.value = Object.fromEntries(
      lines.value.map((row) => [
        row.findingKey,
        {
          expectedDate: row.expectedDate || '',
          overdueReason: row.overdueReason || ''
        }
      ])
    )
    plans.value = {}
    attempted.value = false
    stale.value = false
    focusNo.value = matchNos.value[0]
    visible.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
async function close() {
  if (saving.value) return
  if (
    changedLines.value.length &&
    !(await ElMessageBox.confirm('放弃尚未保存的回复和延期信息？', '提示').then(
      () => true,
      () => false
    ))
  )
    return
  visible.value = false
}
async function submit() {
  const current = active.value
  if (!isCurrent() || !canSubmit.value || !visible.value || !current || saving.value) return
  if (stale.value || clearedReply.value || !changedLines.value.length) return
  saving.value = true
  try {
    // 跨天时锁版本不会变化。只刷新服务端判定，保留按发现项填写的回复和延期信息。
    const latest = await getReview('reply-detail', { reviewId: current.review.id })
    if (!isCurrent() || !visible.value || active.value !== current || !canSubmit.value) return
    if (
      latest.review.id !== current.review.id ||
      latest.review.lockVersion !== current.review.lockVersion ||
      latest.version.id !== current.version.id
    ) {
      stale.value = true
      return
    }
    current.findingTimings = latest.findingTimings
    await saveChanges(current.review)
  } finally {
    saving.value = false
  }
}
async function saveChanges(review: Row) {
  attempted.value = true
  const invalid = lines.value.findIndex((row) => errors.value[row.findingKey])
  if (invalid >= 0) {
    const issue = errors.value[lines.value[invalid].findingKey]
    await nextTick()
    issues.value?.querySelector('#reply-finding-' + invalid)?.scrollIntoView({ block: 'center' })
    return ElMessage.warning('发现项 ' + (invalid + 1) + '，' + (issue.date || issue.reason))
  }
  const delayOnly = savingDelayOnly.value
  const updates = changedLines.value.map((row) => {
    const { findingKey, reply } = row
    const text = replies.value[findingKey].trim()
    // 仅补延期信息时保留已提交的回复原文，避免无意修改原回复人的内容。
    const answer = { findingKey, reply: reply && reply.trim() === text ? reply : text }
    if (!isDeferred(row)) return answer
    const delay = delays.value[findingKey]
    return {
      ...answer,
      expectedDate: delay.expectedDate,
      overdueReason: delay.overdueReason.trim()
    }
  })
  await writeReview('answer', {
    reviewId: review.id,
    lockVersion: review.lockVersion,
    replies: updates
  })
  if (!isCurrent()) return
  visible.value = false
  const completed = lines.value.every((item) => replies.value[item.findingKey]?.trim())
  const registered = delayOnly && changedLines.value.some((item) => !item.reply)
  const saved = delayOnly ? '已保存延期信息' : '已保存 ' + updates.length + ' 条发现项'
  if (registered && applied.value.replyScope === 'PENDING') {
    ElMessage.success('已保存延期信息，可在「' + overdueTypes.DEFERRING + '」继续回复')
  } else if (completed && (applied.value.replyScope || applied.value.replyStatus)) {
    ElMessage.success('本报告已全部回复，重置筛选后可查看')
  } else {
    ElMessage.success(saved)
  }
  await load()
}
onQualityList(() => {
  if (!visible.value && !saving.value) return load()
})
</script>
<template>
  <el-alert
    v-if="!tenantActive"
    type="warning"
    :closable="false"
    title="租户已切换，请刷新页面后继续。"
  />
  <ContentWrap v-else>
    <el-form inline class="search" @submit.prevent="search">
      <el-form-item>
        <ReplyScopeFilter
          :model-value="filters.replyScope || ''"
          @update:model-value="changeScope"
        />
      </el-form-item>
      <el-form-item label="项目号"
        ><el-input
          v-model.trim="filters.baseId"
          clearable
          placeholder="输入项目号"
          style="width: 165px"
      /></el-form-item>
      <el-form-item label="报告编号"
        ><el-input
          v-model.trim="filters.reportNo"
          clearable
          placeholder="输入报告编号"
          style="width: 200px"
      /></el-form-item>
      <el-form-item label="QC"
        ><UserSelect v-model="filters.qcUserId" style="width: 160px"
      /></el-form-item>
      <el-form-item label="回复进度"
        ><el-select v-model="filters.replyStatus" placeholder="全部" style="width: 125px">
          <el-option label="全部" value="" />
          <el-option
            v-for="(_, state) in replyActions"
            :key="state"
            :value="state"
            :disabled="incompatibleProgress(filters.replyScope, state)"
          />
        </el-select>
      </el-form-item>
      <el-form-item
        ><el-button native-type="submit" type="primary"
          ><Icon icon="ep:search" class="mr-5px" />查询</el-button
        ><el-button @click="reset">重置</el-button></el-form-item
      >
    </el-form>
  </ContentWrap>
  <ContentWrap v-if="tenantActive">
    <el-table
      :data="rows"
      v-loading="loading"
      stripe
      row-key="reviewId"
      empty-text="暂无符合条件的回复任务"
    >
      <el-table-column label="报告编号" min-width="202">
        <template #default="{ row }">
          <el-button link type="primary" @click="open(row)">{{ row.reportNo }}</el-button>
          <div class="secondary">{{ row.platformName }}</div>
        </template>
      </el-table-column>
      <el-table-column label="回复进度" width="226">
        <template #default="{ row }"
          ><ReplyProgress :row="row" :scope="applied.replyScope"
        /></template>
      </el-table-column>
      <el-table-column label="指定回复人" prop="replyNames" min-width="135" show-overflow-tooltip />
      <el-table-column label="SD" prop="sdName" min-width="92" show-overflow-tooltip />
      <el-table-column label="QC" prop="qcName" min-width="92" show-overflow-tooltip />
      <el-table-column label="发送日期" prop="sentDate" width="120" />
      <el-table-column label="最近回复" min-width="160">
        <template #default="{ row }">
          <span>{{ row.replyAuthor || '—' }}</span>
          <div v-if="row.answeredAt" class="secondary" :title="row.answeredAt">{{
            row.answeredAt.slice(0, 16)
          }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" fixed="right" width="126"
        ><template #default="{ row }"
          ><el-button type="primary" link @click="open(row)">{{
            !canSubmit
              ? '查看'
              : row.missingDelayCount > 0
                ? '补充延期信息'
                : replyActions[row.replyStatus]
          }}</el-button></template
        ></el-table-column
      >
    </el-table>
    <Pagination v-model:page="pageNo" v-model:limit="pageSize" :total="total" @pagination="load" />
  </ContentWrap>
  <el-drawer
    v-if="tenantActive"
    v-model="visible"
    :title="'发现项回复 · ' + replyStatus"
    size="min(760px, 95vw)"
    @opened="locate(focusNo)"
    :before-close="close"
    destroy-on-close
  >
    <template #header>
      <div class="reply-header">
        <b>发现项回复 · {{ replyStatus }}</b>
        <FindingLocator
          v-if="applied.replyScope"
          :scope="applied.replyScope"
          :numbers="matchNos"
          :current="focusNo"
          @locate="locate"
        />
      </div>
    </template>
    <template v-if="active && form?.response">
      <el-descriptions :column="2" border>
        <el-descriptions-item label="报告编号" :span="2">{{
          active.review.reportNo
        }}</el-descriptions-item>
        <el-descriptions-item label="专题负责人">{{
          active.version.snapshot.sdName
        }}</el-descriptions-item>
        <el-descriptions-item label="QC 审查员">{{
          active.version.snapshot.qcName
        }}</el-descriptions-item>
        <el-descriptions-item label="指定回复人">{{ form.response.names }}</el-descriptions-item>
        <el-descriptions-item label="回复截止日期">{{ form.dueDate }}</el-descriptions-item>
      </el-descriptions>
      <h3>发现项（{{ lines.length }}）</h3>
      <div ref="issues">
        <div
          class="issue"
          :class="{ focused: focusNo === i + 1 }"
          v-for="(item, i) in lines"
          :key="item.findingKey"
          :id="'reply-finding-' + i"
        >
          <b
            >{{ i + 1 }}．{{ types[item.findingType || ''] }} ·
            {{ form.items.find((x) => x.itemKey === item.itemKey)?.content }}</b
          >
          <div class="reply-timing">
            <FindingReplyStatus :row="item" :timing="item.timing" :due-date="form.dueDate" />
          </div>
          <p>{{ item.description }}</p>
          <el-radio-group
            v-if="canSubmit"
            class="mb-12px"
            :aria-label="'发现项 ' + (i + 1) + ' 回复方式'"
            :model-value="isDeferred(item)"
            :disabled="saving || stale"
            @change="plans[item.findingKey] = $event === true"
          >
            <el-radio-button :value="false" :disabled="delayRequired(item)">正常回复</el-radio-button>
            <el-radio-button :value="true">延期回复</el-radio-button>
          </el-radio-group>
          <template v-if="isDeferred(item)">
            <p v-if="canSubmit && item.timing?.overdue && !item.registered" class="late">
              本条已逾期，须填写预计完成日期和延期原因。特殊情况可联系 QC，在报告详情中选择「允许改为正常回复」。
            </p>
            <p v-if="!item.reply && item.timing?.expectedDatePassed" class="late">
              {{ expectedLabel(item.expectedDate) }}（原定 {{ item.expectedDate }}）
            </p>
            <p v-if="item.reply && item.timing?.missingDelay" class="late">
              已有回复，仍需补充预计完成日期和延期原因。
            </p>
            <el-form v-if="canSubmit" label-position="top" class="delay" @submit.prevent>
              <el-form-item
                required
                label="预计完成日期"
                :error="attempted ? errors[item.findingKey]?.date : ''"
              >
                <el-date-picker
                  v-model="delays[item.findingKey].expectedDate"
                  type="date"
                  value-format="YYYY-MM-DD"
                  placeholder="选择日期"
                  :disabled="saving || stale"
                  :disabled-date="(day: Date) => !!dateError(dayjs(day).format('YYYY-MM-DD'), item)"
                />
              </el-form-item>
              <el-form-item
                required
                label="延期原因"
                :error="attempted ? errors[item.findingKey]?.reason : ''"
              >
                <el-input
                  v-model="delays[item.findingKey].overdueReason"
                  type="textarea"
                  :autosize="{ minRows: 2 }"
                  maxlength="32767"
                  :readonly="saving || stale"
                  placeholder="填写本条发现项的延期原因"
                />
              </el-form-item>
            </el-form>
            <template v-else>
              <p>预计完成日期　{{ item.expectedDate || '待补充' }}</p>
              <p>延期原因　{{ item.overdueReason || '待补充' }}</p>
            </template>
          </template>
          <div v-if="item.reply" class="reply-info">
            {{
              item.firstAnsweredAt && item.firstAnsweredAt !== item.answeredAt
                ? '最近修改'
                : '回复'
            }}　{{ item.replyAuthor }}　{{ item.answeredAt }}
          </div>
          <div v-else-if="canSubmit && isDeferred(item)" class="reply-info">
            {{
              item.registered
                ? '问题解决后须填写回复，提交后才算已回复。'
                : '可先保存延期信息，问题解决后须填写回复。'
            }}
          </div>
          <el-input
            v-if="canSubmit"
            v-model="replies[item.findingKey]"
            type="textarea"
            :autosize="{ minRows: 3 }"
            maxlength="32767"
            :readonly="saving || stale"
            :aria-label="'发现项 ' + (i + 1) + ' 回复'"
            :placeholder="isDeferred(item) ? '问题解决后填写回复' : '填写本条发现项的回复'"
          />
          <p v-else-if="item.reply">{{ item.reply }}</p>
          <p v-if="item.reply && !replies[item.findingKey]?.trim()" class="late">
            已提交的回复不能清空。
          </p>
        </div>
      </div>
    </template>
    <template #footer>
      <p v-if="stale" class="late"
        >报告或回复已更新。请先复制未保存的内容，再关闭并重新打开核对。</p
      >
      <el-button @click="close">关闭</el-button>
      <el-button
        v-if="canSubmit"
        type="primary"
        :loading="saving"
        :disabled="stale || !changedLines.length || clearedReply"
        @click="submit"
        >{{
          savingDelayOnly ? '保存延期信息' : replyStatus === '已回复' ? '保存修改' : '提交回复'
        }}</el-button
      ></template
    >
  </el-drawer>
</template>
<style scoped>
.search :deep(.el-form-item) {
  margin: 0 16px 12px 0;
}

.secondary {
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}

.late {
  color: var(--el-color-danger);
}

.issue {
  padding: 12px 16px;
  margin: 10px 0;
  background: var(--el-fill-color-light);
  border-radius: 6px;
  overflow-wrap: anywhere;
}

.issue.focused {
  box-shadow: 0 0 0 1px var(--el-color-primary);
}
.reply-header {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  align-items: center;
}
.issue p {
  margin: 8px 0;
  white-space: pre-wrap;
}

.delay {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(260px, 2fr);
  gap: 0 16px;
}

.delay :deep(.el-date-editor.el-input) {
  width: 100%;
}

@media (width <= 620px) {
  .delay {
    grid-template-columns: 1fr;
  }
}

.reply-info {
  margin-bottom: 6px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.reply-timing {
  margin-top: 6px;
}

h3 {
  margin: 22px 0 12px;
  font-size: 16px;
}
</style>
