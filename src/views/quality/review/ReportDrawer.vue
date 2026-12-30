<script setup lang="ts">
import type { FindingTiming, OverdueMode, QualityPlatform, ReportForm, Row } from '@/api/quality'
import type { ReplyScope } from '../replyScope'
import { hasDelayPlan } from '../replyTiming'
import { matchingNumbers } from '../replyScope'
import FindingLocator from '../FindingLocator.vue'
import { projectNumberError } from '../projectNumber'
import ReviewDetail from './ReviewDetail.vue'
import ReportDownload from './ReportDownload.vue'
import dayjs from 'dayjs'
import { ElMessage, ElMessageBox } from 'element-plus'
import UserSelect from '../QualityUserSelect.vue'
import { useQualityResponders } from '../useQualityUsers'
import { getTenantId, getVisitTenantId } from '@/utils/auth'
import { useUserStore } from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { getReview, writeReview, types, uuid, isAnswered } from '@/api/quality'
import ProjectSelect from '../ProjectSelect.vue'
import { isShanghaiTenant, recordSubmitDays, useQualityTenant } from '../useQualityTenant'
const isCurrent = useQualityTenant()

const props = defineProps<{ platforms: QualityPlatform[]; replyScope?: ReplyScope }>()
const emit = defineEmits(['changed'])
const user = useUserStore()
const { loadResponders, canRespond } = useQualityResponders()
function replyDeadline(sentDate?: string | null) {
  if (!sentDate) return undefined
  let day = dayjs(sentDate)
  if (!day.isValid()) return undefined
  let left = 5
  while (left > 0) {
    day = day.add(1, 'day')
    if (day.day() !== 0 && day.day() !== 6) left--
  }
  return day.format('YYYY-MM-DD')
}
function empty(): ReportForm {
  const today = dayjs().format('YYYY-MM-DD')
  const visiting = getVisitTenantId()
  return {
    items: [],
    findings: [],
    reviewDate: today,
    sentDate: today,
    dueDate: replyDeadline(today),
    qcUserId: visiting && Number(visiting) !== Number(getTenantId()) ? undefined : user.getUser.id
  }
}
const visible = ref(false),
  busy = ref(false),
  readonly = ref(false),
  revision = ref(false)
const form = ref<ReportForm>(empty()),
  snapshot = ref<Row>({}),
  meta = ref<Row>({}),
  number = ref(''),
  version = ref(0),
  status = ref('')
const historyId = ref<number>(),
  focusNo = ref<number>()
const reason = ref(''),
  confirmVisible = ref(false)
