<template>
  <div ref="content" v-dompurify-html="rendered" class="kb-rich-text"></div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { renderMarkdownWithImages, renderMarkdown } from './kbMarkdown'
import { kbSearchPattern, kbSearchRanges, scrollToKbSearchMatch } from './kbSearchMatch'

const props = defineProps<{
  body: string
  nodeId?: number
  version?: number
  stagedImages?: ReadonlyMap<string, string>
  searchKeyword?: string
}>()
const content = ref<HTMLElement>()
const rendered = ref('')
watch(
  () => [props.body, props.nodeId, props.version, props.stagedImages] as const,
  async ([body, nodeId, version, stagedImages], _, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    rendered.value = renderMarkdown(body)
    try {
      const hydrated = await renderMarkdownWithImages(body, nodeId, version, stagedImages)
      if (current) rendered.value = hydrated
    } catch {
      // Text stays visible if an image is missing or has been revoked.
    }
  },
  { immediate: true }
)

watch(
  [content, rendered, () => props.searchKeyword, () => props.nodeId],
  ([root, , keyword], _, onCleanup) => {
    const pattern = kbSearchPattern(keyword)
    if (!root || !pattern) return
    const ranges = kbSearchRanges(root, pattern)
    if (!ranges.length) return
    if (CSS.highlights && typeof Highlight !== 'undefined') {
      const highlight = CSS.highlights.get('kb-search-hit') ?? new Highlight()
      for (const range of ranges) highlight.add(range)
      CSS.highlights.set('kb-search-hit', highlight)
      onCleanup(() => {
        for (const range of ranges) highlight.delete(range)
        if (!highlight.size) CSS.highlights.delete('kb-search-hit')
      })
    }
    const frame = requestAnimationFrame(() => scrollToKbSearchMatch(ranges[0]))
    onCleanup(() => cancelAnimationFrame(frame))
  },
  { flush: 'post' }
)
</script>

<style>
::highlight(kb-search-hit) {
  color: #312300;
  background-color: #ffe08a;
}
</style>
