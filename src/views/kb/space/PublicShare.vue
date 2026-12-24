<template>
  <main class="share-page" :class="{ 'share-page-file': isFileShare }">
    <header v-if="!isFileShare" class="share-header">
      <Icon icon="ep:document" />
      <span>知识库分享</span>
    </header>

    <section v-if="state !== 'ready'" class="share-status" aria-live="polite">
      <Icon :icon="statusIcon" class="share-status-icon" />
      <h1>{{ statusTitle }}</h1>
      <form v-if="state === 'code'" class="share-unlock" @submit.prevent="unlock">
        <label for="share-access-code">访问码</label>
        <el-input
          id="share-access-code"
          v-model="code"
          type="password"
          autocomplete="off"
          maxlength="32"
          show-password
        />
        <p v-if="codeError" role="alert" class="share-error">{{ codeError }}</p>
        <el-button native-type="submit" type="primary" :loading="unlocking" :disabled="!code">
          打开文档
        </el-button>
      </form>
      <el-button v-else-if="state === 'login'" type="primary" @click="login">登录查看</el-button>
      <template v-else-if="state === 'error'">
        <p>请确认链接有效，并使用有权限的账号访问。</p>
        <el-button v-if="token" @click="checkAccess">重试</el-button>
      </template>
    </section>

    <article
      v-else-if="shared"
      class="share-document relative"
      :class="{ 'share-document-file': isFileShare }"
    >
      <KbWatermark v-if="shared.watermarkEnabled" />
      <header class="share-document-header">
        <Icon v-if="isFileShare" icon="ep:document" class="share-document-icon" />
        <h1 :title="isFileShare ? shared.filename : undefined">{{
          shared.title || shared.filename
        }}</h1>
      </header>
      <div v-if="shared.body" v-dompurify-html="body" class="kb-rich-text share-body"></div>
      <div v-if="shared.filename" v-loading="attachmentLoading" class="share-attachment">
        <iframe
          v-if="attachmentPreview"
          :src="attachmentPreview.url"
          title="附件预览"
          :sandbox="attachmentPreview.pdf ? undefined : ''"
          class="share-preview"
        ></iframe>
        <KbOfficeViewer
          v-else-if="office"
          :key="token + ':' + shared.versionNo"
          :load-config="officeConfig"
          class="share-preview"
        />
        <div v-else-if="attachmentError || !inline" class="share-file-state">
          <p>{{ attachmentError || '此文件格式暂不支持在线预览。' }}</p>
          <el-button v-if="attachmentError" @click="preview">重试预览</el-button>
        </div>
      </div>
    </article>
  </main>
</template>

<script setup lang="ts">
import KbWatermark from './KbWatermark.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import request from '@/config/axios'
import { getAccessToken } from '@/utils/auth'
import KbOfficeViewer from './KbOfficeViewer.vue'
import { createAttachmentPreview } from './kbAttachmentPreview'
import { imageDataUrl, renderMarkdown } from './kbMarkdown'

defineOptions({ name: 'KbPublicShare' })

interface Shared {
  watermarkEnabled?: boolean
  versionNo: number
  title: string
  body?: string
  filename?: string
  contentType?: string
}

type State = 'loading' | 'code' | 'login' | 'ready' | 'error'
const route = useRoute()
const router = useRouter()
const token = ref('')
const code = ref('')
const confirmedCode = ref('')
const shared = ref<Shared>()
const isFileShare = computed(() => state.value === 'ready' && !!shared.value?.filename)
const body = ref('')
const state = ref<State>('loading')
const unlocking = ref(false)
const codeError = ref('')
const attachmentPreview = ref<Awaited<ReturnType<typeof createAttachmentPreview>>>()
const attachmentLoading = ref(false)
const attachmentError = ref('')
let generation = 0
let mounted = false

const inline = computed(() =>
  /^(image\/(png|jpeg|gif|webp)|text\/(plain|csv))(;|$)/i.test(
    shared.value?.contentType ?? ''
  )
)
const office = computed(() => /\.(pdf|docx?|xlsx?|pptx?)$/i.test(shared.value?.filename ?? ''))
const statusTitle = computed(
  () =>
    ({
      loading: '正在打开文档',
      code: '此文档需要访问码',
      login: '登录后查看成员分享',
      ready: '',
      error: '无法打开此分享'
    })[state.value]
)
const statusIcon = computed(
  () =>
    ({
      loading: 'ep:loading',
      code: 'ep:lock',
      login: 'ep:user',
      ready: '',
      error: 'ep:link'
    })[state.value]
)

function headers(value = '') {
  return {
    'X-KB-Share': token.value,
    silentError: true,
    ...(value ? { 'X-KB-Code': encodeURIComponent(value) } : {})
  }
}

async function checkAccess() {
  const attempt = ++generation
  clearPreview()
  shared.value = undefined
  body.value = ''
  code.value = ''
  confirmedCode.value = ''
  codeError.value = ''
  unlocking.value = false
  state.value = 'loading'
  if (!token.value) {
    state.value = 'error'
    return
  }
  try {
    const status = await request.get<{ loginRequired: boolean; codeRequired: boolean }>({
      url: '/kb/share/access-status',
      headers: headers()
    })
    if (attempt !== generation) return
    if (status.loginRequired) state.value = 'login'
    else if (status.codeRequired) state.value = 'code'
    else await readDocument(attempt, '')
  } catch {
    if (attempt === generation) state.value = 'error'
  }
}

