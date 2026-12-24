<template>
  <section v-if="recyclePage">
    <el-table v-loading="recycleLoading" :data="recycled" empty-text="暂无回收记录">
      <el-table-column prop="title" label="名称" min-width="160" show-overflow-tooltip />
      <el-table-column label="类型" width="95">
        <template #default="{ row }">{{ row.nodeType === 'FOLDER' ? '文件夹' : '文档' }}</template>
      </el-table-column>
      <el-table-column label="原目录" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">{{ originalLocation(row) }}</template>
      </el-table-column>
      <el-table-column label="删除人" width="110" show-overflow-tooltip>
        <template #default="{ row }">{{ row.deletedBy || '未知用户' }}</template>
      </el-table-column>
      <el-table-column label="删除时间" min-width="165">
        <template #default="{ row }">{{ kbTime(row.recycledAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="220">
        <template #default="{ row }">
          <el-button v-if="row.nodeType === 'DOCUMENT'" link @click="openPreview(row, row.id)"
            >预览</el-button
          >
          <el-button v-if="row.itemCount > 1" link @click="showEntries(row)">批次内容</el-button>
          <el-button v-if="row.canRestore" type="primary" link @click="chooseRestore(row)"
            >恢复</el-button
          >
          <span v-else class="text-12px text-[var(--el-text-color-secondary)]">联系管理员恢复</span>
          <el-button
            v-if="row.canPurge"
            link
            type="danger"
            :disabled="recycleBusy"
            @click="purge(row)"
            >永久删除</el-button
          >
        </template>
      </el-table-column>
    </el-table>
  </section>

  <Dialog v-model="entriesOpen" title="批次内容" width="min(90vw, 620px)" scroll max-height="420px">
    <el-table v-loading="entriesLoading" :data="entries" empty-text="暂无可查看的下级内容">
      <el-table-column prop="title" label="名称" show-overflow-tooltip />
      <el-table-column label="类型" width="100">
        <template #default="{ row }">{{ row.nodeType === 'FOLDER' ? '文件夹' : '文档' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="80">
        <template #default="{ row }">
          <el-button
            v-if="row.nodeType === 'DOCUMENT' && entriesBatch"
            link
            @click="openPreview(entriesBatch, row.id)"
          >
            预览
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </Dialog>

  <Dialog
    v-model="previewOpen"
    :title="previewTitle || '回收站预览'"
    width="min(96vw, 1300px)"
    scroll
    max-height="72dvh"
  >
    <div v-loading="previewLoading" class="relative min-h-120px">
      <KbWatermark v-if="space.watermarkEnabled" />
      <el-alert v-if="previewError" :title="previewError" type="warning" :closable="false" />
      <div v-else-if="previewBody" v-dompurify-html="previewBody" class="kb-rich-text"></div>
      <iframe
        v-else-if="previewFrame"
        :src="previewFrame.url"
        :sandbox="previewFrame.pdf ? undefined : ''"
        title="回收站附件预览"
        class="h-[66dvh] w-full border-0"
      ></iframe>
      <KbOfficeViewer
        v-else-if="officeConfig"
        :key="previewRun"
        :load-config="officeConfig"
        style="--kb-preview-height: 66dvh"
      />
      <el-empty v-else-if="!previewLoading" description="暂无可预览内容" />
    </div>
  </Dialog>

  <Dialog v-model="restoreOpen" title="恢复内容" width="500px">
    <p v-if="restoreEntry" class="mb-12px break-words">
      {{ restoreEntry.title }} · 本次删除共 {{ restoreEntry.itemCount }} 项
    </p>
    <p v-if="restoreNotice" class="mb-12px text-13px text-[var(--el-text-color-secondary)]">
      {{ restoreNotice }}
    </p>
    <el-select
      v-if="restoreEntry?.canChooseDestination"
      v-model="restoreParent"
      class="!w-full"
      placeholder="请选择恢复位置"
      aria-label="恢复位置"
      filterable
    >
      <el-option v-if="rootActions?.includes('UPLOAD')" :value="0" label="知识库根目录" />
      <el-option
        v-for="node in restoreDestinations"
        :key="node.id"
        :label="folderPath(node.id)"
        :value="node.id"
      />
    </el-select>
    <template #footer>
      <el-button :disabled="recycleBusy" @click="restoreOpen = false">取消</el-button>
      <el-button
        type="primary"
        :loading="recycleBusy"
        :disabled="restoreParent === undefined"
        @click="restore"
      >
        恢复
      </el-button>
    </template>
  </Dialog>

  <Dialog v-model="archiveOpen" title="导入归档 ZIP" width="520px">
    <p class="mb-10px text-13px text-[var(--el-text-color-secondary)]">
      仅支持新版知识库导出的归档 ZIP。普通 ZIP 请先解压，再通过「批量导入」选择文件或文件夹。
    </p>
    <div class="flex flex-wrap items-center gap-12px">
      <el-select v-model="archiveParent" class="!w-210px" clearable placeholder="导入到库根目录">
        <el-option
          v-for="node in destinations"
          :key="node.id"
          :label="node.title"
          :value="node.id"
        />
      </el-select>
      <el-button :disabled="busy" @click="fileInput?.click()">导入 ZIP</el-button>
      <input
        ref="fileInput"
        type="file"
        accept=".zip,application/zip"
        hidden
        @change="importArchive"
      />
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import KbWatermark from './KbWatermark.vue'
import { useMessage } from '@/hooks/web/useMessage'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import request from '@/config/axios'
import { restoreRecycled, type KbNode } from '@/api/kb/node'
import type { KbAction, KbSpace } from '@/api/kb/space'
import { kbTime } from './kbTime'
import { imageDataUrl, renderMarkdownWithImageLoader } from './kbMarkdown'
import { createAttachmentPreview } from './kbAttachmentPreview'
import KbOfficeViewer from './KbOfficeViewer.vue'

