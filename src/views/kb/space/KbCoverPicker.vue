<template>
  <div class="flex flex-wrap items-center gap-8px">
    <ElColorPicker
      :model-value="coverColor(cover)"
      :predefine="coverPalette"
      color-format="hex"
      aria-label="知识库封面颜色"
      @change="setColor"
    />
    <span class="text-[var(--el-text-color-secondary)]">{{ coverColor(cover).toUpperCase() }}</span>
  </div>
</template>

<script setup lang="ts">
import type { KbCover } from '@/api/kb/space'
import { coverColor, coverPalette, isCoverHex } from './kbCover'

const cover = defineModel<KbCover>({ required: true })

function setColor(color: string | null) {
  if (isCoverHex(color)) cover.value = color
}
</script>
