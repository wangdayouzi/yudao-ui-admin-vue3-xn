<template>
  <div
    class="kb-workspace"
    :class="{ 'is-collapsed': !expanded }"
    :style="{ '--kb-sidebar-width': width + 'px' }"
  >
    <aside v-show="expanded" class="kb-workspace__sidebar" aria-label="知识库目录">
      <div class="mb-8px flex justify-end">
        <el-button link aria-label="收起目录" @click="expanded = false"
          ><Icon icon="ep:fold"
        /></el-button>
      </div>
      <slot name="sidebar"></slot>
    </aside>
    <div
      v-if="expanded"
      class="kb-workspace__separator"
      role="separator"
      tabindex="0"
      aria-label="调整目录栏宽度"
      aria-orientation="vertical"
      :aria-valuenow="width"
      :aria-valuemin="180"
      :aria-valuemax="560"
      @pointerdown="start"
      @pointermove="move"
      @pointerup="stop"
      @pointercancel="stop"
      @lostpointercapture="stop"
      @dblclick="resize(260)"
      @keydown.left.prevent="resize(width - 16)"
      @keydown.right.prevent="resize(width + 16)"
    ></div>
    <div v-else class="kb-workspace__expand"
      ><el-button link aria-label="展开目录" @click="expanded = true"
        ><Icon icon="ep:expand" /></el-button
    ></div>
    <section class="kb-workspace__content"><slot></slot></section>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'

const expanded = ref(true)
const width = ref(260)
let dragging: { pointerId: number; x: number; width: number } | undefined

function resize(value: number) {
  width.value = Math.max(180, Math.min(560, value))
}
function start(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  dragging = { pointerId: event.pointerId, x: event.clientX, width: width.value }
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
}
function move(event: PointerEvent) {
  if (dragging?.pointerId === event.pointerId) resize(dragging.width + event.clientX - dragging.x)
}
function stop(event: PointerEvent) {
  if (dragging?.pointerId === event.pointerId) dragging = undefined
}
</script>
<style scoped>
.kb-workspace {
  display: grid;
  grid-template-columns: minmax(0, var(--kb-sidebar-width)) 12px minmax(0, 1fr);
  align-items: start;
}
.kb-workspace.is-collapsed {
  grid-template-columns: 36px minmax(0, 1fr);
}
.kb-workspace__sidebar,
.kb-workspace__content {
  min-width: 0;
}
.kb-workspace__separator {
  align-self: stretch;
  cursor: col-resize;
  touch-action: none;
  border-inline-start: 1px solid var(--el-border-color-lighter);
  margin-inline: 5px;
}
.kb-workspace__separator:focus-visible {
  outline: 2px solid var(--el-color-primary);
}
@media (max-width: 767px) {
  .kb-workspace,
  .kb-workspace.is-collapsed {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 12px;
  }
  .kb-workspace__separator {
    display: none;
  }
}
</style>