const props = defineProps<{
  space: KbSpace
  nodes: KbNode[]
  rootActions?: KbAction[]
  recyclePage?: boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const message = useMessage()
const restoreOpen = ref(false)
const recycleLoading = ref(false)
const recycleBusy = ref(false)
const restoreEntry = ref<Recycled>()
const restoreParent = ref<number>()
const archiveParent = ref<number>()
const restoreDestinations = computed(() =>
  props.nodes.filter((node) => !node.draft && node.actions.includes('UPLOAD'))
)
const destinations = computed(() =>
  props.nodes.filter((node) => node.type === 'FOLDER' && node.actions.includes('UPLOAD'))
)
const archiveOpen = ref(false)
const busy = ref(false)
const fileInput = ref<HTMLInputElement>()
interface Recycled {
  id: number
  parentId: number | null
  nodeType: KbNode['type']
  deletedBy?: string
  itemCount: number
  originalParentPurged: boolean
  canRestore: boolean
  canPurge: boolean
  canChooseDestination: boolean
  revision: number
  title: string
  recycledAt: string
}
interface BatchEntry {
  id: number
  title: string
  nodeType: KbNode['type']
}
const entriesOpen = ref(false)
const entriesBatch = ref<Recycled>()
const entriesLoading = ref(false)
const entries = ref<BatchEntry[]>([])

async function showEntries(item: Recycled) {
  if (entriesLoading.value) return
  entries.value = []
  entriesBatch.value = item
  entriesOpen.value = true
  entriesLoading.value = true
  try {
    entries.value = await request.get({
      url: '/kb/operation/recycle/entries',
      params: { spaceId: props.space.id, id: item.id, revision: item.revision }
    })
  } finally {
    entriesLoading.value = false
  }
}

interface RecyclePreview {
  title: string
  body?: string
  filename?: string
  contentType?: string
  versionNo: number
}
const previewOpen = ref(false)
const previewLoading = ref(false)
const previewTitle = ref('')
const previewBody = ref('')
const previewError = ref('')
const previewFrame = ref<Awaited<ReturnType<typeof createAttachmentPreview>>>()
const officeConfig = ref<() => Promise<{ docServerUrl: string; config: Record<string, unknown> }>>()
const previewRun = ref(0)

function resetPreview() {
  previewRun.value++
  if (previewFrame.value) URL.revokeObjectURL(previewFrame.value.url)
  previewFrame.value = undefined
  officeConfig.value = undefined
  previewTitle.value = ''
  previewBody.value = ''
  previewError.value = ''
}

watch(previewOpen, (open) => {
  if (!open) resetPreview()
})
onBeforeUnmount(resetPreview)

async function openPreview(batch: Recycled, nodeId: number) {
  resetPreview()
  const run = previewRun.value
  previewOpen.value = true
  previewLoading.value = true
  const target = { spaceId: props.space.id, batchId: batch.id, revision: batch.revision, nodeId }
  const base = '/kb/document/recycle-'
  try {
    const item = await request.get<RecyclePreview>({ url: base + 'preview', params: target })
    if (run !== previewRun.value) return
    previewTitle.value = item.title
    const params = { ...target, versionNo: item.versionNo }
    if (!item.filename) {
      const body = await renderMarkdownWithImageLoader(item.body ?? '', async (imageId) =>
        imageDataUrl(
          await request.download<Blob>({ url: base + 'image', params: { ...params, imageId } })
        )
      )
      if (run === previewRun.value) previewBody.value = body
    } else if (/\.(pdf|docx?|xlsx?|pptx?)$/i.test(item.filename)) {
      officeConfig.value = () => request.get({ url: base + 'office-preview', params })
    } else if (/^(application\/pdf$|image\/|text\/)/i.test(item.contentType ?? '')) {
      const blob = await request.download<Blob>({ url: base + 'attachment', params })
      const frame = await createAttachmentPreview(blob)
      if (run === previewRun.value) previewFrame.value = frame
      else URL.revokeObjectURL(frame.url)
    } else {
      previewError.value = '此文件格式暂不支持在线预览。'
    }
  } catch {
    if (run === previewRun.value)
      previewError.value = '暂时无法预览，请确认条目仍在回收站且您拥有预览权限。'
  } finally {
    if (run === previewRun.value) previewLoading.value = false
  }
}

const recycled = ref<Recycled[]>([])

onMounted(() => {
  if (props.recyclePage) void openRecycle()
})

const nodeById = computed(() => new Map(props.nodes.map((node) => [node.id, node])))
const restoreNotice = computed(() => {
  const item = restoreEntry.value
  if (!item) return ''
  if (item.originalParentPurged) return '原位置已永久删除，请选择新的恢复位置。'
  if (restoreParent.value === undefined) {
    return item.canChooseDestination
      ? '原位置不可用或没有写入权限，请选择新的恢复位置。'
      : '原位置不可用或没有写入权限，请联系知识库管理员恢复。'
  }
  return item.canChooseDestination ? '' : `恢复到${originalLocation(item)}`
})

function folderPath(id: number) {
  const parts: string[] = []
  let node = nodeById.value.get(id)
  while (node) {
    parts.unshift(node.title)
    node = node.parentId == null ? undefined : nodeById.value.get(node.parentId)
  }
  return parts.join(' / ')
}

function originalLocation(item: Recycled) {
  if (item.originalParentPurged) return '原目录已永久删除'
  if (item.parentId == null) return '知识库根目录'
  return folderPath(item.parentId) || '原目录不可用'
}

async function openRecycle() {
  recycleLoading.value = true
  try {
    recycled.value = await request.get({
      url: '/kb/operation/recycle',
      params: { spaceId: props.space.id }
    })
  } finally {
    recycleLoading.value = false
  }
}

function chooseRestore(item: Recycled) {
  restoreEntry.value = item
  restoreParent.value = undefined
  if (!item.originalParentPurged) {
    if (item.parentId == null && props.rootActions?.includes('UPLOAD')) restoreParent.value = 0
    else restoreParent.value = restoreDestinations.value.find((node) => node.id === item.parentId)?.id
  }
  restoreOpen.value = true
}

async function restore() {
  const item = restoreEntry.value
  if (!item || restoreParent.value === undefined || recycleBusy.value) return
  recycleBusy.value = true
  try {
    const target = restoreParent.value || null
    if (item.originalParentPurged || target !== item.parentId) {
      await message.confirm('恢复到新位置可能改变访问范围。请确认目标位置的权限适合这些内容。')
    }
    await restoreRecycled(item.id, props.space.id, item.revision, target)
    restoreOpen.value = false
    emit('changed')
    await openRecycle()
  } finally {
    recycleBusy.value = false
  }
}

async function purge(item: Recycled) {
  if (recycleBusy.value) return
  recycleBusy.value = true
  try {
    await message.confirm(
      `永久删除「${item.title}」及本次回收的共 ${item.itemCount} 项内容？操作后无法恢复。`
    )
    await request.delete({
      url: '/kb/operation/recycle',
      params: { spaceId: props.space.id, id: item.id, revision: item.revision }
    })
    await openRecycle()
  } finally {
    recycleBusy.value = false
  }
}

async function importArchive(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    const count = await request.post<number>({
      url: '/kb/operation/archive',
      params: { spaceId: props.space.id, parentId: archiveParent.value || undefined },
      headers: { 'Content-Type': 'application/zip' },
      data: file,
      // 与大文件导出保持一致，避免 150s 默认超时中断 ZIP 导入。
      timeout: 600_000
    })
    message.success('已导入 ' + count + ' 篇文档')
    emit('changed')
  } finally {
    busy.value = false
  }
}

/** 入口已收进库详情顶部「更多」，这里只负责打开对话框，内部归档逻辑不变。 */
function openArchive(parentId?: number) {
  archiveParent.value = parentId
  archiveOpen.value = true
}

defineExpose({ openArchive })
</script>
