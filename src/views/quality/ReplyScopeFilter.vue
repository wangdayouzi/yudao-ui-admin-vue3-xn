<script setup lang="ts">
import type { ReplyScope } from './replyScope'
import { scopeMetrics } from './replyScope'

const props = defineProps<{ modelValue: ReplyScope; withFindings?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: ReplyScope] }>()
const options = scopeMetrics.filter((item) => item.scope !== 'PAST_EXPECTED')
const plan = computed(() => ['DEFERRING', 'PAST_EXPECTED'].includes(props.modelValue))
</script>
<template>
  <div class="scope-filter">
    <el-radio-group
      :model-value="plan ? 'DEFERRING' : modelValue"
      aria-label="报告范围"
      @change="emit('update:modelValue', $event as ReplyScope)"
    >
      <el-radio-button value="">{{ withFindings ? '全部有发现报告' : '全部报告' }}</el-radio-button>
      <el-radio-button v-for="item in options" :key="item.scope" :value="item.scope">
        {{ item.label }}
      </el-radio-button>
    </el-radio-group>
    <el-checkbox
      v-if="plan"
      :model-value="modelValue === 'PAST_EXPECTED'"
      @change="emit('update:modelValue', $event ? 'PAST_EXPECTED' : 'DEFERRING')"
      >仅看已超预计完成日期</el-checkbox
    >
  </div>
</template>
<style scoped>
.scope-filter {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 16px;
}
</style>
