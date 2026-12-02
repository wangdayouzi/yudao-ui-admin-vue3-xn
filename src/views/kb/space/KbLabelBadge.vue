<template>
  <el-tag size="small" class="kb-label-badge" :style="badgeStyle">{{ name }}</el-tag>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ name: string; color?: string | null }>()
const badgeStyle = computed(() => {
  const color = props.color
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  return {
    backgroundColor: color + '14',
    borderColor: color + '40',
    color: luminance > 0.45 ? '#606266' : color
  }
})
</script>

<style scoped>
.kb-label-badge {
  height: auto;
  min-height: 24px;
  padding: 2px 9px;
  border-radius: 4px;
  font-weight: 500;
}
</style>
