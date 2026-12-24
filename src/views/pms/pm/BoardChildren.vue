<script setup lang="ts">
const props = defineProps<{ items?: { status?: number }[] }>()
const done = computed(() => props.items?.filter((item) => item.status === 3).length || 0)
</script>

<template>
  <div
    class="mt-10px border-t border-[var(--el-border-color-lighter)] pt-6px text-12px text-gray-500"
  >
    <span v-if="items?.length">可见子任务已完成 {{ done }} / {{ items.length }} · </span>
    状态自动汇总
  </div>
</template>
