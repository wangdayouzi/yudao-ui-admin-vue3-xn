<script setup lang="ts">
import type { ReportTemplate } from '@/api/quality'
import dayjs from 'dayjs'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useClipboard } from '@/hooks/web/useClipboard'
import {
  downloadReportTemplate,
  getReportTemplate,
  resetReportTemplate,
  uploadReportTemplate
} from '@/api/quality'
import { useQualityTenant } from '../useQualityTenant'

const isCurrent = useQualityTenant()
const { copy } = useClipboard()
const visible = ref(false)
const current = ref<ReportTemplate>()
const selected = shallowRef<File>()
const picker = ref<HTMLInputElement>()
const pending = ref('')
const error = ref('')

const fieldGroups = [
  {
    title: '必填',
    hint: '普通字段可以重复使用。{{findings}} 须独占一段且只放一次。此处只列发现项，新上传的模板须保留下面两张回复表。',
    fields: {
      projectNo: '项目号',
      sdName: '专题负责人',
      reportNo: '报告编号',
      items: '审核内容',
      reviewDate: '审核日期',
      qcName: 'QC 审查员',
      sentDate: '发送给 SD 的日期',
      dueDate: '回复截止日期',
      submitYes: '按时提交 · 是',
      submitNo: '按时提交 · 否',
      submitReason: '未按时提交理由',
      reviewYes: '按时审核 · 是',
      reviewNo: '按时审核 · 否',
      reviewReason: '未按时审核理由',
      pagesYes: '页数匹配 · 是',
      pagesNo: '页数匹配 · 否',
      pagesReason: '页数不匹配理由',
      hasFindings: '有发现项',
      noFindings: '无发现项',
      findings: '发现项清单'
    }
  },
  {
    title: '其他字段及区段',
    hint: '审核内容可用 {{itemsWithType}} 替代 {{items}}。必须保留 {{#hasFindings}} 和 {{/hasFindings}}。两个标记须在同一层级，各占一段，中间放 {{findings}} 和两张回复表。无发现项时隐藏整个区段。',
    fields: {
      platform: '平台',
      itemsWithType: '审核内容（含类别）',
      noFindingNA: '无发现时填 NA（SD 签字栏）',
      '#hasFindings': '区段开始',
      '/hasFindings': '区段结束'
    }
  },
  {
    title: '回复分表（必填）',
    hint: '请参考内置示例，在有发现项区段内放两张表。按期表使用前两个字段，逾期表使用后四个字段。每张表的字段放在同一行，每格一个。六个字段须配套使用。',
    fields: {
      normalNo: '按期 · 编号',
      normalReply: '按期 · 回复',
      overdueNo: '逾期 · 编号',
      expectedDate: '预计完成日期',
      overdueReason: '延期原因',
      overdueReply: '逾期 · 回复'
    }
  }
]
const token = (name: string) => '{{' + name + '}}'
async function copyField(name: string) {
  if (await copy(token(name))) ElMessage.success('已复制 ' + token(name))
  else ElMessage.warning('复制失败，请选中占位符后手动复制')
}

async function run(action: string, task: () => Promise<void>) {
  if (pending.value || !isCurrent()) return
  pending.value = action
  error.value = ''
  try {
    await task()
  } catch (e) {
    if (isCurrent()) error.value = e instanceof Error ? e.message : '模板操作失败，请重试'
  } finally {
    pending.value = ''
  }
}

function open() {
  return run('load', async () => {
    visible.value = true
    current.value = undefined
    selected.value = undefined
    const template = await getReportTemplate()
    if (isCurrent()) current.value = template
  })
}
function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || pending.value || !isCurrent()) return
  selected.value = undefined
  if (!/\.docx$/i.test(file.name)) error.value = '请选择 .docx 格式的 Word 文件'
  else if (!file.size || file.size > 5 * 1024 * 1024) error.value = '文件不能为空或超过 5 MB'
  else {
    selected.value = file
    error.value = ''
  }
}
function download() {
  const template = current.value
  if (template) return run('download', () => downloadReportTemplate(template))
}
function downloadExample() {
  return run('example', () => downloadReportTemplate('example'))
}
function activate() {
  const template = current.value
  const file = selected.value
  if (!template || !file) return
  return run('upload', async () => {
    const updated = await uploadReportTemplate(file, template.version)
    if (!isCurrent()) return
    current.value = updated
    selected.value = undefined
    ElMessage.success('模板已通过校验并启用')
  })
}
function reset() {
  const template = current.value
  if (!template || template.builtin) return
  return run('reset', async () => {
    const confirmed = await ElMessageBox.confirm(
      '确认恢复内置模板？当前租户之后首次提交的报告将使用内置模板，已提交的报告不受影响。',
      '恢复内置模板',
      { confirmButtonText: '恢复', cancelButtonText: '取消', type: 'warning' }
    ).then(
      () => true,
      () => false
    )
    if (!confirmed || !isCurrent()) return
    const updated = await resetReportTemplate(template.version)
    if (!isCurrent()) return
    current.value = updated
    selected.value = undefined
    ElMessage.success('已恢复内置模板')
  })
}
defineExpose({ open })
</script>

