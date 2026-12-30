<script setup lang="ts">
import type { ReplyScope } from './replyScope'
import { overdueTypes } from '@/api/quality'
const props = defineProps<{ scope: ReplyScope; numbers: number[]; current?: number }>()
const emit = defineEmits<{ locate: [no: number] }>()
const index = computed(() => Math.max(0, props.numbers.indexOf(props.current || 0)))
</script>
<template>
  <span class="locator">
    <span v-if="!numbers.length">当前已无符合筛选的发现项</span>
    <template v-else>
      <el-button link type="primary" @click="emit('locate', numbers[index])">
        {{ overdueTypes[scope] }} · 第 {{ numbers[index] }} 条
      </el-button>
      <template v-if="numbers.length > 1">
        <el-button link :disabled="index <= 0" @click="emit('locate', numbers[index - 1])"
          >上一条</el-button
        >
        <span>{{ index + 1 }} / {{ numbers.length }}</span>
        <el-button
          link
          :disabled="index === numbers.length - 1"
          @click="emit('locate', numbers[index + 1])"
          >下一条</el-button
        >
      </template>
    </template>
  </span>
</template>
<style scoped>
.locator {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: center;
  font-size: 13px;
  font-weight: 400;
  color: var(--el-text-color-regular);
}
.locator .el-button {
  margin: 0;
}
</style>
