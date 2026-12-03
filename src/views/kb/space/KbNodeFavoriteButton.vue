<template>
  <el-button
    link
    class="shrink-0"
    :type="selected ? 'warning' : undefined"
    :loading="pending"
    :disabled="disabled"
    :title="selected ? '取消关注' : '关注'"
    :aria-label="selected ? '取消关注' : '关注'"
    :aria-pressed="selected"
    @click.stop="emit('toggle')"
  >
    <Icon :icon="selected ? 'ep:star-filled' : 'ep:star'" />
  </el-button>
</template>

<script setup lang="ts">
defineProps<{ selected: boolean; pending?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>
