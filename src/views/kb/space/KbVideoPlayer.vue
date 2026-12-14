<template>
  <div class="w-full">
    <video
      v-if="source && !failed"
      :src="source"
      controls
      controlslist="nodownload"
      playsinline
      preload="metadata"
      aria-label="视频附件"
      class="max-h-[var(--kb-video-height,70vh)] w-full bg-black"
      @error="failed = true"
    ></video>
    <div v-else-if="failed" class="flex flex-wrap items-center gap-8px p-12px">
      <span>视频播放失败，请重试或确认浏览器支持该视频编码。</span>
      <el-button link type="primary" @click="load">重试</el-button>
    </div>
    <div v-else class="p-12px">正在加载视频…</div>
  </div>
</template>

<script setup lang="ts">
import { getVideoSource } from '@/api/kb/document'

const props = defineProps<{ id: number; versionNo: number }>()
const source = ref<string>()
const failed = ref(false)
let sequence = 0

async function load() {
  const request = ++sequence
  source.value = undefined
  failed.value = false
  try {
    const url = await getVideoSource(props.id, props.versionNo)
    if (sequence === request) source.value = url
  } catch {
    if (sequence === request) failed.value = true
  }
}

watch(() => [props.id, props.versionNo], load, { immediate: true })
onBeforeUnmount(() => { sequence++ })
</script>
