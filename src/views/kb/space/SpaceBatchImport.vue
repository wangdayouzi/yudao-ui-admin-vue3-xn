<template>
  <Dialog
    v-model="visible"
    title="批量导入"
    width="820px"
    :close-on-click-modal="false"
  >
    <el-form label-width="110px" :disabled="running">
      <el-form-item label="本地来源">
        <div
          class="flex w-full flex-wrap items-center gap-8px"
        >
          <el-button type="primary" @click="fileInput?.click()">
            添加文件
          </el-button>
          <el-button v-if="canImportFolder" @click="folderInput?.click()">添加文件夹</el-button>
          <el-button v-if="files.length" text :disabled="pendingSelections > 0" @click="clearFiles">清空</el-button>
          <span class="text-12px text-[var(--el-text-color-secondary)]">
            {{ files.length ? `已选 ${files.length} 个文件` : '尚未选择文件' }}
          </span>
          <div
            v-if="!running"
            class="mt-4px w-full flex flex-col items-center justify-center gap-4px rounded-md border border-dashed border-[var(--el-color-primary)] bg-[var(--el-color-primary-light-9)] px-12px py-16px text-[var(--el-color-primary)]"
            @dragover.prevent
            @drop.prevent="dropFiles"
          >
            <Icon icon="ep:upload-filled" :size="24" />
            <span class="font-500">拖拽文件到这里</span>
            <span class="text-12px text-[var(--el-text-color-secondary)]">可以从不同文件夹分次添加</span>
          </div>
          <input ref="fileInput" type="file" hidden multiple @change="pickFiles" />
          <input
            v-if="canImportFolder"
            ref="folderInput"
            type="file"
            hidden
            multiple
            webkitdirectory
            @change="pickFiles"
          />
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
          <el-checkbox v-if="hasRelativePath" v-model="keepStructure">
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
      :title="`共 ${files.length} 个文件，合计 ${formatSize(totalSize)}。普通附件限 200 MB，视频支持断点续传。`"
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
        <span
          v-if="nameConflicts.has(file.key)"
          class="shrink-0 text-right text-12px text-[var(--el-color-warning)]"
        >
          {{ nameConflicts.get(file.key) }}
        </span>
        <span v-else class="w-90px shrink-0 text-right text-12px" :class="statusClass(file)">
          {{ file.status }}
        </span>
        <el-button
          v-if="!running && (!done || file.state === 'pending')"
          link
          type="danger"
          @click="removeFile(file.key)"
        >移除</el-button>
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
import { isVideoAttachment, ordinaryAttachmentLimit, stageKbAttachment } from './kbAttachmentUpload'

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
  canImportFolder: boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const message = useMessage()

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
const pendingSelections = ref(0)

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
  () => (!done.value ? files.value.length > 0 : files.value.some((item) => item.state === 'pending'))
    && !running.value && !pendingSelections.value && targetParent.value !== undefined
)

function importTitle(name: string) {
  return (/\.(md|markdown)$/i.test(name) ? name.replace(/\.(md|markdown)$/i, '') || name : name).trim()
}

function targetSegments(dir: string) {
  return keepStructure.value && dir && dir !== '.' ? dir.split('/').filter(Boolean) : []
}

const nameConflicts = computed(() => {
  const conflicts = new Map<string, string>()
  if (running.value || done.value || targetParent.value === undefined) return conflicts

  const folders = new Map<string, number>()
  const existing = new Map<number | null, Set<string>>()
  for (const node of props.nodes) {
    const parent = node.parentId ?? null
    if (node.type === 'FOLDER') {
      folders.set(JSON.stringify([parent, node.title]), node.id)
    } else {
      const titles = existing.get(parent) ?? new Set<string>()
      titles.add(node.title)
      existing.set(parent, titles)
    }
  }

  const queued = new Set<string>()
  for (const file of files.value) {
    if (file.state !== 'pending') continue
    const title = importTitle(file.name)
    const segments = targetSegments(file.dir)
    let parent: number | null | undefined = targetParent.value || null
    for (const segment of segments) {
      parent = folders.get(JSON.stringify([parent, segment]))
      if (parent === undefined) break
    }
    const key = JSON.stringify([segments, title])
    if (parent !== undefined && existing.get(parent)?.has(title)) {
      conflicts.set(file.key, '目标已有同名')
    } else if (queued.has(key)) {
      conflicts.set(file.key, '待导入列表重名')
    }
    queued.add(key)
  }
  return conflicts
})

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
  const tooLarge = !isVideoAttachment(name) && file.size > ordinaryAttachmentLimit
  return {
    key: `${++sequence}`,
    path,
    name,
    dir: segments.join('/'),
    file,
    size: file.size,
    status: tooLarge ? '超过 200 MB' : '待导入',
    state: tooLarge ? 'skip' : 'pending'
  }
}


let selectionGeneration = 0