const timings = ref<Record<string, FindingTiming>>({})
const matchNos = computed(() => matchingNumbers(props.replyScope, form.value, timings.value))
const frozenOn = ref<string>()
const currentPublished = ref(false)
const canAdjust = computed(
  () =>
    visible.value &&
    readonly.value &&
    currentPublished.value &&
    !historyId.value &&
    status.value === 'CONFIRMED' &&
    checkPermi(['quality:review:adjust-overdue'])
)
const adjustment = ref<{ index: number; key: string; mode: OverdueMode; reason: string }>()
const selectedFinding = computed(
  () => adjustment.value && form.value.findings[adjustment.value.index]
)
const adjustmentValid = computed(() => {
  const data = adjustment.value
  return (
    !!data &&
    data.key === selectedFinding.value?.findingKey &&
    data.mode !== (selectedFinding.value?.overdueMode || 'AUTO') &&
    !!data.reason.trim() &&
    data.reason.trim().length <= 300
  )
})
const folder = computed(() => form.value.items.some((x) => x.itemType === 'FOLDER'))
const allowDownload = computed(
  () =>
    version.value &&
    checkPermi(['quality:review:download']) &&
    (status.value !== 'VOID' || historyId.value)
)
function usesShanghaiForm(v?: Row) {
  // 已提交的内置版本沿用原版规则，草稿和自定义模板按访问租户判断。
  if (v && v.number > 0) {
    if (['v6', 'tpl1', 'tpl2', 'tpl3'].includes(v.templateVersion)) return false
    if (['tpl1-sh', 'tpl2-sh', 'tpl3-sh'].includes(v.templateVersion)) return true
  }
  return isShanghaiTenant()
}
const shanghaiForm = ref(usesShanghaiForm())
const submitDays = computed(() => recordSubmitDays(shanghaiForm.value))
const dueOptional = computed(() => shanghaiForm.value && form.value.hasFinding === false)
const questions = computed(() => [
  {
    field: 'submittedOnTime',
    reason: 'submitReason',
    label: `1. 记录是否在原始数据产生后的 ${submitDays.value} 个工作日内提交？`
  },
  {
    field: 'reviewedOnTime',
    reason: 'reviewReason',
    label: '2. QC 是否在原始数据产生后的 15 个工作日内完成审核？'
  },
  { field: 'pagesMatch', reason: 'pagesReason', label: '3. 打印系统页数是否匹配？' }
])
const title = computed(() => {
  if (readonly.value) return historyId.value ? '历史报告' : '审核报告详情'
  if (revision.value) return '修改审核报告'
  return meta.value.draftId ? '编辑审核草稿' : '新增审核报告'
})
const platformChosen = ref(false)
let original = ''
// A timeout can occur after the transaction has committed. An unchanged retry must
// reuse the same request id, especially before we know a new draft's review id.
let pendingWrite: { payload: string; id: string } | undefined
async function persist(action: string, data: Row) {
  const payload = JSON.stringify([action, data])
  if (pendingWrite?.payload !== payload) pendingWrite = { payload, id: uuid() }
  const result = await writeReview(action, { ...data, requestId: pendingWrite.id })
  pendingWrite = undefined
  return result
}
async function ask(message: string) {
  return ElMessageBox.confirm(message, '提示', { type: 'warning' }).then(
    () => true,
    () => false
  )
}
async function beforeClose(done: () => void) {
  if (
    !busy.value &&
    (readonly.value ||
      (original === JSON.stringify(form.value) && !reason.value.trim()) ||
      (await ask('尚有未保存的修改，确认离开？')))
  )
    done()
}
function close() {
  beforeClose(() => {
    visible.value = false
  })
}
function addItem() {
  form.value.items.push({ itemKey: uuid(), itemType: 'DTS', content: '' })
}
function move<T>(rows: T[], index: number, offset: number) {
  rows.splice(index + offset, 0, rows.splice(index, 1)[0])
}
function syncTypes() {
  for (const f of form.value.findings) {
    const t = form.value.items.find((i) => i.itemKey === f.itemKey)?.itemType
    f.findingType = t === 'FOLDER' ? 'OTHER' : t
  }
}
function addFinding() {
  const index = form.value.findings.push({ findingKey: uuid(), description: '' })
  focusNo.value = undefined
  nextTick(() =>
    paper.value?.querySelector('#qc-finding-' + index)?.scrollIntoView({ block: 'nearest' })
  )
}
async function removeFinding(i: number) {
  if (await ask('删除第 ' + (i + 1) + ' 条发现？')) form.value.findings.splice(i, 1)
}
function changeType(i: number, v: string) {
  form.value.items[i].itemType = v
  syncTypes()
}
function deleteItem(i: number) {
  if (form.value.findings.some((f) => f.itemKey === form.value.items[i].itemKey))
    return ElMessage.warning('请先重新关联对应发现项')
  form.value.items.splice(i, 1)
}
async function answer(q: (typeof questions.value)[number], v: unknown) {
  if (v !== false && form.value[q.reason] && !(await ask('切换后将清空本题理由，是否继续？')))
    return
  form.value[q.field] = v
  if (v !== false) delete form.value[q.reason]
}
function assignResponders(f: ReportForm) {
  f.response = { required: true, userIds: f.response?.userIds || [] }
}
function changeSD(value: number | number[] | undefined) {
  form.value.sdUserId = Array.isArray(value) ? value[0] : value
}
async function chooseFinding(v: unknown) {
  const f = form.value
  if (v === false) {
    if (f.findings.length && !(await ask('确认清空所有发现项和对应回复？'))) return
    f.findings = []
    delete f.response
  } else {
    if (dueOptional.value && !f.dueDate) f.dueDate = replyDeadline(f.sentDate)
    assignResponders(f)
  }
  f.hasFinding = Boolean(v)
  // 先让表单进入有发现项的状态，新增首行时 nextTick 才能定位到已渲染的输入框。
  if (f.hasFinding && !f.findings.length) addFinding()
}
function updateProject(value?: string) {
  if (form.value.baseId === value || busy.value || readonly.value || revision.value) return
  form.value.baseId = value
  if (!platformChosen.value) form.value.platformCode = undefined
}
function selectProject(p?: Row) {
  if (
    !p ||
    p.baseId !== form.value.baseId ||
    platformChosen.value ||
    busy.value ||
    readonly.value ||
    revision.value
  )
    return
  if (props.platforms.some((option) => option.value === p.platformCode))
    form.value.platformCode = p.platformCode
}
function selectPlatform(value?: string) {
  platformChosen.value = !!value
  form.value.platformCode = value
}
function isEditableVersion(row: Row, { review, version }: Row) {
  if (review.status !== row.status || review.lockVersion !== row.lockVersion) return false
  if (row.status === 'DRAFT') return version.status === 'EDITING' && version.id === row.draftId
  return (
    row.status === 'CONFIRMED' && version.status === 'EFFECTIVE' && version.id === review.current
  )
}
function displayDetail(detail: Row, row: Row) {
  const { review, version: v } = detail
  meta.value = { reviewId: row.reviewId, lockVersion: review.lockVersion }
  timings.value = detail.findingTimings || {}
  frozenOn.value = v.frozenOn
  currentPublished.value =
    v.status === 'EFFECTIVE' &&
    review.current === v.id &&
    (!row.allowedActions || row.allowedActions.includes('adjust-overdue'))
  snapshot.value = v.snapshot
  shanghaiForm.value = usesShanghaiForm(v)
  form.value = v.snapshot.form
  number.value = review.reportNo
  version.value = v.number
  status.value = review.status
}
function adjust(index: number) {
  if (!isCurrent() || !canAdjust.value || busy.value || adjustment.value) return
  const row = form.value.findings[index]
  if (!row || !timings.value[row.findingKey] || isAnswered(row) || hasDelayPlan(row)) return
  adjustment.value = { index, key: row.findingKey, mode: row.overdueMode || 'AUTO', reason: '' }
}
async function saveAdjustment() {
  const data = adjustment.value
  if (!isCurrent() || !canAdjust.value || !adjustmentValid.value || !data || busy.value) return
  const { reviewId, lockVersion } = meta.value
  busy.value = true
  try {
    await writeReview('adjust-overdue', {
      reviewId,
      lockVersion,
      findingKey: data.key,
      mode: data.mode,
      reason: data.reason.trim()
    })
    if (!isCurrent()) return
    adjustment.value = undefined
    ElMessage.success('逾期判定已调整')
    emit('changed')
    try {
      const detail = await getReview('get', { reviewId })
      if (isCurrent()) displayDetail(detail, { reviewId })
    } catch (error) {
      visible.value = false
      throw error
    }
  } finally {
    busy.value = false
  }
}
async function open(row?: Row, edit = false, versionId?: number) {
  if (!isCurrent() || busy.value || visible.value || confirmVisible.value) return
  if (edit && versionId) return
  busy.value = true
  try {
    pendingWrite = undefined
    attempted.value = false
    platformChosen.value = false
    readonly.value = !!row && !edit
    if (!readonly.value) {
      await loadResponders()
      if (!isCurrent()) return
    }
    historyId.value = versionId
    focusNo.value = row?.findingNo
    meta.value = {}
    snapshot.value = {}
    form.value = empty()
    shanghaiForm.value = usesShanghaiForm()
    number.value = ''
    revision.value = false
    timings.value = {}
    frozenOn.value = undefined
    currentPublished.value = false
    adjustment.value = undefined
    version.value = 0
    status.value = ''
    reason.value = ''
    if (row) {
      const query: Row = { reviewId: row.reviewId }
      if (edit && row.status === 'DRAFT') query.draftId = row.draftId
      if (versionId) query.versionId = versionId
      const detail = await getReview('get', query)
      if (!isCurrent()) return
      if (edit && !isEditableVersion(row, detail)) {
        emit('changed')
        return ElMessage.warning('报告已更新，请重新选择后修改')
      }
      if (row.findingNo && row.versionId !== detail.version.id) {
        focusNo.value = undefined
        ElMessage.warning('报告已更新，已打开最新版本，请重新核对发现项')
      }
      displayDetail(detail, row)
      if (!edit && !versionId && props.replyScope) focusNo.value = matchNos.value[0]
      if (edit) {
        revision.value = row.status === 'CONFIRMED'
        if (revision.value) meta.value.versionId = detail.version.id
        else meta.value.draftId = row.draftId
        if (form.value.hasFinding) assignResponders(form.value)
      }
    } else addItem()
    original = JSON.stringify(form.value)
    visible.value = true
  } finally {
    busy.value = false
  }
}
function locate(no: number) {
  focusNo.value = no
  focusFinding()
}
function focusFinding() {
  if (focusNo.value)
    paper.value?.querySelector('#qc-finding-' + focusNo.value)?.scrollIntoView({ block: 'center' })
}
const attempted = ref(false)
const paper = ref<HTMLElement>()
const errors = computed(() => {
  const f = form.value
  const result: Record<string, string> = {}
  const projectError = projectNumberError(f.baseId)
  if (projectError) result.project = projectError
  if (!f.platformCode) result.platform = '请选择统计平台'
  if (!f.sdUserId) result.sd = '请选择专题负责人'
  if (!f.items.length) result.items = '请添加审核内容'
  f.items.forEach((item, i) => {
    if (!item.content?.trim()) result['item' + i] = '请填写第 ' + (i + 1) + ' 条审核内容'
  })
  if (!f.reviewDate) result.review = '请选择审核日期'
  if (!f.qcUserId) result.qc = '请选择 QC 审查员'
  if (!f.sentDate) result.sent = '请选择发送日期'
  else if (f.reviewDate && f.sentDate < f.reviewDate) result.sent = '发送日期不能早于审核日期'
  if (!f.dueDate) {
    if (!dueOptional.value) result.due = '请选择回复截止日期'
  } else if (f.sentDate && f.dueDate < f.sentDate) result.due = '回复截止日期不能早于发送日期'
  for (const q of questions.value) {
    const submission = q.field === 'submittedOnTime'
    if (folder.value && f[q.field] == null)
      result[q.field] = submission
        ? `请选择记录是否在原始数据产生后的 ${submitDays.value} 个工作日内提交`
        : '请选择是或否'
    if (f[q.field] === false && !f[q.reason]?.trim())
      result[q.field] = submission
        ? `请填写记录未在 ${submitDays.value} 个工作日内提交的理由`
        : '请填写选择否的理由'
  }
  if (f.hasFinding == null) result.hasFinding = '请选择有无发现项'
  if (f.hasFinding) {
    if (!f.response?.userIds?.length) result.people = '请指定至少一名回复人'
    else if (f.response.userIds.some((id) => !canRespond(id)))
      result.people = '请移除已停用或无回复权限的人员，重新指定回复人'
    if (!f.findings.length) result.findings = '请添加至少一条发现项'
    f.findings.forEach((row, i) => {
      if (!row.itemKey) result['link' + i] = '请为发现项 ' + (i + 1) + ' 关联审核内容'
      if (!row.description?.trim())
        result['description' + i] = '请填写发现项 ' + (i + 1) + ' 的描述'
    })
  }
  return result
})
function error(key: string) {
  return attempted.value && !readonly.value ? errors.value[key] || '' : ''
}
async function locateError() {
  await nextTick()
  const target = paper.value?.querySelector<HTMLElement>('.is-error, .invalid')
  target?.scrollIntoView({ block: 'center' })
  target
    ?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled])')
    ?.focus({ preventScroll: true })
}
// QC 只提交发现项和指派名单，回复及署名由服务端按原发现项保留。
function reviewPayload(f: ReportForm) {
  return {
    ...f,
    response: f.hasFinding ? { required: true, userIds: f.response?.userIds } : undefined,
    findings: f.findings.map(({ findingKey, itemKey, findingType, description }) => ({
      findingKey,
      itemKey,
      findingType,
      description
    }))
  }
}
async function save(submit: boolean) {
  if (!isCurrent() || busy.value || readonly.value) return
  attempted.value = true
  if (Object.keys(errors.value).length) {
    await locateError()
    return ElMessage.warning(Object.values(errors.value)[0])
  }
  busy.value = true
  try {
    if (revision.value) {
      await persist('update-confirmed', {
        ...meta.value,
        form: reviewPayload(form.value),
        reason: reason.value.trim()
      })
      if (!isCurrent()) return
      ElMessage.success('修改已保存')
      visible.value = false
      emit('changed')
      return
    }
    const saved = await persist('save-draft', {
      ...meta.value,
      form: reviewPayload(form.value)
    })
    if (!isCurrent()) return
    meta.value = {
      reviewId: saved.reviewId,
      draftId: saved.draftId,
      lockVersion: saved.lockVersion
    }
    original = JSON.stringify(form.value)
    emit('changed')
    if (!submit) {
      ElMessage.success('草稿已保存')
      visible.value = false
      return
    }
    confirmVisible.value = true
  } finally {
    busy.value = false
  }
}
async function submitDraft(row: Row) {
  if (!isCurrent() || busy.value || visible.value || confirmVisible.value) return
  if (row.status !== 'DRAFT' || !row.draftId) return
  busy.value = true
  try {
    pendingWrite = undefined
    await loadResponders()
    if (!isCurrent()) return
    const { reviewId, draftId } = row
    const detail = await getReview('get', { reviewId, draftId })
    if (!isCurrent()) return
    if (!isEditableVersion(row, detail)) {
      emit('changed')
      return ElMessage.warning('草稿已更新，请核对后重新提交')
    }
    displayDetail(detail, row)
    meta.value.draftId = draftId
    revision.value = false
    const msg = Object.values(errors.value)[0]
    if (msg) return ElMessage.warning(msg + '，请编辑后再提交')
    confirmVisible.value = true
  } finally {
    busy.value = false
  }
}
async function confirm() {
  if (!isCurrent() || busy.value || !confirmVisible.value || !meta.value.draftId) return

  busy.value = true
  try {
    const result = await persist('confirm', meta.value)
    if (!isCurrent()) return
    ElMessage.success(result.reportNo + ' 已生效')
    confirmVisible.value = false
    visible.value = false
    emit('changed')
  } finally {
    busy.value = false
  }
}
defineExpose({ open, submitDraft })
</script>
<template>
  <Dialog
    v-model="visible"
    :title="title"
    width="min(1100px, 96vw)"
    scroll
    max-height="min(76vh, calc(100vh - 165px))"
    append-to-body
    :before-close="beforeClose"
    :close-on-press-escape="!busy"
    @opened="focusFinding"
  >
    <template #title>
      <div class="report-title">
        <b>{{ title }}</b>
        <span v-if="number" :title="number">{{ number }}</span>
        <el-tag v-if="version" size="small" :type="historyId ? 'info' : 'primary'"
          >V{{ version }}</el-tag
        >
        <el-tag v-if="status === 'VOID'" size="small" type="danger">已作废</el-tag>
        <FindingLocator
          v-if="replyScope && readonly && !historyId"
          :scope="replyScope"
          :numbers="matchNos"
          :current="focusNo"
          @locate="locate"
        />
      </div>
    </template>
    <div ref="paper" v-loading="busy" class="paper">
      <ReviewDetail
        v-if="readonly"
        :form="form"
        :snapshot="snapshot"
        :questions="questions"
        :timings="timings"
        :frozen-on="frozenOn"
        :focus-no="focusNo"
        :can-adjust="canAdjust"
        @adjust="adjust"
      />
      <el-form v-else label-position="top" :disabled="busy" @submit.prevent>
        <section>
          <h3>项目信息</h3>
          <div class="fields">
            <el-form-item label="项目号" required :error="error('project')">
              <el-input v-if="revision" readonly :model-value="form.baseId" :title="form.baseId" />
              <ProjectSelect
                v-else
                :model-value="form.baseId"
                include-defaults
                @update:model-value="updateProject"
                @selected="selectProject"
              />
            </el-form-item>
            <el-form-item label="统计平台" required :error="error('platform')">
              <el-select
                :model-value="form.platformCode"
                clearable
                placeholder="请选择平台"
                @change="selectPlatform"
              >
                <el-option
                  v-if="
                    snapshot.platformName &&
                    form.platformCode &&
                    !platforms.some((p) => p.value === form.platformCode)
                  "
                  :value="form.platformCode"
                  :label="snapshot.platformName + '（历史）'"
                  disabled
                />
                <el-option
                  v-for="o in platforms"
                  :key="o.value"
                  :value="o.value"
                  :label="o.label"
                />
              </el-select>
            </el-form-item>
            <el-form-item required label="专题负责人 · SD" :error="error('sd')">
              <UserSelect
                :fallback-label="snapshot.sdName"
                :model-value="form.sdUserId"
                @update:model-value="changeSD"
              />
            </el-form-item>
            <el-form-item required label="QC 审查员" :error="error('qc')">
              <UserSelect :fallback-label="snapshot.qcName" v-model="form.qcUserId" />
            </el-form-item>
          </div>
          <div class="fields dates">
            <el-form-item required label="审核日期" :error="error('review')">
              <el-date-picker v-model="form.reviewDate" type="date" value-format="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item required label="发送给 SD 的日期" :error="error('sent')">
              <el-date-picker
                v-model="form.sentDate"
                type="date"
                value-format="YYYY-MM-DD"
                @change="form.dueDate = replyDeadline($event)"
              />
            </el-form-item>
            <el-form-item label="回复截止日期" :error="error('due')" :required="!dueOptional">
              <template #label
                >回复截止日期
                <small>{{ dueOptional ? '可留空，报告显示 NA' : '默认顺延 5 个工作日' }}</small>
              </template>
              <el-date-picker
                v-model="form.dueDate"
                type="date"
                :placeholder="dueOptional ? '可留空' : '请选择回复截止日期'"
                value-format="YYYY-MM-DD"
              />
            </el-form-item>
          </div>
        </section>
        <section>
          <h3>
            <span class="required">审核内容</span>
            <el-button link type="primary" @click="addItem"
              ><Icon icon="ep:plus" class="mr-4px" />添加审核内容</el-button
            >
          </h3>
          <p v-if="error('items')" class="issue invalid">{{ error('items') }}</p>
          <div
            v-for="(item, i) in form.items"
            :key="item.itemKey"
            class="review-item"
            :class="{ invalid: error('item' + i) }"
          >
            <span class="sequence">{{ i + 1 }}</span>
            <el-select
              :model-value="item.itemType"
              :aria-label="'第 ' + (i + 1) + ' 项审核类别'"
              @change="changeType(i, $event)"
            >
              <el-option v-for="(label, key) in types" :key="key" :value="key" :label="label" />
            </el-select>
            <div>
              <el-input
                v-model="item.content"
                type="textarea"
                maxlength="32767"
                :autosize="{ minRows: 1, maxRows: 6 }"
                placeholder="填写审核对象、批次或范围"
              />
              <span v-if="error('item' + i)" class="issue">{{ error('item' + i) }}</span>
            </div>
            <div class="actions">
              <template v-if="form.items.length > 1">
                <el-button link :disabled="i === 0" @click="move(form.items, i, -1)"
                  >上移</el-button
                >
                <el-button
                  link
                  :disabled="i === form.items.length - 1"
                  @click="move(form.items, i, 1)"
                  >下移</el-button
                >
              </template>
              <el-button link type="danger" @click="deleteItem(i)">删除</el-button>
            </div>
          </div>
        </section>
        <section>
          <h3>记录本检查</h3>
          <div
            v-for="q in questions"
            :key="q.field"
            class="check"
            :class="{ invalid: error(q.field) }"
          >
            <span :class="{ required: folder }">{{ q.label }}</span>
            <div class="actions">
              <el-radio-group
                :model-value="form[q.field]"
                :aria-label="q.label"
                @change="answer(q, $event)"
              >
                <el-radio :value="true">是</el-radio>
                <el-radio :value="false">否</el-radio>
              </el-radio-group>
              <el-button
                v-if="!folder && form[q.field] != null"
                link
                type="primary"
                @click="answer(q, undefined)"
                >清空</el-button
              >
            </div>
            <el-input
              v-if="form[q.field] === false"
              class="wide"
              v-model="form[q.reason]"
              placeholder="请填写选择否的理由（必填）"
            />
            <span v-if="error(q.field)" class="issue wide">{{ error(q.field) }}</span>
          </div>
        </section>
        <section>
          <h3 class="findings-toolbar">
            <span class="required">发现项</span>
            <el-button v-if="form.hasFinding" link type="primary" @click="addFinding">
              <Icon icon="ep:plus" class="mr-4px" />新增发现项
            </el-button>
          </h3>
          <div class="assignment">
            <div :class="{ invalid: error('hasFinding') }">
              <el-radio-group
                aria-label="是否有发现项"
                :model-value="form.hasFinding"
                @change="chooseFinding"
              >
                <el-radio-button :value="false">无发现项</el-radio-button>
                <el-radio-button :value="true">有发现项</el-radio-button>
              </el-radio-group>
              <div v-if="error('hasFinding')" class="issue">{{ error('hasFinding') }}</div>
            </div>
            <el-form-item
              v-if="form.hasFinding && form.response"
              class="responders"
              label="指定回复人"
              label-position="left"
              required
              :error="error('people')"
            >
              <UserSelect
                multiple
                responder
                v-model="form.response.userIds"
                placeholder="请选择项目组回复人，可多选"
              />
            </el-form-item>
          </div>
          <template v-if="form.hasFinding">
            <p
              v-if="
                revision &&
                form.findings.some(
                  (row) => isAnswered(row) || row.expectedDate || row.adjustmentReason
                )
              "
              class="notice"
            >
              修改发现描述或关联审核内容后，该条的逾期判定将恢复自动判断，延期信息与回复需要重新填写。
            </p>
            <p v-if="error('findings')" class="issue invalid">{{ error('findings') }}</p>
            <div
              v-if="form.findings.length"
              class="finding-grid finding-columns"
              aria-hidden="true"
            >
              <span>序号</span>
              <span class="required">关联审核内容</span>
              <span class="required">发现描述</span>
              <span>操作</span>
            </div>
            <div
              v-for="(row, i) in form.findings"
              :id="'qc-finding-' + (i + 1)"
              :key="row.findingKey"
              class="finding-grid finding"
              :class="{ focused: focusNo === i + 1 }"
            >
              <span class="sequence"><span>发现项 </span>{{ i + 1 }}</span>
              <el-form-item label="关联审核内容" required :error="error('link' + i)">
                <el-select
                  v-model="row.itemKey"
                  :aria-label="'发现项 ' + (i + 1) + ' 关联审核内容'"
                  placeholder="请选择审核内容"
                  @change="syncTypes"
                >
                  <el-option
                    v-for="o in form.items"
                    :key="o.itemKey"
                    :value="o.itemKey"
                    :label="types[o.itemType] + ' ' + (o.content || '')"
                  />
                </el-select>
              </el-form-item>
              <el-form-item label="发现描述" required :error="error('description' + i)">
                <el-input
                  v-model="row.description"
                  :aria-label="'发现项 ' + (i + 1) + ' 发现描述'"
                  type="textarea"
                  maxlength="32767"
                  :autosize="{ minRows: 1, maxRows: 12 }"
                  placeholder="请输入发现描述"
                />
              </el-form-item>
              <div class="actions">
                <template v-if="form.findings.length > 1">
                  <el-button link :disabled="i === 0" @click="move(form.findings, i, -1)"
                    >上移</el-button
                  >
                  <el-button
                    link
                    :disabled="i === form.findings.length - 1"
                    @click="move(form.findings, i, 1)"
                    >下移</el-button
                  >
                </template>
                <el-button link type="danger" @click="removeFinding(i)">删除</el-button>
              </div>
            </div>
          </template>
        </section>
        <section v-if="revision">
          <el-form-item label="修改原因"
            ><el-input v-model="reason" placeholder="选填"
          /></el-form-item>
        </section>
      </el-form>
    </div>
    <template #footer>
      <div class="footer">
        <div class="validation" v-if="!readonly">
          <el-button
            type="danger"
            link
            v-if="attempted && Object.keys(errors).length"
            @click="locateError"
          >
            还有 {{ Object.keys(errors).length }} 处需要修改，点击定位
          </el-button>
          <small v-else-if="!revision">提交后分配正式报告编号</small>
        </div>
        <el-button :disabled="busy" @click="close">{{ readonly ? '关闭' : '取消' }}</el-button>
        <ReportDownload
          v-if="readonly && allowDownload"
          :report="{ reviewId: meta.reviewId, reportNo: number, status }"
          :version-id="historyId"
          :version-no="version"
        />
        <template v-if="!readonly">
          <el-button v-if="!revision" :loading="busy" @click="save(false)">保存草稿</el-button>
          <el-button
            v-hasPermi="['quality:review:confirm']"
            :loading="busy"
            type="primary"
            @click="save(true)"
          >
            {{ revision ? '保存修改' : '提交' }}
          </el-button>
        </template>
      </div>
    </template>
  </Dialog>
  <el-dialog
    v-if="adjustment && selectedFinding"
    :model-value="true"
    :title="'调整逾期判定 · 发现项 ' + (adjustment.index + 1)"
    width="min(490px, 95vw)"
    append-to-body
    :show-close="!busy"
    :close-on-press-escape="!busy"
    :close-on-click-modal="false"
    @close="adjustment = undefined"
  >
    <p class="selected-description">{{ selectedFinding.description }}</p>
    <el-form label-position="top" :disabled="busy" @submit.prevent="saveAdjustment">
      <el-form-item label="系统判定">
        {{ timings[adjustment.key].automaticOverdue ? '逾期' : '未逾期' }}
        <small class="ml-12px">回复截止日期　{{ form.dueDate }}</small>
      </el-form-item>
      <el-form-item label="逾期设置" required>
        <el-radio-group v-model="adjustment.mode">
          <el-radio-button value="AUTO">自动判断</el-radio-button>
          <el-radio-button value="ON_TIME">未逾期</el-radio-button>
          <el-radio-button value="OVERDUE">逾期</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <p class="notice"
        >仅未回复、未登记延期的发现项可以调整。登记延期或提交回复后，逾期提醒自动结束。</p
      >
      <el-form-item label="调整原因" required>
        <el-input
          v-model="adjustment.reason"
          type="textarea"
          :rows="3"
          maxlength="300"
          show-word-limit
          placeholder="填写本次调整原因，将保留在修改记录中"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="busy" @click="adjustment = undefined">取消</el-button>
      <el-button type="primary" :disabled="!adjustmentValid" :loading="busy" @click="saveAdjustment"
        >确认调整</el-button
      >
    </template>
  </el-dialog>
  <el-dialog
    v-model="confirmVisible"
    title="确认提交审核报告"
    width="min(720px, 95vw)"
    append-to-body
    :show-close="!busy"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
  >
    <p
      >{{ form.baseId }} · 发送日期 {{ form.sentDate }} · 回复截止日期 {{ form.dueDate || 'NA' }} ·
      {{ form.findings.length }} 条发现项</p
    >
    <p>确认后为本项目分配正式编号，并计入汇总。</p>
    <template #footer
      ><el-button :disabled="busy" @click="confirmVisible = false">{{
        visible ? '返回修改' : '取消'
      }}</el-button
      ><el-button type="primary" :loading="busy" @click="confirm">确认生效</el-button></template
    >
  </el-dialog>
