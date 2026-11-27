<template>
  <span class="inline-flex items-center gap-1">
    <span>{{ label }}</span>
    <el-tooltip :content="text" placement="top" :popper-style="{ maxWidth: '320px' }">
      <button
        type="button"
        class="inline-flex cursor-help items-center rounded border-0 bg-transparent p-0 text-gray-500"
        :aria-label="`${label}填写说明：${text}`"
      >
        <Icon icon="ep:question-filled" :size="14" />
      </button>
    </el-tooltip>
  </span>
</template>

<script setup lang="ts">
defineProps<{ label: string; text: string }>()
</script>
