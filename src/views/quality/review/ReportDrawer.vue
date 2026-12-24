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
  dueDate: dayjs().add(5, 'day').format('YYYY-MM-DD'),
  qcUserId: user.getUser.id
})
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
  const index = form.value.findings.push({ findingKey: uuid(), description: '' })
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
function setRequired(required: boolean) {
  const f = form.value
  f.response = {
    required,
    userIds: required && f.sdUserId ? [f.sdUserId] : [],
    submitted: false
  }
}
async function changeRequired(value: boolean) {
  if (
    !value &&
    form.value.response?.userIds?.length &&
    !(await ask('改为无需回复将清空指定回复人，保留回复截止日期和已填内容。是否继续？'))
  )
    return
  setRequired(value)
}
function changeSD(value: number | number[] | undefined) {
  const f = form.value
  const id = Array.isArray(value) ? value[0] : value
  const response = f.response
  if (
    response?.required &&
    (!response.userIds?.length ||
      (response.userIds.length === 1 && response.userIds[0] === f.sdUserId))
  ) {
    response.userIds = id ? [id] : []
  }
  f.sdUserId = id
}
const legacyText = ref('')

async function chooseFinding(v: unknown) {
  const f = form.value
  if (v === false) {
    if ((f.findings.length || f.response?.text) && !(await ask('确认清空所有发现项和回复内容？')))
      return
    f.findings = []
    delete f.response
  } else {
    if (!f.findings.length) addFinding()
    if (!f.response) setRequired(true)
  }
  f.hasFinding = Boolean(v)
}
function selectProject(p?: Row) {
  snapshot.value.baseId = p?.baseId
  form.value.platformCode = platforms().some((option) => option.value === p?.platformCode)
    ? p?.platformCode
    : undefined
}
async function open(row?: Row, edit = false, versionId?: number) {
  if (busy.value) return
  busy.value = true
  try {
    attempted.value = false
    legacyText.value = ''
    readonly.value = !!row && !edit
    historyId.value = versionId
    focusNo.value = row?.findingNo
    meta.value = {}
    snapshot.value = {}
    form.value = empty()
    number.value = ''
    revision.value = false
    version.value = 0
    status.value = ''
    reason.value = ''
    if (row) {
      const reviewId = row.reviewId
      const draftId = edit ? row.draftId : undefined
      const { review, version: v } = await getReview('get', { reviewId, draftId, versionId })
      meta.value = { reviewId, lockVersion: review.lockVersion, draftId }
      snapshot.value = v.snapshot
      form.value = v.snapshot.form
      if (edit && form.value.hasFinding && !form.value.response) {
        setRequired(true)
      }
      legacyText.value = form.value.response?.text || ''
      if (edit && form.value.response) delete form.value.response.text
      number.value = review.reportNo
      version.value = v.number
      status.value = review.status
      revision.value = !!review.reportNo && edit
      if (revision.value) meta.value.versionId = review.current ?? row.versionId
    } else addItem()
    original = JSON.stringify(form.value)
    visible.value = true
  } finally {
    busy.value = false
  }
}
function focusFinding() {
  if (focusNo.value)
    document.getElementById('qc-finding-' + focusNo.value)?.scrollIntoView({ block: 'center' })
}
const attempted = ref(false)
const paper = ref<HTMLElement>()
const errors = computed(() => {
  const f = form.value
  const result: Record<string, string> = {}
  if (!f.projectId) result.project = '请选择项目号'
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
  if (!f.dueDate) result.due = '请选择回复截止日期'
  else if (f.sentDate && f.dueDate < f.sentDate) result.due = '回复截止日期不能早于发送日期'
  for (const q of questions) {
    if (folder.value && f[q.field] == null) result[q.field] = '请选择是或否'
    if (f[q.field] === false && !f[q.reason]?.trim()) result[q.field] = '请填写选择否的理由'
  }
  if (f.hasFinding == null) result.hasFinding = '请选择有无发现项'
  if (f.hasFinding) {
    const r = f.response
    if (!r) result.hasFinding = '请打开编辑页设置回复方式'
    if (r?.required && !r.userIds?.length) result.people = '请指定至少一名回复人'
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
async function save(submit: boolean) {
  if (busy.value) return
  attempted.value = true
  if (Object.keys(errors.value).length) {
    await locateError()
    return ElMessage.warning(Object.values(errors.value)[0])
  }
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
    const msg = Object.values(errors.value)[0]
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
    <div class="paper" ref="paper" v-loading="busy">
      <el-form label-position="top" :disabled="busy">
        <h3>项目信息</h3>
        <div class="grid">
          <el-form-item required label="项目号" :error="error('project')">
            <span v-if="readonly || revision">{{ snapshot.baseId }}</span>
            <ProjectSelect
              v-else
              v-model="form.projectId"
              :label="snapshot.baseId"
              @selected="selectProject"
            />
          </el-form-item>
          <el-form-item label="统计平台" :error="error('platform')" required>
            <span v-if="readonly">{{ snapshot.platformName }}</span>
            <el-select v-else v-model="form.platformCode" placeholder="选择平台">
              <el-option
                v-for="o in platforms()"
                :key="o.value"
                :value="o.value"
                :label="o.label"
              />
            </el-select>
          </el-form-item>
          <el-form-item required label="专题负责人 · SD" :error="error('sd')"
            ><span v-if="readonly">{{ snapshot.sdName }}</span
            ><UserSelect v-else :model-value="form.sdUserId" @update:model-value="changeSD"
          /></el-form-item>
        </div>
        <div class="bar"
          ><b class="required">审核内容</b
          ><el-button v-if="!readonly" type="primary" plain size="small" @click="addItem"
            >添加审核内容</el-button
          ></div
        >
        <div v-if="error('items')" class="invalid issue">{{ error('items') }}</div>
        <div
          v-for="(item, i) in form.items"
          :key="item.itemKey"
          class="line"
          :class="{ invalid: error('item' + i) }"
        >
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
            />
            <span class="issue" v-if="error('item' + i)">{{ error('item' + i) }}</span></div
          >
          <div v-if="!readonly">
            <el-button link :disabled="i === 0" @click="move(form.items, i, -1)">上移</el-button>
            <el-button link :disabled="i === form.items.length - 1" @click="move(form.items, i, 1)"
              >下移</el-button
            >
            <el-button link type="danger" @click="deleteItem(i)">删除</el-button>
          </div></div
        >
        <div class="grid review-dates mt-20px">
          <el-form-item required label="审核日期" :error="error('review')"
            ><el-date-picker
              v-model="form.reviewDate"
              type="date"
              :disabled="readonly"
              value-format="YYYY-MM-DD"
          /></el-form-item>
          <el-form-item required label="QC 审查员" :error="error('qc')"
            ><span v-if="readonly">{{ snapshot.qcName }}</span
            ><UserSelect v-else v-model="form.qcUserId"
          /></el-form-item>
          <el-form-item required label="发送给 SD 的日期" :error="error('sent')"
            ><el-date-picker
              v-model="form.sentDate"
              type="date"
              value-format="YYYY-MM-DD"
              :disabled="readonly"
          /></el-form-item>
          <el-form-item label="回复截止日期" :error="error('due')" required>
            <el-date-picker
              v-model="form.dueDate"
              placeholder="请选择回复截止日期"
              type="date"
              value-format="YYYY-MM-DD"
              :disabled="readonly"
            />
          </el-form-item>
        </div>
        <h3
          >记录本检查 <small>{{ folder ? '以下三项必填' : '未审核记录本时可留空' }}</small></h3
        >
        <div
          class="check"
          :class="{ invalid: error(q.field) }"
          v-for="q in questions"
          :key="q.field"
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
          <div class="issue reason" v-if="error(q.field)">{{ error(q.field) }}</div>
          <div class="reason" v-if="form[q.field] === false"
            ><span v-if="readonly">{{ form[q.reason] }}</span
            ><el-input v-else v-model="form[q.reason]" placeholder="请填写理由（必填）"
          /></div> </div
        ><h3 class="required">发现项</h3
        ><div class="bar" :class="{ invalid: error('hasFinding') }">
          <el-radio-group
            :model-value="form.hasFinding"
            :disabled="readonly"
            @change="chooseFinding"
          >
            <el-radio-button :value="false">无发现项</el-radio-button
            ><el-radio-button :value="true">有发现项</el-radio-button>
          </el-radio-group>
          <span class="issue" v-if="error('hasFinding')">{{ error('hasFinding') }}</span>
        </div>
        <template v-if="form.hasFinding">
          <section v-if="form.response" class="reply-panel">
            <el-form-item label="回复方式" required>
              <el-radio-group
                :model-value="form.response.required"
                :disabled="readonly"
                @change="(value) => changeRequired(value === true)"
              >
                <el-radio-button :value="true">指定人员回复</el-radio-button>
                <el-radio-button :value="false">无需回复</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <p class="reply-note" v-if="form.response.author">
              已由 {{ form.response.author }} 于 {{ form.response.answeredAt }} 回复。
              <span v-if="!readonly">增删发现项、修改发现描述或回复后，需指定人员重新提交。</span>
            </p>
            <p class="reply-note" v-else-if="!readonly">{{
              form.response.required
                ? '可在下方逐条预填。指定人员提交后，整份报告标记为已回复。'
                : '不派发回复任务，发现项仍计入统计。'
            }}</p>
            <div class="grid" v-if="form.response.required">
              <el-form-item label="指定回复人" :error="error('people')" required>
                <span v-if="readonly">{{ form.response.names }}</span>
                <UserSelect
                  v-else
                  multiple
                  v-model="form.response.userIds"
                  placeholder="可多选，任一人提交即完成"
                />
              </el-form-item>
            </div>
            <p v-if="legacyText" class="legacy-text">历史整份回复　{{ legacyText }}</p>
          </section>
          <div class="issue invalid" v-if="error('findings')">{{ error('findings') }}</div>
          <div class="bar mt-15px"
            ><b>共 {{ form.findings.length }} 条</b>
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
            <div class="line" :class="{ invalid: error('link' + i) }"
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
                  v-for="o in form.items"
                  :key="o.itemKey"
                  :value="o.itemKey"
                  :label="types[o.itemType] + ' ' + (o.content || '')"
                />
              </el-select>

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
            <span v-if="error('link' + i)" class="issue">{{ error('link' + i) }}</span>
            <div class="finding-fields"
              ><div
                ><div class="required mb-6px">发现描述</div>
                <span v-if="error('description' + i)" class="issue">{{
                  error('description' + i)
                }}</span>
                <p v-if="readonly">{{ row.description }}</p>
                <el-input
                  v-else
                  v-model="row.description"
                  :class="{ invalid: error('description' + i) }"
                  type="textarea"
                  :autosize="{ minRows: 3 }"
                  placeholder="每个问题填写一条，换行不会拆分"
              /></div>
              <div>
                <div class="mb-6px">{{
                  readonly || form.response?.author
                    ? '回复'
                    : form.response?.required
                      ? '预填回复（选填）'
                      : '整改说明（选填）'
                }}</div>
                <p v-if="readonly">{{ row.reply || '—' }}</p>
                <el-input
                  v-else
                  v-model="row.reply"
                  type="textarea"
                  maxlength="32767"
                  :autosize="{ minRows: 3 }"
                  :placeholder="
                    form.response?.required ? '填写本条发现项的回复' : '可填写本条整改说明'
                  "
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
      <div class="bar footer">
        <div class="validation" v-if="!readonly">
          <el-button
            type="danger"
            link
            v-if="attempted && Object.keys(errors).length"
            @click="locateError"
            >还有 {{ Object.keys(errors).length }} 处未填写或需要修改，点击定位</el-button
          >
          <small v-else>带 <b class="issue">*</b> 的项目为必填项，保存时校验</small>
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
      >{{ snapshot.baseId }} · 发送日期 {{ form.sentDate }} · 回复截止日期 {{ form.dueDate }} ·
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
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(225px, 1fr));
  column-gap: 32px;
}
.review-dates {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 185px), 1fr));
  column-gap: 18px;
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
.check {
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
.paper p,
.grow span {
  white-space: pre-wrap;
}
.finding {
  border: 1px solid var(--el-border-color-light);
  background: var(--el-fill-color-blank);
}

.reply-panel {
  margin: 16px 0 20px;
  padding: 16px 18px 0;
  border-radius: 6px;
  border: 1px solid var(--el-color-primary-light-7);
  background: var(--el-color-primary-light-9);
  display: flow-root;
}
.reply-panel :deep(.el-form-item__label),
.paper :deep(.el-form-item.is-required .el-form-item__label) {
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.reply-panel :deep(.el-form-item) {
  margin-bottom: 20px;
}
.reply-note {
  font-size: 13px;
  color: var(--el-text-color-regular);
  margin: -8px 0 16px;
}
.validation {
  margin-right: auto;
}
.issue {
  color: var(--el-color-danger);
  font-size: 13px;
}
.invalid {
  outline: 1px solid var(--el-color-danger);
  outline-offset: 3px;
  border-radius: 4px;
}
.required:before,
.paper :deep(.el-form-item__label::before) {
  font-weight: 700;
  font-size: 16px;
}
.finding-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
  gap: 16px;
}
.legacy-text {
  white-space: pre-wrap;
}
</style>