</template>
<style scoped>
.report-title,
.actions,
h3,
.assignment,
.footer {
  display: flex;
  align-items: center;
  gap: 12px;
}
.report-title {
  min-width: 0;
  padding-right: 72px;
  flex-wrap: wrap;
}
.report-title b {
  white-space: nowrap;
}
.report-title > span:not(.el-tag, .locator) {
  overflow: hidden;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.paper {
  max-width: 1360px;
  padding: 4px 10px 16px;
  margin: auto;
  overflow-wrap: anywhere;
}
.paper :deep(.el-form-item) {
  margin-bottom: 18px;
}
.paper :deep(.el-form-item__label) {
  font-weight: 500;
  color: var(--el-text-color-primary);
}
.paper :deep(.el-date-editor.el-input),
.paper :deep(.el-autocomplete) {
  width: 100%;
}
.paper :deep(.el-form-item.is-error .el-form-item__error) {
  position: static;
  width: 100%;
  line-height: 1.4;
}
section + section {
  padding-top: 16px;
  border-top: 1px solid var(--el-border-color-lighter);
}
section:not(:first-child) {
  margin-bottom: 16px;
}
h3 {
  padding-left: 10px;
  margin: 0 0 14px;
  font-size: 16px;
  line-height: 20px;
  color: var(--el-text-color-primary);
  border-left: 3px solid var(--el-color-primary);
}
h3 .el-button {
  margin-left: auto;
}
.findings-toolbar {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--el-bg-color);
  box-shadow: 0 7px var(--el-bg-color);
}
small {
  font-size: 13px;
  font-weight: 400;
  color: var(--el-text-color-regular);
}
.fields,
.review-item,
.check {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  column-gap: 18px;
}
.dates {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.review-item {
  align-items: start;
  margin-bottom: 10px;
  gap: 10px;
  grid-template-columns: 24px 156px minmax(0, 1fr) 152px;
}
.sequence {
  line-height: 32px;
  color: var(--el-text-color-secondary);
  text-align: center;
}
.actions {
  min-height: 32px;
  justify-content: flex-end;
}
.actions .el-button + .el-button,
.footer .el-button + .el-button {
  margin-left: 0;
}
.check {
  align-items: center;
  padding: 4px 0;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
}
.wide {
  grid-column: 1/-1;
}
.issue {
  font-size: 13px;
  color: var(--el-color-danger);
}
.invalid {
  border-radius: 4px;
  outline: 1px solid var(--el-color-danger);
  outline-offset: 3px;
}
.required::before {
  color: var(--el-color-danger);
  content: '* ';
}
.assignment {
  align-items: flex-start;
  margin-bottom: 14px;
  flex-wrap: wrap;
  gap: 12px 28px;
}
.assignment .responders {
  flex: 1 1 min(350px, 100%);
  min-width: 0;
  margin-bottom: 0;
}
.notice {
  margin: 10px 0;
  font-size: 13px;
  color: var(--el-text-color-regular);
}
.finding-grid {
  display: grid;
  grid-template-columns: 38px minmax(0, 32%) minmax(0, 1fr) 136px;
  gap: 12px;
  align-items: start;
}
.finding-columns {
  padding-block: 7px;
  font-size: 13px;
  font-weight: 500;
  color: var(--el-text-color-regular);
  background: var(--el-fill-color-light);
}
.finding-columns > :first-child {
  text-align: center;
}
.finding-columns > :last-child {
  padding-right: 4px;
  text-align: right;
}
.finding {
  padding-block: 10px;
  scroll-margin-top: 40px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.finding.focused {
  background: var(--el-color-primary-light-9);
}
.finding :deep(.el-form-item) {
  min-width: 0;
  margin-bottom: 0;
}
@media (min-width: 761px) {
  .finding .sequence span,
  .finding :deep(.el-form-item__label) {
    display: none;
  }
}
@media (max-width: 760px) {
  .finding-columns {
    display: none;
  }
  .finding {
    grid-template-columns: 1fr auto;
    gap: 8px;
    border-top: 1px solid var(--el-border-color-lighter);
    border-bottom: none;
  }
  .finding .sequence {
    text-align: left;
    font-weight: 600;
  }
  .finding .actions {
    grid-area: 1 / 2;
  }
  .finding :deep(.el-form-item) {
    grid-column: 1 / -1;
  }
}
.footer {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.validation {
  margin-right: auto;
}
.selected-description {
  max-height: 120px;
  margin: 0 0 16px;
  overflow: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
@media (max-width: 850px) {
  .fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .review-item {
    grid-template-columns: 24px 125px minmax(0, 1fr);
  }
  .review-item .actions {
    grid-column: 1/-1;
  }
}
@media (max-width: 600px) {
  .paper {
    padding-inline: 5px;
  }
  .fields,
  .check {
    grid-template-columns: minmax(0, 1fr);
  }
  .check .actions {
    justify-content: flex-start;
  }
  .review-item {
    grid-template-columns: 24px minmax(0, 1fr);
  }
  .review-item > div:nth-child(3) {
    grid-column: 1/-1;
  }
  h3 {
    flex-wrap: wrap;
  }
  .validation {
    width: 100%;
    text-align: left;
  }
}
</style>
