<script setup lang="ts">
import {
  createProjectTemplate,
  updateProjectTemplate,
  getProjectTemplate,
  type PmsProjectTemplateSaveReqVO
} from '@/api/pms/pm/project/template'
import type { PmsProjectRespVO } from '@/api/pms/pm/project'
import { checkPlan, readPlan, type PlanRow } from './plan'
import PlanEditor from './plan-editor.vue'
const emit = defineEmits<{ success: [] }>()
const visible = ref(false)
const busy = ref(false)
const editor = ref<InstanceType<typeof PlanEditor>>()
const rows = ref<PlanRow[]>([])
const message = useMessage()
function blank(): PmsProjectTemplateSaveReqVO {
  const statuses = ['待处理', '进行中', '已完成'].map((name, i) => {
    const code = ['task_todo', 'task_doing', 'task_done'][i]
    return {
      name,
      code,
      boardCode: code,
      workItemType: 3,
      statusType: i + 1,
      defaultStatus: i === 0,
      sort: (i + 1) * 10
    }
  })
  return {
    name: '',
    description: '',
    status: 0,
    worklogEnabled: false,
    sort: 0,
    projectType: 1,
    itemTypes: [3],
    statuses,
    boards: statuses.map(({ name, code, sort }) => ({
      name,
      code,
      sort,
      workItemType: 3,
      statusCodes: [code]
    }))
  }
}
const form = ref(blank())
async function open(id?: number, project?: PmsProjectRespVO) {
  if (busy.value) return
  busy.value = true
  try {
    form.value = id ? await getProjectTemplate(id) : blank()
    rows.value = readPlan(form.value.taskPlan)
    if (project) {
      form.value.name = project.name + '模板'
      form.value.worklogEnabled = !!project.worklogEnabled
    }
    visible.value = true
    if (project) {
      await nextTick()
      if (!editor.value) await new Promise((resolve) => requestAnimationFrame(resolve))
      await editor.value?.copyPlan(project.id, project.startTime)
    }
  } finally {
    busy.value = false
  }
}
async function save() {
  if (!form.value.name.trim()) return message.warning('请填写模板名称')
  if (!rows.value.length) return message.warning('请至少添加一条任务')
  const error = checkPlan(rows.value)
  if (error) return message.warning(error)
  busy.value = true
  try {
    const data = {
      ...form.value,
      name: form.value.name.trim(),
      taskPlan: JSON.stringify(
        rows.value.map(
          ({ name, phase, role, reviewRole, parentNo, days, milestone, requireFile }) => ({
            name: name.trim(),
            phase: phase?.trim(),
            role: role?.trim(),
            reviewRole: reviewRole?.trim(),
            parentNo,
            days,
            milestone,
            requireFile
          })
        )
      )
    }
    if (data.id) await updateProjectTemplate(data)
    else await createProjectTemplate(data)
    message.success('已保存项目模板')
    visible.value = false
    emit('success')
  } finally {
    busy.value = false
  }
}
defineExpose({ open })
</script>
<template>
  <Dialog
    v-model="visible"
    :title="form.id ? '编辑项目模板' : '新建项目模板'"
    width="min(1080px,95vw)"
  >
    <div v-loading="busy">
      <el-form label-position="top">
        <div class="flex gap-16px">
          <el-form-item class="flex-1" required label="模板名称"
            ><el-input v-model="form.name" maxlength="100" placeholder="例如 报告交付"
          /></el-form-item>
          <el-form-item label="默认启用工时"
            ><el-switch v-model="form.worklogEnabled"
          /></el-form-item>
          <el-form-item label="启用"
            ><el-switch v-model="form.status" :active-value="0" :inactive-value="1"
          /></el-form-item>
        </div>
        <el-form-item label="适用场景"
          ><el-input v-model="form.description" maxlength="500" placeholder="什么时候使用这份计划"
        /></el-form-item>
      </el-form>
      <h3>任务计划</h3>
      <PlanEditor ref="editor" v-model="rows" />
    </div>
    <template #footer
      ><el-button @click="visible = false">取消</el-button
      ><el-button type="primary" :loading="busy" @click="save">保存模板</el-button></template
    >
  </Dialog>
</template>
