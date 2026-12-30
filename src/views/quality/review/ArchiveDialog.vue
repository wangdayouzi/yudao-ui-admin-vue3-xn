<script setup lang="ts">
import type { ArchiveManifest, ReportFormat, Row } from '@/api/quality'
import { ElMessage, ElMessageBox } from 'element-plus'
import { archiveFile, archiveManifest } from '@/api/quality'
import { directoryPicker, createArchiveWriter } from './reportArchive'
import { useQualityTenant } from '../useQualityTenant'
const isCurrent = useQualityTenant()

const visible = ref(false)
const chooseDirectory = directoryPicker()
const supported = !!chooseDirectory
const loading = ref(false)
const selectedOnly = ref(false)
const selected = ref<number[]>([])
const formats = ref<ReportFormat[]>(['docx', 'pdf'])
const manifest = shallowRef<ArchiveManifest>()
const error = ref('')
const running = ref(false)
const finished = ref(false)
const stopped = ref(false)
const current = ref('')
const saved = ref(0)
const skipped = ref(0)
const askOnConflict = ref(false)
const kept = ref<string[]>([])
const replaced = ref(0)
const failures = ref<string[]>([])
const total = computed(() => (manifest.value?.items.length || 0) * formats.value.length)
const processed = computed(
  () => saved.value + skipped.value + kept.value.length + replaced.value + failures.value.length
)
let controller: AbortController | undefined
let filters: Row
let sequence = 0
function open(query: Row, ids: number[]) {
  if (running.value) return
  filters = { ...query }
  selected.value = [...ids]
  selectedOnly.value = ids.length > 0
  askOnConflict.value = false
  visible.value = true
  preview()
}
async function preview() {
  const n = ++sequence
  finished.value = false
  error.value = ''
  manifest.value = undefined
  if (!supported || !isCurrent()) return
  loading.value = true
  try {
    const result = await archiveManifest({
      ...filters,
      reviewIds: selectedOnly.value ? selected.value : undefined
    })
    if (n !== sequence || !isCurrent()) return
    if (selectedOnly.value && result.items.length + result.skipped !== selected.value.length) {
      error.value = '部分勾选的报告已不在当前查询范围内，请关闭后重新查询并勾选。'
      return
    }
    manifest.value = result
  } catch (e) {
    if (n === sequence) error.value = e instanceof Error ? e.message : '获取归档清单失败'
  } finally {
    if (n === sequence) loading.value = false
  }
}
function cancel() {
  if (!running.value) return
  stopped.value = true
  controller?.abort()
}
onBeforeUnmount(cancel)
onDeactivated(cancel)

async function confirmReplace() {
  if (!isCurrent()) return false
  try {
    await ElMessageBox.confirm(
      `「${current.value}」与本次归档的文件内容不同。覆盖后无法恢复原文件，请确认。`,
      '同名文件内容不同',
      {
        type: 'warning',
        confirmButtonText: '覆盖此文件',
        cancelButtonText: '保留原文件',
        closeOnClickModal: false,
        autofocus: false
      }
    )
    return isCurrent()
  } catch {
    return false
  }
}

