<template>
  <div ref="surface" class="w-full min-w-0">
    <KnowledgeMarkdownEditor
      v-model="source"
      :height="height"
      :upload-image="uploadImage ? stageImage : undefined"
      full-width
      private-images
      @uploading="emit('uploading', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { getImage } from '@/api/kb/document'
import KnowledgeMarkdownEditor from '@/views/pms/kb/document/KnowledgeMarkdownEditor.vue'

const props = defineProps<{
  height?: number
  nodeId?: number
  version?: number
  uploadImage?: (file: File) => Promise<string>
}>()
const emit = defineEmits<{ uploading: [active: boolean] }>()
const source = defineModel<string>({ required: true })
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
