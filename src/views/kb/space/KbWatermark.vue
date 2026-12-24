<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { useWatermark } from '@/hooks/web/useWatermark'
import { useUserStore } from '@/store/modules/user'

const host = ref<HTMLElement>()
const user = useUserStore()
onMounted(() => {
  if (!host.value) return
  const { setWatermark } = useWatermark(host.value)
  watch(
    () => user.getUser.nickname,
    (name) => setWatermark((name || '访客') + '  ' + dayjs().format('YYYY-MM-DD')),
    { immediate: true }
  )
})
</script>

<template>
  <div ref="host" aria-hidden="true" class="kb-watermark"></div>
</template>

<style scoped>
.kb-watermark {
  position: absolute;
  inset: 0;
  z-index: 10;
  overflow: hidden;
  pointer-events: none;
  /* 系统水印基础不透明度为 15%，知识库实际显示 8%。 */
  opacity: calc(8 / 15);
}
</style>
