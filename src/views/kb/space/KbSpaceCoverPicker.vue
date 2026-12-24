<script setup lang="ts">
import type { KbCover } from '@/api/kb/space'
import { computed, onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useUpload } from '@/components/upload/use-upload'
import { generateUUID } from '@/utils/id'
import KbSpaceCover from './KbSpaceCover.vue'
import KbCoverPicker from './KbCoverPicker.vue'
import { isCoverHex } from './kbCover'

const cover = defineModel<KbCover>({ required: true })
defineProps<{ disabled: boolean }>()
const image = defineModel<string>('image', { required: true })
const input = ref<HTMLInputElement>()
const local = ref('')
const preview = computed(() => local.value || image.value)
const { httpRequest } = useUpload('kb-covers', { waitForFileRecord: true })
let pending: File | undefined
let uploaded = ''

function release() {
  if (local.value) URL.revokeObjectURL(local.value)
  local.value = ''
  pending = undefined
  uploaded = ''
}
onBeforeUnmount(release)

function resetImage() {
  release()
  image.value = ''
}

function selectCover(value: KbCover) {
  resetImage()
  cover.value = value
}

function choose(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  field.value = ''
  if (!file) return
  const ext = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]).get(file.type)
  if (!ext) return ElMessage.warning('请选择 JPG、PNG 或 WebP 图片')
  release()
  pending = new File([file], generateUUID() + '.' + ext, { type: file.type })
  local.value = URL.createObjectURL(file)
}

async function upload() {
  if (!pending) return image.value.split('?')[0]
  if (!uploaded) {
    const check = new Image()
    check.src = local.value
    try {
      await check.decode()
    } catch {
      ElMessage.warning('图片无法读取，请重新选择')
      throw new Error('Invalid cover image')
    }
    uploaded = (await httpRequest(pending)).split('?')[0]
  }
  return uploaded
}
defineExpose({ upload })

const scenes = [
  { value: 'BLUE', label: '雪山' },
  { value: 'GREEN', label: '松林' },
  { value: 'AMBER', label: '落日' },
  { value: 'SLATE', label: '星环' }
] as const
</script>

<template>
  <fieldset class="m-0 w-full min-w-0 border-0 p-0" :disabled="disabled">
    <div class="covers" role="group" aria-label="选择知识库封面">
      <button
        v-for="item in scenes"
        :key="item.value"
        type="button"
        :aria-pressed="!preview && cover === item.value"
        @click="selectCover(item.value)"
      >
        <KbSpaceCover :value="item.value" class="w-full" />
        <span>{{ item.label }}</span>
        <Icon v-if="!preview && cover === item.value" icon="ep:success-filled" class="check" />
      </button>
    </div>
    <div class="mt-10px flex flex-wrap items-center gap-10px">
      <KbSpaceCover v-if="!preview && isCoverHex(cover)" :value="cover" class="w-64px" />
      <span>自定义配色</span>
      <KbCoverPicker :model-value="cover" @update:model-value="selectCover" />
    </div>
    <div class="mt-12px flex flex-wrap items-center gap-10px rounded-lg bg-[var(--el-fill-color-light)] p-12px">
      <KbSpaceCover
        v-if="preview"
        :value="cover"
        :image="preview"
        editable
        class="h-72px w-120px"
      />
      <input ref="input" hidden type="file" accept="image/jpeg,image/png,image/webp" @change="choose" />
      <el-button @click="input?.click()">{{ preview ? '更换图片' : '上传自定义封面' }}</el-button>
      <el-button v-if="preview" link @click="resetImage">移除图片</el-button>
      <span class="text-12px text-[var(--el-text-color-secondary)]">JPG、PNG、WebP，建议比例 5:3</span>
    </div>
  </fieldset>
</template>

<style scoped>
.covers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(110px, 100%), 1fr));
  gap: 10px;
}

.covers > button {
  position: relative;
  padding: 4px 4px 0;
  font: inherit;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
}

.covers > button:hover,
.covers > button:focus-visible,
.covers > button[aria-pressed='true'] {
  color: var(--el-color-primary);
  border-color: currentColor;
}

.covers > button[aria-pressed='true'] {
  background: var(--el-color-primary-light-9);
  box-shadow: inset 0 0 0 1px currentColor;
}

.check {
  position: absolute;
  top: 9px;
  right: 9px;
  background: white;
  border-radius: 50%;
}
</style>
