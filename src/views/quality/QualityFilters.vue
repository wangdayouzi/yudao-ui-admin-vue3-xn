<script setup lang="ts">
import type { Row } from '@/api/quality'
import { UserSelect } from '@/views/system/user/components'
import ProjectSelect from './ProjectSelect.vue'
import dayjs from 'dayjs'
import { period, platforms } from '@/api/quality'
defineProps<{ review?: boolean }>()
const emit = defineEmits(['search', 'reset'])
const form = ref<Row>({})
const current = dayjs()
const quarter = current.month(Math.floor(current.month() / 3) * 3)
const shortcuts = [
  { text: '本月', value: [current.startOf('month').toDate(), current.endOf('month').toDate()] },
  {
    text: '上月',
    value: [
      current.subtract(1, 'month').startOf('month').toDate(),
      current.subtract(1, 'month').endOf('month').toDate()
    ]
  },
  {
    text: '本季度',
    value: [quarter.startOf('month').toDate(), quarter.add(2, 'month').endOf('month').toDate()]
  },
  { text: '本年', value: [current.startOf('year').toDate(), current.endOf('year').toDate()] }
]
const range = ref([period().startDate, period().endDate])
function currentFilters(): Row {
  return { ...form.value, startDate: range.value[0], endDate: range.value[1] }
}
defineExpose({ currentFilters })
function submit() {
  emit('search', currentFilters())
}
function reset() {
  emit('reset')
  form.value = {}
  range.value = [period().startDate, period().endDate]
  submit()
}
</script>
<template>
  <el-form inline class="filters" @submit.prevent="submit">
    <el-form-item label="发送日期">
      <el-date-picker
        v-model="range"
        type="daterange"
        value-format="YYYY-MM-DD"
        range-separator="至"
        :clearable="false"
        :disabled="form.mineDraft"
        :shortcuts="shortcuts"
        style="width: 260px"
      />
    </el-form-item>
    <el-form-item label="项目"
      ><ProjectSelect v-model="form.projectId" style="width: 196px"
    /></el-form-item>
    <el-form-item label="平台"
      ><el-select v-model="form.platformCode" clearable style="width: 140px"
        ><el-option
          v-for="x in platforms()"
          :key="x.value"
          :value="x.value"
          :label="x.label" /></el-select
    ></el-form-item>
    <el-form-item label="SD"
      ><UserSelect v-model="form.sdUserId" clearable style="width: 155px"
    /></el-form-item>
    <el-form-item label="QC"
      ><UserSelect v-model="form.qcUserId" clearable style="width: 155px"
    /></el-form-item>
    <template v-if="review">
      <el-form-item label="回复人"
        ><UserSelect v-model="form.replyUserId" style="width: 155px"
      /></el-form-item>
      <el-form-item label="回复状态"
        ><el-select v-model="form.replyStatus" clearable style="width: 140px"
          ><el-option
            v-for="s in ['无需回复', '待回复', '已回复', '历史未派发']"
            :key="s"
            :value="s" /></el-select
      ></el-form-item>
      <el-form-item label="截止日期"
        ><el-date-picker
          v-model="form.dueDate"
          value-format="YYYY-MM-DD"
          type="date"
          style="width: 150px"
      /></el-form-item>
      <el-form-item label="报告编号"
        ><el-input v-model="form.reportNo" clearable style="width: 200px"
      /></el-form-item>
      <el-form-item label="状态"
        ><el-select v-model="form.status" clearable style="width: 120px"
          ><el-option
            v-for="(v, k) in { DRAFT: '草稿', CONFIRMED: '已确认', VOID: '已作废' }"
            :key="k"
            :label="v"
            :value="k" /></el-select
      ></el-form-item>
      <el-form-item label="发现项"
        ><el-select v-model="form.hasFinding" clearable style="width: 110px"
          ><el-option label="有" :value="true" /><el-option label="无" :value="false" /></el-select
      ></el-form-item>
      <el-form-item
        ><el-checkbox v-model="form.mineDraft" @change="submit"
          >我的草稿（不限日期）</el-checkbox
        ></el-form-item
      >
    </template>
    <slot></slot>
    <el-form-item>
      <el-button type="primary" native-type="submit"
        ><Icon icon="ep:search" class="mr-5px" />查询</el-button
      >
      <el-button @click="reset">重置</el-button>
    </el-form-item>
  </el-form>
</template>
<style scoped>
.filters :deep(.el-form-item) {
  margin: 0 16px 12px 0;
}
</style>
