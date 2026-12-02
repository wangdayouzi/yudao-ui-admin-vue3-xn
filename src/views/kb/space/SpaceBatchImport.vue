<template>
  <input ref="folderInput" type="file" hidden multiple webkitdirectory @change="pickFolder" />
  <Dialog v-model="visible" title="批量导入" width="820px" :close-on-click-modal="false">
    <el-form label-width="110px">
      <el-form-item label="本地来源">
        <div class="flex w-full flex-wrap items-center gap-8px">
          <el-button @click="folderInput?.click()">选择文件夹</el-button>
          <el-button @click="fileInput?.click()">选择文件</el-button>
          <span class="text-12px text-[var(--el-text-color-secondary)]">
            {{ files.length ? `已选 ${files.length} 个文件` : '支持整个文件夹连同子目录一起导入' }}
          </span>
          <input ref="fileInput" type="file" hidden multiple @change="pickFiles" />
        </div>
      </el-form-item>
      <el-form-item label="导入到">
        <el-tree-select
          v-model="targetParent"
          class="!w-full"
          :data="folderOptions"
          check-strictly
          default-expand-all
          :render-after-expand="false"
          placeholder="选择知识库中的目录"
        />
      </el-form-item>
      <el-form-item label="导入选项">
        <div class="flex w-full flex-col gap-6px">
          <el-checkbox v-model="keepStructure" :disabled="!hasRelativePath">
            保留本地文件夹结构（自动创建同名子文件夹）
          </el-checkbox>
          <el-checkbox v-model="skipExisting">跳过目标目录中同名文档</el-checkbox>
        </div>
      </el-form-item>
    </el-form>

    <el-alert
      v-if="files.length"
      class="mb-10px"
      type="info"
      :closable="false"
      :title="`共 ${files.length} 个文件，合计 ${formatSize(totalSize)}；单个文件不超过 200 MB，超出会跳过。`"
    />

    <div v-if="files.length" class="kb-import-list max-h-260px overflow-y-auto border border-solid border-[var(--el-border-color-lighter)]">
      <div
        v-for="file in files"
        :key="file.key"
        class="flex items-center gap-8px border-0 border-b border-solid border-[var(--el-border-color-lighter)] px-10px py-6px text-13px last:border-b-0"
      >
        <Icon :icon="statusIcon(file)" :class="statusClass(file)" />
        <span class="min-w-0 flex-1 truncate" :title="file.path">{{ file.path }}</span>
        <span class="shrink-0 text-12px text-[var(--el-text-color-secondary)]">{{
          formatSize(file.size)
        }}</span>
        <span class="w-90px shrink-0 text-right text-12px" :class="statusClass(file)">{{
          file.status
        }}</span>
      </div>
    </div>

    <el-progress
      v-if="running || done"
      class="mt-12px"
      :percentage="percentage"
      :status="failed && !running ? 'warning' : undefined"
    />
    <p v-if="done" class="mt-6px text-13px">
      导入完成：成功 {{ succeeded }} 个，跳过 {{ skipped }} 个，失败 {{ failed
      }}<span v-if="failed" class="text-[var(--el-color-danger)]">（失败原因见上方列表）</span>
    </p>

    <template #footer>
      <div class="flex items-center justify-end gap-8px">
        <span class="mr-auto text-12px text-[var(--el-text-color-secondary)]">{{ progressText }}</span>
        <el-button @click="close">{{ running ? '停止' : '关闭' }}</el-button>
        <el-button type="primary" :loading="running" :disabled="!canImport" @click="startImport">
          开始导入
        </el-button>
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMessage } from '@/hooks/web/useMessage'
import * as api from '@/api/kb/document'
import { createFolder } from '@/api/kb/node'
import type { KbNode } from '@/api/kb/node'
import type { KbAction } from '@/api/kb/space'

interface ImportFile {
  key: string
  /** 相对路径，选择文件夹时形如「合同/2026/年度.pdf」 */
  path: string
  name: string
  dir: string
  file: File
  size: number
  status: string
  state: 'pending' | 'importing' | 'ok' | 'skip' | 'error'
  reason?: string
}

