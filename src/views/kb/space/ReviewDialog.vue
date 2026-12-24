<template>
  <component
    :is="workbench ? ElDrawer : Dialog"
    v-model="visible"
    :title="workbench && document ? document.node.title : title"
    v-bind="workbench ? { size: 'min(900px, 100%)', destroyOnClose: true } : { width: '760px' }"
  >
    <template v-if="workbench && document">
      <div class="mb-12px flex justify-end">
        <el-button link type="primary" @click="openDocument">打开文档详情</el-button>
      </div>
      <div class="relative">
        <KbWatermark v-if="document.watermarkEnabled" />
        <KbMarkdownBody
          v-if="document.body"
          class="mb-16px max-h-420px overflow-auto rounded border border-solid border-[var(--el-border-color)] p-12px"
          :body="document.body"
          :node-id="document.node.id"
          :version="document.versionNo"
        />
        <KbOfficeViewer
          v-else-if="officePreview"
          :key="document.node.id + ':' + document.versionNo"
          :id="document.node.id"
          :version-no="document.versionNo"
          class="mb-16px h-420px"
        />
        <iframe
          v-else-if="attachmentPreview"
          :src="attachmentPreview.url"
          title="审阅文件预览"
          class="mb-16px h-420px w-full border-0"
          :sandbox="attachmentPreview.pdf ? undefined : ''"
        ></iframe>
        <p v-else-if="previewUnavailable" class="text-13px text-[var(--el-text-color-secondary)]">
          无法在这里预览，请打开文档详情。
        </p>
      </div>
      <el-divider content-position="left">审阅记录</el-divider>
    </template>
    <el-table :data="history" empty-text="暂无审阅记录">
      <el-table-column label="结论" width="100"
        ><template #default="{ row }">{{
          reviewLabels[row.result as ReviewResult]
        }}</template></el-table-column
      >
      <el-table-column label="日期" width="120">
        <template #default="{ row }">{{ kbDate(row.reviewedOn) }}</template>
      </el-table-column>
      <el-table-column prop="remark" label="备注" />
      <el-table-column label="审阅人" width="120">
        <template #default="{ row }">{{ row.reviewerName || row.reviewedBy }}</template>
      </el-table-column>
    </el-table>
    <el-form
      v-if="active?.canEdit"
      v-hasPermi="['kb:review:submit']"
      class="mt-12px"
      label-width="100px"
    >
      <el-form-item label="审阅结论">
        <el-select v-model="result">
          <el-option
            v-for="(label, value) in reviewLabels"
            :key="value"
            :label="label"
            :value="value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="备注"
        ><el-input
v-model="remark" type="textarea" :rows="3" maxlength="2000" show-word-limit
          :placeholder="result === 'REPLACED' || result === 'ABOLISHED' ? '请填写替代或作废原因' : '填写审阅备注'"
      /></el-form-item>
      <el-button type="primary" :loading="saving" @click="submit">提交审阅</el-button>
    </el-form>
    <div v-if="hasNext" class="mt-12px flex justify-end"
      ><el-button :disabled="saving" @click="emit('next')">下一份</el-button></div
    >
  </component>
</template>

<script setup lang="ts">
import KbWatermark from './KbWatermark.vue'
import { computed, ref, watch } from 'vue'
import { ElDrawer } from 'element-plus'
import { Dialog } from '@/components/dialog'
import { getAttachment, type KbDocument } from '@/api/kb/document'
import KbMarkdownBody from './KbMarkdownBody.vue'
import KbOfficeViewer from './KbOfficeViewer.vue'
import { kbDate } from './kbTime'
import { createAttachmentPreview } from './kbAttachmentPreview'
import { useMessage } from '@/hooks/web/useMessage'
import {
  listReviewHistory,
  reviewLabels,
  submitReview,
  type ReviewRecord,
  type ReviewResult
} from '@/api/kb/metadata'

defineProps<{ title: string; hasNext?: boolean; workbench?: boolean }>()
const emit = defineEmits<{ submitted: []; next: []; openDocument: [id: number] }>()
const message = useMessage()
const visible = ref(false)
const saving = ref(false)
const history = ref<ReviewRecord[]>([])
const document = ref<KbDocument>()
const officePreview = computed(() => {
  const item = document.value
  return item?.node.actions.includes('PREVIEW') &&
    /\.(pdf|docx?|xlsx?|pptx?)$/i.test(item.attachment?.filename ?? '')
})
type AttachmentPreview = Awaited<ReturnType<typeof createAttachmentPreview>>
const attachmentPreview = ref<AttachmentPreview>()
const previewUnavailable = ref(false)

watch([visible, document], async ([isOpen, item], _, onCleanup) => {
  attachmentPreview.value = undefined
  previewUnavailable.value = false
  if (!isOpen || !item?.attachment || officePreview.value) return
  if (!item.node.actions.includes('PREVIEW') || !/\.(png|jpe?g|gif|webp|txt)$/i.test(item.attachment.filename)) {
    previewUnavailable.value = true
    return
  }
  let active = true
  onCleanup(() => {
    active = false
    if (attachmentPreview.value) URL.revokeObjectURL(attachmentPreview.value.url)
  })
  try {
    const preview = await createAttachmentPreview(await getAttachment(item.node.id, item.versionNo, true))
    if (active) attachmentPreview.value = preview
    else URL.revokeObjectURL(preview.url)
  } catch {
    if (active) previewUnavailable.value = true
  }
})

function openDocument() {
  if (!document.value) return
  visible.value = false
  emit('openDocument', document.value.node.id)
}

const result = ref<ReviewResult>('VALID')
const remark = ref('')
const active = ref<{ id: number; canEdit: boolean }>()
let generation = 0

async function open(id: number, canEdit: boolean, preview?: KbDocument) {
  const attempt = ++generation
  const rows = await listReviewHistory(id)
  if (attempt !== generation) return
  active.value = { id, canEdit }
  history.value = rows
  document.value = preview
  result.value = 'VALID'
  remark.value = ''
  visible.value = true
}
async function submit() {
  const item = active.value
  if (!item?.canEdit || saving.value) return
  if ((result.value === 'REPLACED' || result.value === 'ABOLISHED') && !remark.value.trim()) {
    message.warning('替代或作废需要填写原因')
    return
  }
  saving.value = true
  try {
    await submitReview(item.id, { result: result.value, remark: remark.value })
    if (active.value === item) await open(item.id, item.canEdit, document.value)
    emit('submitted')
    message.success('已提交审阅')
  } finally {
    saving.value = false
  }
}
defineExpose({ open })
</script>
