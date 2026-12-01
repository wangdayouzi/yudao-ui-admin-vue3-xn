<template>
  <div v-dompurify-html="rendered" class="kb-rich-text"></div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { loadRichImages } from './kbRichImages'

const props = defineProps<{ body: string; nodeId: number; version: number }>()
const rendered = ref('')
watch(
  () => [props.body, props.nodeId, props.version] as const,
  async ([body, nodeId, version], _, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    rendered.value = body
    try {
      const hydrated = await loadRichImages(body, nodeId, version)
      if (current) rendered.value = hydrated
    } catch {
      // Text stays visible if an image is missing or has been revoked.
    }
  },
  { immediate: true }
)
</script>
