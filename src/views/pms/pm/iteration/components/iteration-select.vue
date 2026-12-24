<script lang="ts" setup>
import type { PmsIterationRespVO } from '@/api/pms/pm/iteration'

import { getIterationPage } from '@/api/pms/pm/iteration'
import { getAllPageItems } from '@/utils'

defineOptions({ name: 'PmsIterationSelect' })

const props = withDefaults(
  defineProps<{
    modelValue?: number | number[]
    multiple?: boolean
    projectId: number
    placeholder?: string
  }>(),
  { multiple: false, placeholder: '请选择任务分类' }
)
const emit = defineEmits<{
  'update:modelValue': [value: number | number[] | undefined]
}>()

const loading = ref(false)
const iterationList = ref<PmsIterationRespVO[]>([])

/** 加载分类选项 */
async function loadIterationList(projectId: number) {
  iterationList.value = []
  loading.value = true
  try {
    const options = await getAllPageItems<PmsIterationRespVO>((pageNo, pageSize) => {
      const params = { pageNo, pageSize, projectId }
      return getIterationPage(params)
    })
    if (props.projectId === projectId) iterationList.value = options
  } finally {
    if (props.projectId === projectId) loading.value = false
  }
}

watch(() => props.projectId, loadIterationList, { immediate: true })
</script>

<template>
  <el-select
    :model-value="modelValue"
    clearable
    :collapse-tags="multiple"
    collapse-tags-tooltip
    filterable
    :loading="loading"
    :multiple="multiple"
    :placeholder="placeholder"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-option
      v-for="iteration in iterationList"
      :key="iteration.id"
      :label="iteration.name"
      :value="iteration.id!"
    />
  </el-select>
</template>