async function start() {
  if (!isCurrent() || !chooseDirectory || running.value || !manifest.value || !total.value) return
  const { items } = manifest.value
  controller = new AbortController()
  const { signal } = controller
  running.value = true
  stopped.value = false
  saved.value = skipped.value = replaced.value = 0
  kept.value = []
  failures.value = []
  current.value = '请选择归档文件夹'
  try {
    // The picker must run directly from the button click, before any network request.
    const folder = await chooseDirectory({ mode: 'readwrite', id: 'qc-reports' })
    const writeFile = createArchiveWriter(
      folder,
      signal,
      askOnConflict.value ? confirmReplace : undefined
    )
    for (const item of items) {
      for (const format of formats.value) {
        if (signal.aborted || !isCurrent()) return cancel()
        current.value = [...item.directory, item.filename + '.' + format].join('/')
        try {
          const status = await writeFile(item, format, async () => {
            if (!isCurrent()) cancel()
            signal.throwIfAborted()
            const data = await archiveFile(item, format, signal)
            if (!isCurrent()) cancel()
            signal.throwIfAborted()
            return data
          })
          if (status === 'saved') saved.value++
          else if (status === 'replaced') replaced.value++
          else if (status === 'kept') kept.value.push(current.value)
          else skipped.value++
        } catch (e) {
          if (signal.aborted) return
          const reason = e instanceof Error ? e.message : '写入失败'
          failures.value.push(current.value + '　' + reason)
          if (
            e instanceof DOMException &&
            ['NotAllowedError', 'QuotaExceededError'].includes(e.name)
          ) {
            cancel()
            return
          }
        }
      }
    }
  } catch (e) {
    if ((e as DOMException).name !== 'AbortError')
      ElMessage.error('无法访问目录，请选择可写入的文件夹并允许浏览器读写')
    return
  } finally {
    controller = undefined
    running.value = false
    finished.value = stopped.value || processed.value > 0
  }
}
defineExpose({ open })
</script>
<template>
  <el-dialog
    v-model="visible"
    title="批量归档"
    width="min(550px, 95vw)"
    :show-close="!running"
    :close-on-click-modal="false"
    :close-on-press-escape="!running"
  >
    <el-alert
      v-if="!supported"
      type="warning"
      :closable="false"
      title="当前环境无法选择文件夹，请使用桌面版 Chrome 或 Edge 通过 HTTPS 打开系统。"
    />
    <el-form v-else-if="!running && !finished" label-position="top">
      <el-form-item label="归档范围">
        <el-radio-group v-model="selectedOnly" @change="preview">
          <el-radio :value="false">当前筛选结果（全部页）</el-radio>
          <el-radio :value="true" :disabled="!selected.length"
            >仅勾选（{{ selected.length }} 份）</el-radio
          >
        </el-radio-group>
      </el-form-item>
      <el-form-item label="文件格式" required>
        <el-checkbox-group v-model="formats">
          <el-checkbox value="docx">Word</el-checkbox>
          <el-checkbox value="pdf">PDF</el-checkbox>
        </el-checkbox-group>
      </el-form-item>
      <el-form-item label="同名文件内容不同时">
        <el-radio-group v-model="askOnConflict">
          <el-radio :value="false">保留原文件</el-radio>
          <el-radio :value="true">逐个确认是否覆盖</el-radio>
        </el-radio-group>
      </el-form-item>
      <p>按租户 / 年份 / 平台 / 项目号归档最新正式版，保留旧版本。内容相同的文件自动跳过。</p>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div v-else v-loading="loading" class="summary">
        <template v-if="manifest">
          可归档 <b>{{ manifest.items.length }}</b> 份报告，合计 {{ total }} 个文件。
          <div
            >其中 <b>{{ manifest.incomplete }}</b> 份未完成回复或待补延期信息。</div
          >
          <div v-if="manifest.skipped">已排除草稿和已作废报告 {{ manifest.skipped }} 份。</div>
          <el-alert
            v-if="manifest.incomplete"
            class="mt-8px"
            type="warning"
            :closable="false"
            title="未完成的报告也可归档。后续补充回复或延期信息后，请重新归档。"
          />
        </template>
      </div>
    </el-form>
    <div v-else>
      <b>{{ running ? '正在归档，请保持页面打开' : stopped ? '已停止归档' : '归档结束' }}</b>
      <el-progress class="my-14px" :percentage="Math.floor((processed * 100) / total)" />
      <p v-if="running" class="filename">{{ current }}</p>
      <p
        >已处理 {{ processed }} / {{ total }} 个文件。新写入 {{ saved }} 个，内容相同跳过
        {{ skipped }} 个，覆盖 {{ replaced }} 个，保留原文件 {{ kept.length }} 个，失败
        {{ failures.length }} 个。</p
      >
      <template v-if="kept.length">
        <el-alert
          type="warning"
          :closable="false"
          title="以下文件与本次报告不同，已保留原文件。请选择空目录或逐个确认覆盖后重新归档。"
        />
        <el-scrollbar max-height="140px">
          <div class="filename" v-for="name in kept" :key="name">{{ name }}</div>
        </el-scrollbar>
      </template>
      <el-scrollbar v-if="failures.length" max-height="180px">
        <div class="failure" v-for="(message, i) in failures" :key="i">{{ message }}</div>
      </el-scrollbar>
      <p v-if="finished && (failures.length || stopped)"
        >重试时可选择原目录，内容相同的文件会自动跳过。</p
      >
    </div>
    <template #footer>
      <el-button v-if="running" :disabled="stopped" @click="cancel">停止归档</el-button>
      <template v-else>
        <el-button @click="visible = false">{{
          finished || !supported ? '关闭' : '取消'
        }}</el-button>
        <el-button
          v-if="error || (finished && (failures.length || kept.length || stopped))"
          type="primary"
          @click="preview"
        >
          重新获取清单
        </el-button>
        <el-button
          v-else-if="supported && !finished"
          type="primary"
          :disabled="!total || loading"
          @click="start"
        >
          选择文件夹并归档
        </el-button>
      </template>
    </template>
  </el-dialog>
</template>
<style scoped>
.summary {
  min-height: 18px;
  padding: 12px;
  line-height: 1.6;
  background: var(--el-fill-color-light);
  border-radius: 4px;
}

.filename,
.failure {
  overflow-wrap: anywhere;
}

.failure {
  line-height: 1.6;
  color: var(--el-color-danger);
}
</style>