async function appendFiles(picked: File[]) {
  if (!picked.length || running.value) return
  const selection = selectionGeneration
  pendingSelections.value++
  try {
    const archiveManifests = await Promise.all(picked.filter((file) => file.name === 'manifest.json')
      .map(async (file) => /"format"\s*:\s*"kb-platform-v[12]"/.test(await file.slice(0, 4096).text())))
    if (selection !== selectionGeneration || !visible.value) return
    if (archiveManifests.some(Boolean)) {
      message.warning('检测到知识库归档清单，请用原 ZIP 从「导入归档 ZIP」恢复')
      return
    }
    if (done.value && !files.value.some((item) => item.state === 'pending')) clearFiles()
    files.value = files.value.concat(picked.map(toImportFile))
  } catch {
    if (selection === selectionGeneration && visible.value) message.warning('无法读取所选文件，请重新添加')
  } finally {
    if (selection === selectionGeneration) pendingSelections.value--
  }
}

function pickFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  input.value = ''
  return appendFiles(picked)
}

function dropFiles(event: DragEvent) {
  if (running.value || !event.dataTransfer) return
  const items = Array.from(event.dataTransfer.items).filter((item) => item.kind === 'file')
  const entries = items.map((item) => ({ item, entry: item.webkitGetAsEntry?.() }))
  if (entries.some(({ entry }) => entry?.isDirectory)) {
    message.warning('添加整份目录请使用「添加文件夹」')
  }
  return appendFiles(items.length
    ? entries.filter(({ entry }) => !entry?.isDirectory).flatMap(({ item }) => item.getAsFile() ?? [])
    : Array.from(event.dataTransfer.files))
}

function clearFiles() {
  files.value = []
  done.value = false
}

function removeFile(key: string) {
  files.value = files.value.filter((item) => item.key !== key)
}

function open(parentId?: number | null) {
  if (running.value) return
  selectionGeneration++
  pendingSelections.value = 0
  clearFiles()
  running.value = false
  cancelRequested.value = false
  keepStructure.value = true
  skipExisting.value = true
  targetParent.value = parentId ?? 0
  visible.value = true
}

function close() {
  if (running.value) {
    cancelRequested.value = true
    return
  }
  visible.value = false
}

async function startImport() {
  if (!canImport.value) return
  running.value = true
  done.value = false
  cancelRequested.value = false
  const existing = new Map<number | null, Set<string>>()
  if (skipExisting.value) {
    for (const node of props.nodes) {
      if (node.type !== 'DOCUMENT') continue
      const parent = node.parentId ?? null
      const titles = existing.get(parent) ?? new Set<string>()
      titles.add(node.title)
      existing.set(parent, titles)
    }
  }
  const folderCache = new Map<string, FolderDestination>()
  for (const item of files.value) {
    if (cancelRequested.value) {
      item.status = item.state === 'pending' ? '已停止' : item.status
      continue
    }
    if (item.state !== 'pending') continue
    const isMarkdown = /\.(md|markdown)$/i.test(item.name)
    const title = importTitle(item.name)
    item.state = 'importing'
    item.status = '导入中…'
    try {
      const { parentId, canPublish } = await ensureFolder(item.dir, folderCache)
      const titles = existing.get(parentId) ?? new Set<string>()
      if (skipExisting.value && titles.has(title)) {
        item.state = 'skip'
        item.status = '同名已存在'
        continue
      }
      let body: string | null = null
      let attachmentId: string | null = null
      if (isMarkdown) {
        if (item.file.size > 4_000_000) throw new Error('Markdown 正文最多 100 万字符')
        body = await item.file.text()
        if (body.length > 1_000_000) throw new Error('Markdown 正文最多 100 万字符')
      } else {
        attachmentId = (await stageKbAttachment(props.spaceId, parentId, item.file,
          (status) => { item.status = status })).id
      }
      await api.createDocument({
        title,
        body,
        attachmentId,
        publish: canPublish,
        spaceId: props.spaceId,
        parentId,
        requestId: crypto.randomUUID(),
        type: isMarkdown ? 'RICH_TEXT' : 'FILE'
      })
      titles.add(title)
      existing.set(parentId, titles)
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

interface FolderDestination {
  parentId: number | null
  canPublish: boolean
}

async function ensureFolder(dir: string, cache: Map<string, FolderDestination>): Promise<FolderDestination> {
  let destination: FolderDestination = {
    parentId: targetParent.value || null,
    canPublish: canPublishTo(targetParent.value)
  }
  let prefix = ''
  for (const segment of targetSegments(dir)) {
    prefix = prefix ? `${prefix}/${segment}` : segment
    const cached = cache.get(prefix)
    if (cached) {
      destination = cached
      continue
    }
    const existing = props.nodes.find(
      (node) => node.type === 'FOLDER' && (node.parentId ?? null) === destination.parentId && node.title === segment
    )
    if (existing) {
      destination = { parentId: existing.id, canPublish: existing.actions.includes('PUBLISH') }
    } else {
      const created = await createFolder({
        spaceId: props.spaceId,
        parentId: destination.parentId,
        title: segment,
        requestId: crypto.randomUUID()
      })
      destination = { parentId: created, canPublish: destination.canPublish }
    }
    cache.set(prefix, destination)
  }
  return destination
}

defineExpose({ open })
</script>