<template>
  <el-dialog
    v-model="visible"
    title="报告模板"
    width="min(660px, 95vw)"
    top="8vh"
    :show-close="!pending"
    :close-on-press-escape="!pending"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <div v-loading="pending === 'load'" class="min-h-80px">
      <template v-if="current">
        <div class="flex flex-wrap items-center gap-10px">
          <b>当前模板</b>
          <el-tag :type="current.builtin ? 'info' : 'success'" size="small">
            {{ current.builtin ? '内置' : '自定义' }}
          </el-tag>
          <el-button
            class="ml-auto"
            type="primary"
            link
            :disabled="!!pending"
            :loading="pending === 'download'"
            @click="download"
            >下载当前模板</el-button
          >
          <el-button
            v-if="!current.builtin"
            type="primary"
            link
            :disabled="!!pending"
            :loading="pending === 'example'"
            @click="downloadExample"
            >下载内置示例</el-button
          >
        </div>
        <p class="filename">{{ current.filename }}</p>
        <el-text v-if="current.updatedAt" type="info" size="small">
          更新时间 {{ dayjs(current.updatedAt).format('YYYY-MM-DD HH:mm:ss') }}
        </el-text>
        <el-divider />
        <b>更换模板</b>
        <p class="hint">
          建议点击「{{ current.builtin ? '下载当前模板' : '下载内置示例' }}」后用 Word
          编辑。可自由调整表格和字段顺序，请在正文或表格中保留必填占位符。
        </p>
        <details class="help">
          <summary>查看占位符清单（点击占位符即可复制）</summary>
          <div class="field-list">
            <template v-for="group in fieldGroups" :key="group.title">
              <b>{{ group.title }}</b>
              <p>{{ group.hint }}</p>
              <div class="fields">
                <div v-for="(label, name) in group.fields" :key="name">
                  <span>{{ label }}</span>
                  <button type="button" @click="copyField(name)">{{ token(name) }}</button>
                </div>
              </div>
            </template>
          </div>
        </details>
        <input ref="picker" hidden type="file" accept=".docx" @change="choose" />
        <div class="flex items-center gap-10px">
          <el-button :disabled="!!pending" @click="picker?.click()">
            {{ selected ? '重新选择' : '选择文件' }}
          </el-button>
          <span v-if="selected" class="filename">{{ selected.name }}</span>
          <el-text v-else type="info">仅支持 .docx，最大 5 MB</el-text>
        </div>
        <p class="hint">仅影响当前租户之后首次提交的报告。已提交的报告沿用原模板。</p>
      </template>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
    </div>
    <template #footer>
      <div class="flex items-center">
        <el-button
          v-if="current && !current.builtin"
          link
          :disabled="!!pending"
          :loading="pending === 'reset'"
          @click="reset"
          >恢复内置模板</el-button
        >
        <div class="flex-1"></div>
        <el-button :disabled="!!pending" @click="visible = false">关闭</el-button>
        <el-button v-if="!current && error" type="primary" @click="open">重新加载</el-button>
        <el-button
          v-else
          type="primary"
          :disabled="!selected || !!pending"
          :loading="pending === 'upload'"
          @click="activate"
          >上传校验并启用</el-button
        >
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.filename {
  margin: 8px 0;
  overflow-wrap: anywhere;
}
.hint {
  margin: 12px 0;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.help {
  margin-bottom: 14px;
  font-size: 13px;
}
.help summary {
  color: var(--el-color-primary);
  cursor: pointer;
}
.field-list {
  padding: 12px;
  margin-top: 8px;
  max-height: min(32vh, 310px);
  overflow-y: auto;
  border-radius: var(--el-border-radius-base);
  background: var(--el-fill-color-light);
}
.field-list p {
  margin: 6px 0;
  line-height: 1.6;
}
.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
  column-gap: 20px;
}
.fields + b {
  display: block;
  margin-top: 12px;
}
.fields > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
}
.fields button {
  padding: 5px 0;
  color: var(--el-color-primary);
  background: transparent;
  border: 0;
  cursor: pointer;
  font-family: monospace;
  user-select: all;
}
.fields button:hover {
  text-decoration: underline;
}
</style>