async function unlock() {
  if (!code.value || unlocking.value) return
  const attempt = ++generation
  unlocking.value = true
  codeError.value = ''
  try {
    await readDocument(attempt, code.value)
  } catch {
    if (attempt === generation) codeError.value = '访问码不正确，或链接已经失效。'
  } finally {
    if (attempt === generation) unlocking.value = false
  }
}

async function readDocument(attempt: number, accessCode: string) {
  const requestHeaders = headers(accessCode)
  const item = await request.get<Shared>({ url: '/kb/share/read', headers: requestHeaders })
  if (attempt !== generation) return
  confirmedCode.value = accessCode
  shared.value = item
  body.value = renderMarkdown(item.body ?? '')
  state.value = 'ready'
  if (inline.value && !office.value) void preview()

  const template = document.createElement('template')
  template.innerHTML = body.value
  await Promise.all(
    [...template.content.querySelectorAll('img')].map(async (image) => {
      const id = /^kb:([0-9a-f-]{36})$/i.exec(image.getAttribute('src') ?? '')?.[1]
      if (!id) return image.remove()
      try {
        const blob = await request.download<Blob>({
          url: '/kb/share/image',
          headers: requestHeaders,
          params: { imageId: id }
        })
        image.src = await imageDataUrl(blob)
      } catch {
        image.remove()
      }
    })
  )
  if (attempt === generation) body.value = template.innerHTML
}

function clearPreview() {
  if (attachmentPreview.value) URL.revokeObjectURL(attachmentPreview.value.url)
  attachmentPreview.value = undefined
  attachmentLoading.value = false
  attachmentError.value = ''
}

async function preview() {
  if (attachmentLoading.value) return
  const attempt = generation
  clearPreview()
  attachmentLoading.value = true
  try {
    const blob = await request.download<Blob>({
      url: '/kb/share/file',
      headers: headers(confirmedCode.value)
    })
    const result = await createAttachmentPreview(blob)
    if (attempt === generation) attachmentPreview.value = result
    else URL.revokeObjectURL(result.url)
  } catch {
    if (attempt === generation) attachmentError.value = '附件预览加载失败。'
  } finally {
    if (attempt === generation) attachmentLoading.value = false
  }
}

function officeConfig() {
  return request.get<{ config: Record<string, unknown>; docServerUrl: string }>({
    url: '/kb/share/office-preview',
    headers: headers(confirmedCode.value)
  })
}

function login() {
  sessionStorage.setItem('kb-member-share', token.value)
  void router.push({ path: '/login', query: { redirect: '/kb-public' } })
}

function syncToken() {
  token.value = route.hash.slice(1)
  if (!token.value && getAccessToken()) {
    token.value = sessionStorage.getItem('kb-member-share') ?? ''
    sessionStorage.removeItem('kb-member-share')
  }
  void checkAccess()
}

watch(
  () => route.hash,
  () => {
    if (mounted) syncToken()
  }
)
onMounted(() => {
  mounted = true
  syncToken()
})
onBeforeUnmount(() => {
  generation++
  clearPreview()
})
</script>

<style scoped>
.share-page {
  box-sizing: border-box;
  min-height: 100dvh;
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-primary);
  padding: 0 20px 48px;
}
.share-header {
  display: flex;
  max-width: 1160px;
  min-height: 64px;
  margin: 0 auto;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  font-weight: 600;
}
.share-header :deep(svg) {
  color: var(--el-color-primary);
  font-size: 20px;
}
.share-status,
.share-document {
  box-sizing: border-box;
  margin: 24px auto 0;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-bg-color);
}
.share-status {
  max-width: 420px;
  margin-top: clamp(32px, 9vh, 96px);
  padding: 32px;
  text-align: center;
}
.share-status-icon {
  color: var(--el-color-primary);
  font-size: 28px;
}
.share-status h1 {
  margin: 12px 0 16px;
  font-size: 22px;
}
.share-status p {
  color: var(--el-text-color-secondary);
}
.share-unlock {
  display: grid;
  gap: 10px;
  text-align: left;
}
.share-unlock .share-error {
  margin: 0;
  color: var(--el-color-danger);
}
.share-document {
  max-width: 860px;
  overflow: hidden;
}
.share-document-header,
.share-body {
  padding: clamp(18px, 4vw, 44px);
}
.share-document-header {
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.share-document-header h1 {
  margin: 0;
  font-size: clamp(24px, 4vw, 36px);
  overflow-wrap: anywhere;
}
.share-body {
  line-height: 1.75;
  overflow-wrap: anywhere;
}
.share-page-file {
  height: 100dvh;
  padding: 0;
}
.share-document-file {
  display: flex;
  flex-direction: column;
  height: 100%;
  max-width: none;
  margin: 0;
  border: 0;
  border-radius: 0;
}
.share-document-file .share-document-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 0 16px;
}
.share-document-icon {
  flex: none;
  color: var(--el-color-primary);
  font-size: 18px;
}
.share-document-file h1 {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.share-document-file .share-body {
  max-height: 25%;
  padding: 12px 16px;
  overflow: auto;
}
.share-attachment {
  flex: 1;
  min-height: 0;
}
.share-preview {
  display: block;
  width: 100%;
  height: 100%;
  --kb-preview-height: 100%;
  border: 0;
}
.share-file-state {
  padding: 20px;
  text-align: center;
}
</style>