const props = defineProps<{
  spaceId: number
  nodes: KbNode[]
  rootActions: KbAction[]
}>()
const emit = defineEmits<{ changed: [] }>()
const message = useMessage()

const MAX_SIZE = 200 * 1024 * 1024
const visible = ref(false)
const files = ref<ImportFile[]>([])
const targetParent = ref<number>(0)
const keepStructure = ref(true)
const skipExisting = ref(true)
const running = ref(false)
const done = ref(false)
const cancelRequested = ref(false)
const folderInput = ref<HTMLInputElement>()
const fileInput = ref<HTMLInputElement>()

const hasRelativePath = computed(() =>
  files.value.some((item) => item.dir && item.dir !== '.')
)
const totalSize = computed(() => files.value.reduce((sum, item) => sum + item.size, 0))
const succeeded = computed(() => files.value.filter((item) => item.state === 'ok').length)
const skipped = computed(() => files.value.filter((item) => item.state === 'skip').length)
const failed = computed(() => files.value.filter((item) => item.state === 'error').length)
const processed = computed(
  () => files.value.filter((item) => ['ok', 'skip', 'error'].includes(item.state)).length
)
const percentage = computed(() =>
  files.value.length ? Math.round((processed.value / files.value.length) * 100) : 0
)
const progressText = computed(() => {
  if (!files.value.length) return ''
  if (!running.value && !done.value) return `待导入 ${files.value.length} 个文件`
  return `${processed.value} / ${files.value.length}`
})
const canImport = computed(
  () => !!files.value.length && !running.value && targetParent.value !== undefined
)

type FolderOption = { value: number; label: string; children: FolderOption[] }

/** 只允许导入到可上传的目录；根目录用 0 表示。 */
const folderOptions = computed<FolderOption[]>(() => {
  const folders = props.nodes.filter(
    (node) => node.type === 'FOLDER' && node.actions.includes('UPLOAD')
  )
  const build = (parentId: number | null): FolderOption[] =>
    folders
      .filter((node) => (node.parentId ?? null) === parentId)
      .map((node) => ({
        value: node.id,
        label: node.title,
        children: build(node.id)
      }))
  const roots = build(null)
  const canUploadRoot = props.rootActions.includes('UPLOAD')
  return canUploadRoot ? [{ value: 0, label: '根目录', children: roots }] : roots
})

function formatSize(value: number) {
  if (value < 1024) return value + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB'
  return (value / 1024 / 1024).toFixed(1) + ' MB'
}

function statusIcon(item: ImportFile) {
  if (item.state === 'ok') return 'ep:circle-check'
  if (item.state === 'skip') return 'ep:remove'
  if (item.state === 'error') return 'ep:circle-close'
  if (item.state === 'importing') return 'ep:loading'
  return 'ep:document'
}

function statusClass(item: ImportFile) {
  if (item.state === 'ok') return 'text-[var(--el-color-success)]'
  if (item.state === 'error') return 'text-[var(--el-color-danger)]'
  if (item.state === 'skip') return 'text-[var(--el-text-color-secondary)]'
  return 'text-[var(--el-text-color-regular)]'
}

let sequence = 0
function toImportFile(file: File): ImportFile {
  // webkitRelativePath 形如「合同/2026/年度.pdf」，没有目录时只是文件名
  const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
  const segments = path.split('/')
  const name = segments.pop() || file.name
  return {
    key: `${++sequence}`,
    path,
    name,
    dir: segments.join('/'),
    file,
    size: file.size,
    status: sizeStatus(file.size),
    state: file.size > MAX_SIZE ? 'skip' : 'pending'
  }
}

function sizeStatus(size: number) {
  return size > MAX_SIZE ? '超过 200 MB' : '待导入'
}

function pickFolder(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  input.value = ''
  if (!picked.length) return
  files.value = picked.map(toImportFile)
  done.value = false
  keepStructure.value = true
  visible.value = true
}

function pickFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  input.value = ''
  if (!picked.length) return
  files.value = picked.map(toImportFile)
  done.value = false
  keepStructure.value = false
}

function resetImport(parentId?: number | null) {
  files.value = []
  done.value = false
  running.value = false
  cancelRequested.value = false
  keepStructure.value = true
  skipExisting.value = true
  targetParent.value = parentId ?? 0
}

function open(parentId?: number | null) {
  if (running.value) return
  resetImport(parentId)
  visible.value = true
}

function openFolder(parentId?: number | null) {
  if (running.value) return
  resetImport(parentId)
  folderInput.value?.click()
}

function close() {
  if (running.value) {
    cancelRequested.value = true
    return
  }
  visible.value = false
}

/** 目标目录下已有同名文档时跳过，避免重复导入产生多份。 */
function existingTitles(): Set<string> {
  const parentId = targetParent.value || null
  return new Set(
    props.nodes
      .filter((node) => node.type === 'DOCUMENT' && (node.parentId ?? null) === parentId)
      .map((node) => node.title)
  )
}

async function startImport() {
  if (!canImport.value) return
  running.value = true
  done.value = false
  cancelRequested.value = false
  const existing = skipExisting.value ? existingTitles() : new Set<string>()
  const folderCache = new Map<string, number>()
  const canPublish = canPublishTo(targetParent.value)
  for (const item of files.value) {
    if (cancelRequested.value) {
      item.status = item.state === 'pending' ? '已停止' : item.status
      continue
    }
    if (item.state !== 'pending') continue
    const title = item.name
    if (existing.has(title)) {
      item.state = 'skip'
      item.status = '同名已存在'
      continue
    }
    item.state = 'importing'
    item.status = '导入中…'
    try {
      const parentId = await ensureFolder(item.dir, folderCache)
      const attachment = await api.stageAttachment(props.spaceId, parentId, item.file)
      await api.createDocument({
        title,
        body: null,
        attachmentId: attachment.id,
        publish: canPublish,
        spaceId: props.spaceId,
        parentId,
        requestId: crypto.randomUUID(),
        type: 'FILE'
      })
      existing.add(title)
      item.state = 'ok'
      item.status = canPublish ? '已导入' : '已存为草稿'
    } catch (error) {
      item.state = 'error'
      item.reason = error instanceof Error ? error.message : '导入失败'
      item.status = item.reason
    }
  }
  running.value = false
  done.value = true
  emit('changed')
  const summary = `导入结束：成功 ${succeeded.value}，跳过 ${skipped.value}，失败 ${failed.value}`
  if (failed.value) message.warning(summary)
  else message.success(summary)
}

function canPublishTo(parentId: number) {
  if (!parentId) return props.rootActions.includes('PUBLISH')
  const node = props.nodes.find((item) => item.id === parentId)
  return node ? node.actions.includes('PUBLISH') : false
}

/** 按相对目录逐级创建（或复用）文件夹，返回叶子目录的节点编号。 */
async function ensureFolder(dir: string, cache: Map<string, number>): Promise<number | null> {
  if (!keepStructure.value || !dir || dir === '.') return targetParent.value || null
  const segments = dir.split('/').filter(Boolean)
  let parent: number | null = targetParent.value || null
  let prefix = ''
  for (const segment of segments) {
    prefix = prefix ? `${prefix}/${segment}` : segment
    const cached = cache.get(prefix)
    if (cached) {
      parent = cached
      continue
    }
    const existing = props.nodes.find(
      (node) => node.type === 'FOLDER' && (node.parentId ?? null) === parent && node.title === segment
    )
    if (existing) {
      cache.set(prefix, existing.id)
      parent = existing.id
      continue
    }
    const created = await createFolder({
      spaceId: props.spaceId,
      parentId: parent,
      title: segment,
      requestId: crypto.randomUUID()
    })
    cache.set(prefix, created)
    parent = created
  }
  return parent
}

defineExpose({ open, openFolder })
</script>
