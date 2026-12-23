<script setup lang="ts">
import type { ReportForm, Row } from '@/api/quality'
import ReportDownload from './ReportDownload.vue'
import dayjs from 'dayjs'
import { ElMessage, ElMessageBox } from 'element-plus'
import { UserSelect } from '@/views/system/user/components'
import { useUserStore } from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { getReview, writeReview, types, uuid, platforms } from '@/api/quality'
import ProjectSelect from '../ProjectSelect.vue'

const emit = defineEmits(['changed'])
const user = useUserStore()
const empty = (): ReportForm => ({
  items: [],
  findings: [],
  reviewDate: dayjs().format('YYYY-MM-DD'),
  sentDate: dayjs().format('YYYY-MM-DD'),
  qcUserId: user.getUser.id
})
const visible = ref(false),
  busy = ref(false),
  readonly = ref(false),
  bound = ref(false),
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
const folder = computed(() => form.value.items.some((x) => x.itemType === 'FOLDER'))
const allowDownload = computed(
  () =>
    version.value &&
    checkPermi(['quality:review:download']) &&
    (status.value !== 'VOID' || historyId.value)
)
const questions = [
  {
    field: 'submittedOnTime',
    reason: 'submitReason',
    label: '1. 记录是否在原始数据产生后的 7 个工作日内提交？'
  },
  {
    field: 'reviewedOnTime',
    reason: 'reviewReason',
    label: '2. QC 是否在原始数据产生后的 15 个工作日内完成审核？'
  },
  { field: 'pagesMatch', reason: 'pagesReason', label: '打印系统页数是否匹配？' }
]
let original = ''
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
      original === JSON.stringify(form.value) ||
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
  const index = form.value.findings.push({ findingKey: uuid(), description: '', reply: '' })
  focusNo.value = undefined
  nextTick(() =>
    document.getElementById('qc-finding-' + index)?.scrollIntoView({ block: 'nearest' })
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
async function answer(q: (typeof questions)[number], v: unknown) {
  if (v !== false && form.value[q.reason] && !(await ask('切换后将清空本题理由，是否继续？')))
    return
  form.value[q.field] = v
  if (v !== false) delete form.value[q.reason]
}
async function chooseFinding(v: unknown) {
  const f = form.value
  if (v === false) {
    if ((f.findings.length || f.dueDate) && !(await ask('确认清空发现项和回复截止日期？'))) return
    f.findings = []
    delete f.dueDate
  } else if (!f.findings.length) addFinding()
  f.hasFinding = Boolean(v)
}
function selectProject(p?: Row) {
  snapshot.value.baseId = p?.baseId
  form.value.platformCode = p?.platformCode
  bound.value = !!p?.platformCode
}
async function open(row?: Row, edit = false, versionId?: number) {
  if (busy.value) return
  busy.value = true
  try {
    readonly.value = !!row && !edit
    historyId.value = versionId
    focusNo.value = row?.findingNo
    meta.value = {}
    snapshot.value = {}
    form.value = empty()
    number.value = ''
    bound.value = false
    revision.value = false
    version.value = 0
    status.value = ''
    reason.value = row?.replyMode ? '补录或更正发现项回复' : ''
    if (row) {
      const reviewId = row.reviewId
      const draftId = edit ? row.draftId : undefined
      const { review, version: v } = await getReview('get', { reviewId, draftId, versionId })
      meta.value = { reviewId, lockVersion: review.lockVersion, draftId }
      snapshot.value = v.snapshot
      form.value = v.snapshot.form
      if (row.replyMode)
        focusNo.value = form.value.findings.findIndex((x) => !x.reply?.trim()) + 1 || 1
      number.value = review.reportNo
      version.value = v.number
      status.value = review.status
      revision.value = !!review.reportNo && edit
      if (revision.value) meta.value.versionId = review.current ?? row.versionId
      bound.value = !!review.reportNo
      if (edit && form.value.projectId) {
        const options = await getReview('project-options', { keyword: snapshot.value.baseId })
        const binding = options.bindings.find((b: Row) => b.projectId === form.value.projectId)
        if (binding) {
          bound.value = true
          form.value.platformCode = binding.platformCode
        }
      }
    } else addItem()
    original = JSON.stringify(form.value)
    visible.value = true
  } finally {
    busy.value = false
  }
}
function focusFinding() {
  if (!focusNo.value) return
  const target = document.getElementById('qc-finding-' + focusNo.value)
  target?.scrollIntoView({ block: 'center' })
  if (!readonly.value)
    target?.querySelector<HTMLTextAreaElement>('.qc-reply textarea')?.focus({ preventScroll: true })
}
function validate() {
  const f = form.value
  if (!f.projectId || !f.platformCode || !f.sdUserId || !f.qcUserId)
    return '请补全项目、平台、SD 和 QC'
  if (!f.items.length || f.items.some((x) => !x.content?.trim())) return '请填写审核内容'
  if (!f.reviewDate || !f.sentDate || f.sentDate < f.reviewDate) return '请核对审核与发送日期'
  if (
    questions.some(
      (q) => (folder.value && f[q.field] == null) || (f[q.field] === false && !f[q.reason]?.trim())
    )
  )
    return '请完成记录本检查，选择否时需填写理由'
  if (f.hasFinding == null) return '请选择有无发现项'
  if (f.hasFinding && (!f.dueDate || f.dueDate < f.sentDate)) return '请核对回复截止日期'
  if (
    f.hasFinding &&
    (!f.findings.length || f.findings.some((x) => !x.itemKey || !x.description?.trim()))
  )
    return '请补全发现项和关联对象'
}
async function save(submit: boolean) {
  const msg = submit && validate()
  if (msg) return ElMessage.warning(msg)
  busy.value = true
  try {
    if (revision.value) {
      await writeReview('update-confirmed', {
        ...meta.value,
        form: form.value,
        reason: reason.value.trim()
      })
      ElMessage.success('修改已保存')
      visible.value = false
      emit('changed')
      return
    }
    const saved = await writeReview('save-draft', { ...meta.value, form: form.value })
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
  if (busy.value || visible.value || confirmVisible.value || !row.draftId) return
  busy.value = true
  try {
    const { reviewId, draftId } = row
    const { review, version: draft } = await getReview('get', { reviewId, draftId })
    if (review.lockVersion !== row.lockVersion) {
      emit('changed')
      return ElMessage.warning('草稿已更新，请核对后重新提交')
    }
    meta.value = { reviewId, draftId, lockVersion: review.lockVersion }
    snapshot.value = draft.snapshot
    form.value = draft.snapshot.form
    revision.value = !!review.reportNo
    reason.value = ''
    const msg = validate()
    if (msg) return ElMessage.warning(msg + '，请编辑后再提交')
    confirmVisible.value = true
  } finally {
    busy.value = false
  }
}
async function confirm() {
  if (busy.value) return

  busy.value = true
  try {
    const result = await writeReview('confirm', { ...meta.value, reason: reason.value.trim() })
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
  <el-drawer
    v-model="visible"
    size="100%"
    :before-close="beforeClose"
    @opened="focusFinding"
    destroy-on-close
    append-to-body
    class="qc-form"
    :show-close="!busy"
  >
    <template #header
      ><div class="bar"
        ><b>QC 项目审核报告</b><el-tag>{{ number || '草稿 · 确认后生成编号' }}</el-tag
        ><span v-if="version">V{{ version }}</span></div
      ></template
    >
    <div class="paper" v-loading="busy">
      <el-form label-position="top" :disabled="busy">
        <h3>项目信息</h3>
        <div class="grid">
          <el-form-item required label="项目号">
            <span v-if="readonly || revision">{{ snapshot.baseId }}</span>
            <ProjectSelect
              v-else
              v-model="form.projectId"
              :label="snapshot.baseId"
              @selected="selectProject"
            />
          </el-form-item>
          <el-form-item label="统计平台" required>
            <span v-if="readonly">{{ snapshot.platformName }}</span>
            <el-select v-else v-model="form.platformCode" :disabled="bound" placeholder="选择平台">
              <el-option
                v-for="o in platforms()"
                :key="o.value"
                :value="o.value"
                :label="o.label"
              />
            </el-select>
          </el-form-item>
          <el-form-item required label="专题负责人 · SD"
            ><span v-if="readonly">{{ snapshot.sdName }}</span
            ><UserSelect v-else v-model="form.sdUserId"
          /></el-form-item>
        </div>
        <div class="bar"
          ><b class="required">审核内容</b
          ><el-button v-if="!readonly" type="primary" plain size="small" @click="addItem"
            >添加审核内容</el-button
          ></div
        >
        <div v-for="(item, i) in form.items" :key="item.itemKey" class="line">
          <b>{{ i + 1 }}</b>
          <el-select
            style="width: 155px"
            :disabled="readonly"
            :model-value="item.itemType"
            @change="changeType(i, $event)"
          >
            <el-option v-for="(label, key) in types" :key="key" :label="label" :value="key"
          /></el-select>
          <div class="grow"
            ><span v-if="readonly">{{ item.content }}</span
            ><el-input
              v-else
              v-model="item.content"
              type="textarea"
              autosize
              placeholder="输入审核对象、批次或范围"
          /></div>
          <div v-if="!readonly">
            <el-button link :disabled="i === 0" @click="move(form.items, i, -1)">上移</el-button>
            <el-button link :disabled="i === form.items.length - 1" @click="move(form.items, i, 1)"
              >下移</el-button
            >
            <el-button link type="danger" @click="deleteItem(i)">删除</el-button>
          </div></div
        >
        <div class="grid mt-20px">
          <el-form-item required label="审核日期"
            ><el-date-picker
              v-model="form.reviewDate"
              type="date"
              :disabled="readonly"
              value-format="YYYY-MM-DD"
          /></el-form-item>
          <el-form-item required label="QC 审查员"
            ><span v-if="readonly">{{ snapshot.qcName }}</span
            ><UserSelect v-else v-model="form.qcUserId"
          /></el-form-item>
          <el-form-item required label="发送给 SD 的日期"
            ><el-date-picker
              v-model="form.sentDate"
              type="date"
              value-format="YYYY-MM-DD"
              :disabled="readonly"
          /></el-form-item>
        </div>
        <h3>记录本检查</h3>
        <div class="check" v-for="q in questions" :key="q.field"
          ><span :class="{ required: folder }">{{ q.label }}</span>
          <div class="flex items-center gap-16px"
            ><el-radio-group
              :disabled="readonly"
              :model-value="form[q.field]"
              @change="answer(q, $event)"
            >
              <el-radio :value="true">是</el-radio><el-radio :value="false">否</el-radio>
            </el-radio-group>
            <el-button
              v-if="!folder && !readonly && form[q.field] != null"
              link
              type="primary"
              @click="answer(q, undefined)"
              >清空</el-button
            ></div
          >
          <div class="reason" v-if="form[q.field] === false"
            ><span v-if="readonly">{{ form[q.reason] }}</span
            ><el-input v-else v-model="form[q.reason]" placeholder="请填写理由（必填）"
          /></div> </div
        ><h3 class="required">发现项</h3
        ><div class="bar">
          <el-radio-group
            :model-value="form.hasFinding"
            :disabled="readonly"
            @change="chooseFinding"
          >
            <el-radio :value="false">无发现项</el-radio><el-radio :value="true">有发现项</el-radio>
          </el-radio-group>
          <div class="deadline" v-if="form.hasFinding">
            <el-form-item :required="form.hasFinding === true" label="回复截止日期"
              ><el-date-picker
                v-model="form.dueDate"
                type="date"
                value-format="YYYY-MM-DD"
                :disabled="readonly"
                placeholder="请选择日期"
            /></el-form-item> </div
        ></div>
        <template v-if="form.hasFinding">
          <div class="bar mt-15px"
            ><b
              >共 {{ form.findings.length }} 条，已回复
              {{ form.findings.filter((x) => x.reply?.trim()).length }} 条</b
            >
            <span v-for="k in ['DTS', 'REPORT', 'OTHER']" :key="k"
              >{{ types[k] }} {{ form.findings.filter((x) => x.findingType === k).length }}</span
            >
          </div>
          <div
            v-for="(row, i) in form.findings"
            :id="'qc-finding-' + (i + 1)"
            :key="row.findingKey"
            class="finding"
            :class="{ focused: focusNo === i + 1 }"
          >
            <div class="line"
              ><b>发现项 {{ i + 1 }}</b
              ><span class="required">关联审核内容</span>
              <el-select
                class="grow"
                placeholder="请选择关联的审核内容"
                v-model="row.itemKey"
                :disabled="readonly"
                @change="syncTypes"
              >
                <el-option
                  v-for="(o, n) in form.items"
                  :key="o.itemKey"
                  :value="o.itemKey"
                  :label="n + 1 + ' · ' + types[o.itemType] + ' ' + (o.content || '')"
                />
              </el-select>
              <el-tag v-if="row.findingType">{{ types[row.findingType] }}</el-tag>
              <div v-if="!readonly" class="ml-auto">
                <el-button link :disabled="i === 0" @click="move(form.findings, i, -1)"
                  >上移</el-button
                >
                <el-button
                  link
                  :disabled="i === form.findings.length - 1"
                  @click="move(form.findings, i, 1)"
                  >下移</el-button
                >
                <el-button link type="danger" @click="removeFinding(i)">删除</el-button>
              </div></div
            >
            <div class="pair"
              ><div
                ><div class="required mb-6px">发现描述</div>
                <p v-if="readonly">{{ row.description }}</p>
                <el-input
                  v-else
                  v-model="row.description"
                  type="textarea"
                  :autosize="{ minRows: 3 }"
                  placeholder="每个问题填写一条，换行不会拆分"
                /> </div
              ><div
                ><div class="mb-6px">回复（可后续补录）</div>
                <p v-if="readonly">{{ row.reply || '暂未回复' }}</p>
                <el-input
                  v-else
                  class="qc-reply"
                  v-model="row.reply"
                  type="textarea"
                  :autosize="{ minRows: 3 }"
                  placeholder="填写本条发现的回复，也可留空后续补录"
                /> </div
            ></div>
          </div>
          <el-button v-if="!readonly" class="mt-12px" type="primary" plain @click="addFinding"
            >新增发现项</el-button
          >
        </template>
        <el-form-item v-if="revision" class="mt-20px" label="修改原因"
          ><el-input v-model="reason" placeholder="选填"
        /></el-form-item>
      </el-form>
    </div>
    <template #footer>
      <div class="bar footer"
        ><el-button :disabled="busy" @click="close">{{ readonly ? '关闭' : '取消' }}</el-button>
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
            >{{ revision ? '保存' : '提交' }}</el-button
          >
        </template></div
      >
    </template>
  </el-drawer>
  <el-dialog
    v-model="confirmVisible"
    title="确认提交审核报告"
    width="720px"
    append-to-body
    :show-close="!busy"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
  >
    <p
      >{{ snapshot.baseId }} · 发送日期 {{ form.sentDate }} · {{ form.findings.length }} 条发现项</p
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
.paper {
  max-width: 1040px;
  margin: auto;
  padding: 0 20px 42px;

  overflow-wrap: anywhere;
}
.bar,
.line {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.finding {
  padding: 12px 16px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
}
.deadline :deep(.el-form-item) {
  margin: 0;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(225px, 1fr));
  column-gap: 32px;
}
.line {
  margin: 12px 0;
}
.grow {
  flex: 1;
  min-width: 160px;
}
h3 {
  border-bottom: 1px solid var(--el-border-color);
  padding-bottom: 10px;
  margin: 26px 0 16px;
  font-size: 16px;
}
small {
  color: var(--el-text-color-secondary);
  font-size: 13px;
  font-weight: 400;
}
.required:before {
  content: '* ';
  color: var(--el-color-danger);
}
.finding {
  margin-top: 12px;
}
.focused {
  outline: 2px solid var(--el-color-primary);
}
.footer {
  justify-content: flex-end;
}

.paper :deep(.el-date-editor.el-input) {
  width: 100%;
}
.check,
.pair {
  display: grid;
  align-items: center;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
  gap: 12px 24px;
}
.check {
  padding: 6px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.reason {
  grid-column: 1/-1;
}
.pair {
  align-items: start;
}
.paper p,
.grow span {
  white-space: pre-wrap;
}
.deadline {
  margin-left: auto;
}
.deadline :deep(.el-form-item) {
  flex-direction: row;
  align-items: center;
  gap: 12px;
}
.deadline :deep(.el-form-item__label) {
  margin: 0;
}
.finding {
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-blank);
}
</style>
