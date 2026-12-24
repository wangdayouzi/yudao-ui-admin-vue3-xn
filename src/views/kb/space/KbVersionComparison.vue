<template>
  <Dialog
    :model-value="true"
    title="历史版本对比"
    width="min(96vw, 1440px)"
    @update:model-value="emit('close')"
  >
    <div class="comparison-picker">
      <section v-for="(label, index) in labels" :key="label" class="comparison-version">
        <label :for="'kb-comparison-version-' + index">{{ label }}</label>
        <el-select :id="'kb-comparison-version-' + index" v-model="selection[index]">
          <el-option
            v-for="item in versions"
            :key="item.versionNo"
            :label="`v${item.versionNo} · ${item.title}${item.versionNo === currentVersion ? '（当前）' : ''}`"
            :value="item.versionNo"
            :disabled="item.versionNo === selection[1 - index]"
          />
        </el-select>
        <span v-if="pair" class="comparison-date">{{ kbTime(pair[index].editedAt) }}</span>
      </section>
    </div>
    <div v-loading="loading" class="comparison-result relative">
      <KbWatermark v-if="pair && watermarkEnabled" />
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <template v-if="pair">
        <div v-if="pair.some((item) => item.attachment)" class="comparison-files">
          <section v-for="item in pair" :key="item.versionNo" class="comparison-file">
            <template v-if="item.attachment">
              <div class="comparison-file-header">
                <span class="comparison-filename" :title="item.attachment.filename">
                  {{ item.attachment.filename }}
                </span>
                <div class="comparison-actions">
                  <el-button
                    v-if="canPreview && inlineFile.test(item.attachment.filename)"
                    link
                    type="primary"
                    @click="emit('file', item, true)"
                  >
                    打开预览
                  </el-button>
                  <el-button
                    v-if="canDownload"
                    link
                    type="primary"
                    @click="emit('file', item, false)"
                  >
                    下载
                  </el-button>
                </div>
              </div>
              <KbOfficeViewer
                v-if="canPreview && officeFile.test(item.attachment.filename)"
                :id="nodeId"
                :version-no="item.versionNo"
                class="comparison-preview"
              />
              <iframe
                v-else-if="inlinePreviews[item.versionNo]"
                :src="inlinePreviews[item.versionNo].url"
                :title="'v' + item.versionNo + ' 附件预览'"
                :sandbox="inlinePreviews[item.versionNo].pdf ? undefined : ''"
                class="comparison-preview"
              ></iframe>
            </template>
            <p v-else class="comparison-no-file">此版本没有附件</p>
          </section>
        </div>
        <div v-else class="comparison-body">
          <el-empty v-if="sameBody" description="两个版本的正文相同" />
          <div v-else ref="diffMount" class="comparison-diff"></div>
        </div>
      </template>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import KbWatermark from './KbWatermark.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { getAttachment, getVersion, type KbVersion, type KbVersionHeader } from '@/api/kb/document'
import { loadMonaco } from '@/hooks/web/useMonacoEditor'
import KbOfficeViewer from './KbOfficeViewer.vue'
import { createAttachmentPreview } from './kbAttachmentPreview'
import { kbTime } from './kbTime'

const props = defineProps<{
  watermarkEnabled?: boolean
  nodeId: number
  versions: KbVersionHeader[]
  currentVersion: number
  selectedVersion?: number
  canPreview: boolean
  canDownload: boolean
}>()
const emit = defineEmits<{ close: []; file: [item: KbVersion, preview: boolean] }>()
const labels = ['基准版本', '比较版本']
const officeFile = /\.(pdf|docx?|xlsx?|pptx?)$/i
const inlineFile = /\.(png|jpe?g|gif|webp|txt)$/i
const previous = props.versions
  .map((item) => item.versionNo)
  .filter((number) => number < props.currentVersion)
  .sort((a, b) => b - a)[0]
