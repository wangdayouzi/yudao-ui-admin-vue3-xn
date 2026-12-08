<template>
  <div class="kb-markdown-editor w-full min-w-0">
    <el-radio-group v-model="viewMode" size="small" aria-label="正文显示方式" class="mb-8px">
      <el-radio-button value="edit">编辑</el-radio-button>
      <el-radio-button value="split">分栏</el-radio-button>
      <el-radio-button value="preview">预览</el-radio-button>
    </el-radio-group>

    <div
      class="grid min-w-0 gap-12px"
      :class="{ 'md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]': viewMode === 'split' }"
    >
      <div v-show="viewMode !== 'preview'" ref="surface" class="min-w-0">
        <KnowledgeMarkdownEditor
          v-model="source"
          :height="editorHeight"
          :upload-image="uploadImage ? stageImage : undefined"
          full-width
          private-images
          external-preview
          @uploading="emit('uploading', $event)"
        />
      </div>
      <section
        v-if="viewMode !== 'edit'"
        aria-label="正文预览"
        class="min-w-0 overflow-auto rounded-4px border border-solid border-[var(--el-border-color)] bg-[var(--el-bg-color)] p-12px"
        :style="{ height: editorHeight, boxSizing: 'border-box' }"
      >
        <KbMarkdownBody
          v-if="previewSource.trim()"
          :body="previewSource"
          :node-id="nodeId"
          :version="version"
          :staged-images="stagedImages"
          can-copy-code
        />
        <el-empty v-else description="暂无正文" />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { refDebounced } from '@vueuse/core'
import { getImage } from '@/api/kb/document'
import KnowledgeMarkdownEditor from '@/views/pms/kb/document/KnowledgeMarkdownEditor.vue'
import KbMarkdownBody from './KbMarkdownBody.vue'

const props = defineProps<{
  height?: number
  nodeId?: number
  version?: number
  uploadImage?: (file: File) => Promise<string>
}>()
const emit = defineEmits<{ uploading: [active: boolean] }>()
const source = defineModel<string>({ required: true })
const viewMode = ref<'edit' | 'split' | 'preview'>('edit')
const editorHeight = computed(() =>
  props.height ? `${props.height}px` : 'max(360px, calc(100vh - 280px))'
)
const previewSource = refDebounced(source, 150)
const surface = ref<HTMLElement>()
const stagedImages = new Map<string, File>()
const imageSource = /^kb:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i

async function stageImage(file: File) {
  if (!props.uploadImage) throw new Error('正文图片上传不可用')
  const id = await props.uploadImage(file)
  stagedImages.set(id, file)
  return 'kb:' + id
}

watch(
  [surface, () => props.nodeId, () => props.version],
  ([root, nodeId, version], _, onCleanup) => {
    if (!root) return
    let active = true
    const urls = new Map<string, Promise<string | undefined>>()
    const objectUrls = new Set<string>()

    function imageUrl(id: string) {
      let url = urls.get(id)
      if (!url) {
        const staged = stagedImages.get(id)
        url = Promise.resolve(staged ?? (nodeId && version ? getImage(nodeId, version, id) : undefined))
          .then((file) => {
            if (!active || !file) return
            const objectUrl = URL.createObjectURL(file)
            objectUrls.add(objectUrl)
            return objectUrl
          })
          .catch(() => undefined)
        urls.set(id, url)
      }
      return url
    }

    const paintImages = () => {
      for (const image of root.querySelectorAll<HTMLImageElement>('img[src^="kb:"]')) {
        const source = image.getAttribute('src')
        const id = imageSource.exec(source ?? '')?.[1]
        if (!id) continue
        // Vditor serializes src back into Markdown. Paint the authenticated image without altering src.
        void imageUrl(id).then((url) => {
          if (active && url && image.getAttribute('src') === source) {
            image.style.content = `url("${url}")`
          }
        })
      }
    }

    const observer = new MutationObserver(paintImages)
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] })
    paintImages()
    onCleanup(() => {
      active = false
      observer.disconnect()
      for (const url of objectUrls) URL.revokeObjectURL(url)
    })
  },
  { flush: 'post' }
)
</script>
