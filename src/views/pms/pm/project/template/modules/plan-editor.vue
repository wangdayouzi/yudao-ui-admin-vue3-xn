<script setup lang="ts">
import { ElMessage } from 'element-plus'
import type { PlanRow } from './plan'
import { UserSelectV2 } from '@/views/system/user/components'
const rows = defineModel<PlanRow[]>({ required: true })
defineProps<{ preview?: boolean }>()
import { getAllPageItems } from '@/utils'
import { getProjectPage, type PmsProjectRespVO } from '@/api/pms/pm/project'
import { getWorkItemPage, type PmsWorkItemRespVO } from '@/api/pms/pm/workitem'
const projects = ref<PmsProjectRespVO[]>([])
const source = ref<number>()
async function sources(show: boolean) {
  if (show)
    projects.value = await getAllPageItems<PmsProjectRespVO>((pageNo, pageSize) =>
      getProjectPage({ pageNo, pageSize, status: 1 })
    )
}
async function copyPlan(projectId: number) {
  try {
    const tasks = await getAllPageItems<PmsWorkItemRespVO>((pageNo, pageSize) =>
      getWorkItemPage({ projectId, pageNo, pageSize, type: 3, lifecycleStatus: 1 })
    )
    const seen = new Map<number, number>()
    const plan: PlanRow[] = []
    const byId = new Map(tasks.map((t) => [t.id, t]))
    function visit(task: PmsWorkItemRespVO) {
      if (seen.has(task.id)) return
      seen.set(task.id, 0)
      const parent = task.parentId && byId.get(task.parentId)
      if (parent) visit(parent)
      plan.push({
        name: task.name,
        phase: task.iterationName || undefined,
        parentNo: parent ? seen.get(parent.id) || undefined : undefined,
        milestone: task.milestone,
        requireFile: task.requireFile,
        reviewRole: task.reviewerId ? '验收人' : undefined
      })
      seen.set(task.id, plan.length)
    }
    tasks.forEach(visit)
    if (!plan.length) {
      ElMessage.warning('没有可导入的任务')
      return
    }
    await ElMessageBox.confirm(
      '用该项目中可见的 ' +
        plan.length +
        ' 条任务替换当前计划？仅保留名称、阶段、层级和交付要求，人员与日期需重新设置。',
      '复制项目计划'
    )
    rows.value = plan
  } finally {
    source.value = undefined
  }
}
</script>
<template>
  <div class="mb-16px">
    <el-select
      v-if="!preview"
      v-model="source"
      filterable
      placeholder="从已有项目复制计划"
      @visible-change="sources"
      @change="copyPlan"
      ><el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id"
    /></el-select>
    <p class="text-13px">{{
      preview
        ? '预览计划，未分配的任务由创建人负责，所选人员将加入项目。'
        : '父任务填前面行的序号。截止天数从项目开始日计算，0 为当天，留空则不排期。'
    }}</p>
    <el-table :data="rows" max-height="330" border>
      <el-table-column type="index" width="46" />
      <el-table-column label="阶段 / 任务" min-width="175"
        ><template #default="{ row }">
          <el-input v-model="row.phase" placeholder="阶段（可选）" maxlength="100" />
          <el-input v-model="row.name" placeholder="任务名称" maxlength="100" /> </template
      ></el-table-column>
      <el-table-column label="执行 / 验收" min-width="165"
        ><template #default="{ row }">
          <template v-if="preview">
            <UserSelectV2
              :multiple="false"
              v-model="row.assignee"
              :placeholder="row.role || '执行人'"
            />
            <UserSelectV2
              :multiple="false"
              v-model="row.reviewer"
              :placeholder="row.reviewRole || '免验收'"
            />
          </template>
          <template v-else>
            <el-input v-model="row.role" placeholder="执行角色" />
            <el-input v-model="row.reviewRole" placeholder="验收角色（可选）" />
          </template> </template
      ></el-table-column>
      <el-table-column label="截止天数 / 父序号" width="155"
        ><template #default="{ row, $index }">
          <el-input-number
            v-model="row.days"
            :min="0"
            :precision="0"
            :controls="false"
            placeholder="不排期"
            class="!w-full"
          />
          <el-input-number
            v-if="$index"
            v-model="row.parentNo"
            :min="1"
            :max="$index"
            :precision="0"
            :controls="false"
            placeholder="无父任务"
            class="!w-full"
          /> </template
      ></el-table-column>
      <el-table-column label="要求" width="110"
        ><template #default="{ row }">
          <el-checkbox v-model="row.milestone">里程碑</el-checkbox>
          <el-checkbox v-model="row.requireFile">需文件</el-checkbox>
        </template></el-table-column
      >
    </el-table>
    <template v-if="!preview">
      <el-button link type="primary" @click="rows.push({ name: '' })">＋ 添加任务</el-button>
      <el-button v-if="rows.length" link @click="rows.pop()">移除末行</el-button>
    </template>
  </div>
</template>
