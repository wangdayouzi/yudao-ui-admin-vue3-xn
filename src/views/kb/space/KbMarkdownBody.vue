<template>
  <div ref="content" v-dompurify-html="rendered" class="kb-rich-text vditor-reset"></div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import 'vditor/dist/index.css'
import { useClipboard } from '@/hooks/web/useClipboard'
import {
  createMarkdownImageLoader,
  renderMarkdown,
  renderMarkdownWithImageLoader
} from './kbMarkdown'
import { kbSearchPattern, kbSearchRanges, scrollToKbSearchMatch } from './kbSearchMatch'

const props = defineProps<{
  body: string
  nodeId?: number
  version?: number
  stagedImages?: ReadonlyMap<string, File>
  searchKeyword?: string
  canCopyCode?: boolean
}>()
const content = ref<HTMLElement>()
const rendered = ref('')
const { copy } = useClipboard()
const message = useMessage()
const loadImage = computed(() =>
  createMarkdownImageLoader(props.nodeId, props.version, props.stagedImages)
)
watch(
  [() => props.body, loadImage],
  async ([body, load], _, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    rendered.value = renderMarkdown(body)
    try {
      const hydrated = await renderMarkdownWithImageLoader(body, load)
      if (current) rendered.value = hydrated
    } catch {
      // Text stays visible if an image is missing or has been revoked.
    }
  },
  { immediate: true }
)

watch(
  [content, rendered, () => props.canCopyCode],
  ([root, , canCopy], _, onCleanup) => {
    if (!root || !canCopy) return
    const buttons = Array.from(root.querySelectorAll('pre > code'), (code) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'kb-copy-code'
      button.setAttribute('aria-label', '复制代码')
      button.onclick = async () => {
        if (!props.canCopyCode) return
        if (await copy(code.textContent ?? '')) message.success('代码已复制')
        else message.warning('复制失败')
      }
      code.after(button)
      return button
    })
    onCleanup(() => buttons.forEach((button) => button.remove()))
  },
  { flush: 'post' }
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

<style lang="scss">
@use 'sass:meta';

.kb-rich-text {
  @include meta.load-css('highlight.js/styles/github.css');
}

.dark .kb-rich-text {
  @include meta.load-css('highlight.js/styles/github-dark.css');
}

.kb-rich-text.vditor-reset {
  --blockquote-border-color: var(--el-border-color);
  --blockquote-text-color: var(--el-text-color-regular);

  color: var(--el-text-color-primary);
}

.kb-rich-text.vditor-reset h1,
.kb-rich-text.vditor-reset h2 {
  padding-bottom: 0.3em;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.kb-rich-text.vditor-reset ol {
  list-style-type: decimal;
}

.kb-rich-text.vditor-reset table tr {
  background-color: var(--el-bg-color);
}

.kb-rich-text.vditor-reset table tbody tr:nth-child(2n),
.kb-rich-text.vditor-reset :not(pre) > code:not(.hljs, .highlight-chroma) {
  background-color: var(--el-fill-color-light);
}

.kb-rich-text.vditor-reset table th,
.kb-rich-text.vditor-reset table td {
  border-color: var(--el-border-color);
}

.kb-rich-text.vditor-reset pre {
  position: relative;
}

// Vditor 的内容主题也会给没有 hljs 类的块级 code 应用行内代码样式。
.kb-rich-text.vditor-reset pre > code:not(.highlight-chroma),
.kb-markdown-editor .vditor-reset pre > code:not(.highlight-chroma) {
  padding: 1em;
  background-color: var(--el-fill-color-light, #f5f7fa);
  background-image: none;
  border-radius: 5px;
}

.kb-rich-text.vditor-reset pre:has(> .kb-copy-code) > code {
  padding-right: 4em;
}

.kb-rich-text .kb-copy-code {
  position: absolute;
  top: 4px;
  right: 4px;
  padding: 2px 6px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background-color: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
}

.kb-rich-text .kb-copy-code::after {
  content: '复制';
}

::highlight(kb-search-hit) {
  color: #312300;
  background-color: #ffe08a;
}
</style>
