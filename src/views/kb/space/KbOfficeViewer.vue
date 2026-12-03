<template>
  <div v-loading="loading" class="kb-office-viewer w-full">
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div :id="mountId" class="h-full w-full"></div>
  </div>
</template>

<script lang="ts">
const officeScripts = new Map<string, Promise<void>>()

function loadOfficeScript(url: string) {
  const cached = officeScripts.get(url)
  if (cached) return cached
  const pending = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = url
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      reject(new Error('Office 预览服务暂不可用'))
    }
    document.head.append(script)
  }).catch((error) => {
    officeScripts.delete(url)
    throw error
  })
  officeScripts.set(url, pending)
  return pending
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getOfficePreview } from '@/api/kb/document'

interface OfficeApi {
  DocEditor: new (id: string, config: Record<string, unknown>) => { destroyEditor: () => void }
}
const props = defineProps<{
  id?: number
  versionNo?: number
  loadConfig?: () => Promise<{ config: Record<string, unknown>; docServerUrl: string }>
}>()
const mountId = `kb-office-${crypto.randomUUID()}`
const loading = ref(true)
const error = ref('')
let editor: { destroyEditor: () => void } | undefined
let disposed = false

onMounted(async () => {
  try {
    const { config, docServerUrl } = await (props.loadConfig
      ? props.loadConfig()
      : getOfficePreview(props.id!, props.versionNo!))
    const browser = window as Window & { DocsAPI?: OfficeApi }
    if (!browser.DocsAPI && !disposed) {
      await loadOfficeScript(docServerUrl.replace(/\/$/, '') + '/web-apps/apps/api/documents/api.js')
    }
    if (!disposed && browser.DocsAPI) editor = new browser.DocsAPI.DocEditor(mountId, config)
  } catch (failure) {
    if (!disposed) error.value = failure instanceof Error ? failure.message : 'Office 预览失败'
  } finally {
    if (!disposed) loading.value = false
  }
})
onBeforeUnmount(() => {
  disposed = true
  editor?.destroyEditor()
})
</script>

<style scoped>
.kb-office-viewer {
  height: var(--kb-preview-height, 600px);
}
</style>
