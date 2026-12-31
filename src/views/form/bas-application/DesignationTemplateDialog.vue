<script setup lang="ts">
import type { UploadFile } from 'element-plus'
import { useClipboard } from '@vueuse/core'
import * as api from '@/api/form/bas-application'
import download from '@/utils/download'
import { formatDate } from '@/utils/date'

const message = useMessage()
const visible = ref(false)
const loading = ref(false)
const info = ref<api.DesignationTemplate>()
const selected = ref<File>()

const open = async () => {
  visible.value = true
  loading.value = true
  selected.value = undefined
  info.value = undefined
  try {
    info.value = await api.getDesignationTemplate()
  } finally {
    loading.value = false
  }
}

const choose = (file: UploadFile) => {
  selected.value = undefined
  if (
    !file.raw ||
    !/\.docx$/i.test(file.name) ||
    !file.raw.size ||
    file.raw.size > 5 * 1024 * 1024
  ) {
    message.warning('请选择不超过 5 MB 的非空 DOCX 文件')
    return
  }
  selected.value = file.raw
}

const downloadCurrent = async () => {
  if (!info.value) return
  const data = await api.downloadDesignationTemplate()
  download.file(data, info.value.filename, data.type)
}

const save = async (reset: boolean) => {
  const file = selected.value
  if (loading.value || (!reset && !file)) return
  const action = reset ? '删除当前自定义模板并恢复系统默认模板' : '启用「' + file?.name + '」'
  const confirmed = await message
    .confirm('确认' + action + '？本租户所有项目下次下载任命书时均使用新模板。')
    .then(
      () => true,
      () => false
    )
  if (!confirmed) return
  loading.value = true
  try {
    if (reset) {
      await api.resetDesignationTemplate()
    } else if (file) {
      await api.uploadDesignationTemplate(file)
    }
    message.success(reset ? '已恢复默认模板' : '已启用新模板')
    visible.value = false
  } finally {
    loading.value = false
  }
}

const marker = (name: string) => '{{' + name + '}}'
const { copy } = useClipboard({ legacy: true })
const copyMarker = async (name: string) => {
  const tag = marker(name)
  try {
    await copy(tag)
    message.success('已复制 ' + tag)
  } catch {
    message.warning('请手动复制 ' + tag)
  }
}
defineExpose({ open })
</script>

<template>
  <Dialog v-model="visible" title="任命书模板" width="min(750px, 95vw)">
    <div v-loading="loading" class="min-h-100px">
      <template v-if="info">
        <div class="flex flex-wrap items-center gap-10px">
          <el-tag :type="info.custom ? 'success' : 'info'">{{
            info.custom ? '自定义' : '系统默认'
          }}</el-tag>
          <span class="break-all">{{ info.filename }}</span>
          <el-button link type="primary" @click="downloadCurrent">下载当前模板</el-button>
        </div>
        <div v-if="info.updatedAt" class="mt-6px text-13px text-gray-500">
          更新于 {{ formatDate(info.updatedAt) }}
        </div>
        <el-divider />
        <p>点击英文标记即可复制，粘贴到 Word 对应位置。必填标记须放在正文或正文表格中。</p>
        <div
          v-for="group in [
            { title: '必填', fields: info.required },
            { title: '可选', fields: info.optional }
          ]"
          :key="group.title"
          class="mb-12px flex items-start gap-10px"
        >
          <span class="shrink-0 leading-24px">{{ group.title }}</span>
          <div class="grid min-w-0 flex-1 grid-cols-1 gap-x-20px gap-y-5px md:grid-cols-2">
            <div
              v-for="name in group.fields"
              :key="name"
              class="flex items-center justify-between gap-6px"
            >
              <span class="text-13px">{{ info.labels[name] }}</span>
              <el-button
                link
                type="primary"
                :aria-label="'复制' + info.labels[name] + '标记'"
                @click="copyMarker(name)"
              >
                <code class="select-all text-13px">{{ marker(name) }}</code>
              </el-button>
            </div>
          </div>
        </div>
        <div class="text-13px leading-22px text-gray-500">
          「申办方」填入申办者名称。「申办方项目号」对应原「委托方项目号」，SA 填入已生效的编号，MV
          固定填 NA。<br />
          仅支持 5 MB 以内的 .docx 文件，请移除外部链接、宏及嵌入附件。
        </div>
        <div class="mt-16px flex items-center gap-12px">
          <el-upload
            action="#"
            accept=".docx"
            :auto-upload="false"
            :show-file-list="false"
            :on-change="choose"
          >
            <el-button>选择模板</el-button>
          </el-upload>
          <span class="break-all">{{ selected?.name }}</span>
        </div>
      </template>
    </div>
    <template #footer>
      <div class="flex items-center justify-between">
        <el-button v-if="info?.custom" link type="danger" :disabled="loading" @click="save(true)"
          >恢复默认</el-button
        >
        <div class="ml-auto">
          <el-button :disabled="loading" @click="visible = false">取消</el-button>
          <el-button type="primary" :disabled="!selected || loading" @click="save(false)"
            >上传并启用</el-button
          >
        </div>
      </div>
    </template>
  </Dialog>
</template>
