<template>
  <main class="mx-auto max-w-900px p-24px">
    <h1>知识库文档分享</h1>
    <el-form inline @submit.prevent="load">
      <el-form-item label="访问码"><el-input v-model="code" type="password" /></el-form-item>
      <el-button native-type="submit" type="primary" :loading="loading" :disabled="!token"
        >查看文档</el-button
      >
      <el-button v-if="!getAccessToken()" @click="login">登录后查看成员分享</el-button>
    </el-form>
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <article v-if="shared">
      <h2>{{ shared.title }}</h2>
      <div v-dompurify-html="body"></div>
      <p v-if="shared.filename">{{ shared.filename }}</p>
      <el-button v-if="inline" @click="preview">预览附件</el-button>
      <el-button v-else-if="shared.filename" @click="officeVisible = !officeVisible"
        >Office 预览</el-button
      >
      <iframe
        v-if="attachmentPreview"
        :src="attachmentPreview.url"
        title="附件预览"
        :sandbox="attachmentPreview.pdf ? undefined : ''"
        class="h-600px w-full"
      ></iframe>
      <KbOfficeViewer v-if="officeVisible" :load-config="officeConfig" />
    </article>
  </main>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import request from '@/config/axios'
import { getAccessToken } from '@/utils/auth'
import KbOfficeViewer from './KbOfficeViewer.vue'
import { createAttachmentPreview } from './kbAttachmentPreview'
import { imageDataUrl } from './kbRichImages'

defineOptions({ name: 'KbPublicShare' })
interface Shared {
  title: string
  body?: string
  filename?: string
  contentType?: string
}
const route = useRoute()
const router = useRouter()
const token = ref(route.hash.slice(1))
const code = ref('')
const confirmedCode = ref('')
const shared = ref<Shared>()
const body = ref('')
const loading = ref(false)
const error = ref('')
const attachmentPreview = ref<Awaited<ReturnType<typeof createAttachmentPreview>>>()
const officeVisible = ref(false)
const inline = computed(() =>
  Boolean(shared.value?.contentType?.match(/^(application\/pdf|image\/(png|jpeg|gif|webp))$/))
)
function headers(value: string) {
  return { 'X-KB-Share': token.value, ...(value ? { 'X-KB-Code': encodeURIComponent(value) } : {}) }
}
async function load() {
  clearPreview()
  loading.value = true
  shared.value = undefined
  error.value = ''
  try {
    confirmedCode.value = code.value
    shared.value = await request.get<Shared>({
      url: '/kb/share/read',
      headers: headers(confirmedCode.value)
    })
    const template = document.createElement('template')
    template.innerHTML = shared.value.body ?? ''
    await Promise.all(
      [...template.content.querySelectorAll('img')].map(async (image) => {
        const id = /^kb:([0-9a-f-]{36})$/i.exec(image.getAttribute('src') ?? '')?.[1]
        if (!id) return image.remove()
        try {
          const blob = await request.download<Blob>({
            url: '/kb/share/image',
            headers: headers(confirmedCode.value),
            params: { imageId: id }
          })
          image.src = await imageDataUrl(blob)
        } catch {
          image.remove()
        }
      })
    )
    body.value = template.innerHTML
  } catch {
    error.value = '无法打开分享。请检查链接、访问码和登录账号。'
  } finally {
    loading.value = false
  }
}
function clearPreview() {
  if (attachmentPreview.value) URL.revokeObjectURL(attachmentPreview.value.url)
  attachmentPreview.value = undefined
  officeVisible.value = false
}
async function preview() {
  clearPreview()
  const blob = await request.download<Blob>({
    url: '/kb/share/file',
    headers: headers(confirmedCode.value)
  })
  attachmentPreview.value = await createAttachmentPreview(blob)
}
function officeConfig() {
  return request.get<{ config: Record<string, unknown>; docServerUrl: string }>({
    url: '/kb/share/office-preview',
    headers: headers(confirmedCode.value)
  })
}
function login() {
  sessionStorage.setItem('kb-member-share', token.value)
  router.push({ path: '/login', query: { redirect: '/kb-public' } })
}
onMounted(() => {
  if (!token.value && getAccessToken()) {
    token.value = sessionStorage.getItem('kb-member-share') ?? ''
    sessionStorage.removeItem('kb-member-share')
  }
})
onBeforeUnmount(clearPreview)
</script>