const other = props.versions.find((item) => item.versionNo !== props.currentVersion)?.versionNo
const selection = ref([
  props.selectedVersion !== undefined && props.selectedVersion !== props.currentVersion
    ? props.selectedVersion
    : (previous ?? other),
  props.currentVersion
])
const loading = ref(false)
const error = ref('')
const pair = shallowRef<[KbVersion, KbVersion]>()
const diffMount = ref<HTMLElement>()
const inlinePreviews = ref<Record<number, Awaited<ReturnType<typeof createAttachmentPreview>>>>({})
const sameBody = computed(() => (pair.value?.[0].body ?? '') === (pair.value?.[1].body ?? ''))

watch(
  () => [props.nodeId, selection.value[0], selection.value[1]] as const,
  async ([id, base, compare], _, onCleanup) => {
    if (base == null || compare == null) return
    let active = true
    onCleanup(() => (active = false))
    loading.value = true
    error.value = ''
    pair.value = undefined
    try {
      const result = await Promise.all([getVersion(id, base), getVersion(id, compare)])
      if (active) pair.value = result
    } catch {
      if (active) error.value = '版本加载失败，请重新选择版本'
    } finally {
      if (active) loading.value = false
    }
  },
  { immediate: true }
)

watch(
  () => [pair.value, props.canPreview, props.nodeId] as const,
  ([items, allowed, id], _, onCleanup) => {
    inlinePreviews.value = {}
    if (!items || !allowed) return
    let active = true
    const urls: string[] = []
    onCleanup(() => {
      active = false
      urls.forEach((url) => URL.revokeObjectURL(url))
    })
    for (const item of items) {
      if (!item.attachment || !inlineFile.test(item.attachment.filename)) continue
      void getAttachment(id, item.versionNo, true)
        .then(createAttachmentPreview)
        .then((preview) => {
          if (!active) {
            URL.revokeObjectURL(preview.url)
            return
          }
          urls.push(preview.url)
          inlinePreviews.value[item.versionNo] = preview
        })
        .catch(() => undefined)
    }
  }
)

watch(
  [diffMount, pair],
  async ([element, items], _, onCleanup) => {
    if (!element || !items) return
    let active = true
    const resources: { dispose: () => void }[] = []
    onCleanup(() => {
      active = false
      resources.reverse().forEach((resource) => resource.dispose())
    })
    try {
      const monaco = await loadMonaco()
      if (!active) return
      const original = monaco.editor.createModel(items[0].body ?? '', 'plaintext')
      resources.push(original)
      const modified = monaco.editor.createModel(items[1].body ?? '', 'plaintext')
      resources.push(modified)
      const editor = monaco.editor.createDiffEditor(element, {
        automaticLayout: true,
        readOnly: true,
        originalEditable: false,
        diffWordWrap: 'on',
        ignoreTrimWhitespace: false,
        minimap: { enabled: false },
        scrollBeyondLastLine: false
      })
      resources.push(editor)
      editor.setModel({ original, modified })
    } catch {
      if (active) error.value = '正文对比无法加载，请重新打开版本对比'
    }
  },
  { flush: 'post' }
)
</script>

<style scoped>
.comparison-picker,
.comparison-files {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.comparison-version {
  display: grid;
  gap: 6px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-light);
}
.comparison-version label {
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.comparison-date {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.comparison-result {
  min-height: 120px;
  margin-top: 12px;
}
.comparison-file,
.comparison-body {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.comparison-file-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  padding: 8px 12px;
  background: var(--el-fill-color-light);
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.comparison-filename {
  min-width: 0;
  overflow-wrap: anywhere;
}
.comparison-actions {
  display: flex;
  flex-wrap: wrap;
}
.comparison-preview,
.comparison-diff {
  --kb-preview-height: clamp(240px, 56dvh, 620px);

  display: block;
  width: 100%;
  height: var(--kb-preview-height);
  border: 0;
}
.comparison-no-file {
  margin: 0;
  padding: 20px 12px;
  text-align: center;
  color: var(--el-text-color-secondary);
}
@media (max-width: 600px) {
  .comparison-files {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
