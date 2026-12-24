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
import FlowEditor from '../../../FlowEditor.vue'
import FieldEditor from '../../../FieldEditor.vue'
import { getSimpleDeptList, type DeptSimpleRespVO } from '@/api/system/dept'
const depts = ref<DeptSimpleRespVO[]>([])
const emit = defineEmits<{ success: [] }>()
const page = ref('tasks')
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
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
const sourceProject = ref(false)
const reuse = ref<string[]>([])
const form = ref(blank())
async function open(id?: number, project?: PmsProjectRespVO, copy = false) {
  if (busy.value) return
  busy.value = true
  try {
    page.value = 'tasks'
    sourceProject.value = !!project
    reuse.value = ['状态', '字段', '任务']
    depts.value = await getSimpleDeptList()
    form.value = id ? await getProjectTemplate(id) : blank()
    if (copy) {
      form.value.id = undefined
      form.value.name += ' 副本'
      form.value.status = 1
    }
    rows.value = readPlan(form.value.taskPlan, form.value.statuses)
    if (project) {
      const statuses = await getWorkItemStatusList(project.id, 3)
      form.value.statuses = statuses.map((s, i) => ({
        name: s.name,
        code: s.flowKey || 's' + s.id,
        boardCode: s.flowKey || 's' + s.id,
        sort: (i + 1) * 10,
        statusType: s.statusType,
        review: !!s.handlerMode,
        handlerRole: s.handlerMode === 'PROJECT' ? s.name + '处理人' : undefined,
        workItemType: 3,
        defaultStatus: s.defaultStatus,
        color: s.color,
        allowedNext: s.allowedNext
      }))
      form.value.status = 1
      form.value.fieldSchema = project.fieldSchema
      form.value.name = project.name + '模板'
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
  if (!form.value.name.trim()) {
    page.value = 'tasks'
    return message.warning('请填写模板名称')
  }

  if (form.value.statuses.some((s) => s.review && s.handlerRole != null && !s.handlerRole.trim())) {
    page.value = 'rules'
    return message.warning('请填写项目统一指定的处理角色')
  }
  const error = checkPlan(rows.value)
  if (error) {
    page.value = 'tasks'
    await nextTick()
    editor.value?.reveal(Number(error.match(/第 (\d+) 行/)?.[1]) - 1)
    return message.warning(error)
  }
  busy.value = true
  try {
    const statuses = (reuse.value.includes('状态') ? form.value.statuses : blank().statuses).map(
      (s, i) => ({
        ...s,
        sort: (i + 1) * 10,
        boardCode: s.code
      })
    )
    const data = {
      ...form.value,
      fieldSchema: reuse.value.includes('字段') ? form.value.fieldSchema : '[]',
      statuses,
      boards: statuses.map((s) => ({
        name: s.name,
        code: s.code,
        sort: s.sort,
        workItemType: 3,
        statusCodes: [s.code]
      })),
      name: form.value.name.trim(),
      taskPlan: JSON.stringify(
        (reuse.value.includes('任务') ? rows.value : []).map(
          ({
            name,
            phase,
            role,
            handlerRoles,
            parentNo,
            days,
            priority,
            description,
            fieldKeys
          }) => ({
            name: name.trim(),
            phase: phase?.trim(),
            role: role?.trim(),
            handlerRoles: Object.fromEntries(
              Object.entries(handlerRoles || {}).filter(
                ([key, label]) =>
                  label.trim() && statuses.some((s) => s.code === key && s.review && !s.handlerRole)
              )
            ),
            parentNo,
            days,
            priority,
            description,
            fieldKeys: reuse.value.includes('字段') ? fieldKeys : undefined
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
    width="min(960px,95vw)"
  >
    <div v-loading="busy">
      <el-checkbox-group v-if="sourceProject" v-model="reuse">
        <el-checkbox v-for="item in ['状态', '字段', '任务']" :key="item" :value="item"
          >复用{{ item }}</el-checkbox
        >
      </el-checkbox-group>
      <el-tabs v-model="page">
        <el-tab-pane label="模板与任务" name="tasks" /><el-tab-pane
          label="字段与状态"
          name="rules"
        />
      </el-tabs>
      <div class="template-body">
        <div v-show="page === 'tasks'">
          <el-form label-position="top">
            <div class="flex gap-16px">
              <el-form-item class="flex-1 min-w-0" required label="模板名称">
                <el-input v-model="form.name" maxlength="100" placeholder="例如 报告交付" />
              </el-form-item>
              <el-form-item class="flex-1 min-w-0" label="适用部门">
                <el-select
                  v-model="form.departmentId"
                  filterable
                  clearable
                  placeholder="留空则租户内通用"
                >
                  <el-option v-for="d in depts" :key="d.id" :label="d.name" :value="d.id" />
                </el-select>
              </el-form-item>
              <el-form-item label="启用">
                <el-switch v-model="form.status" :active-value="0" :inactive-value="1" />
              </el-form-item>
            </div>
            <el-form-item label="模板描述">
              <el-input
                v-model="form.description"
                type="textarea"
                :autosize="{ minRows: 1, maxRows: 3 }"
                maxlength="500"
                placeholder="选填，说明这个模板适合哪些项目"
              />
            </el-form-item>
          </el-form>
          <PlanEditor
            :states="form.statuses"
            :schema="form.fieldSchema"
            ref="editor"
            v-model="rows"
          />
        </div>
        <div v-show="page === 'rules'">
          <FieldEditor v-model="form.fieldSchema" show-header class="pb-16px border-b" />
          <h4 class="my-12px">任务状态与流转</h4>
          <FlowEditor v-model="form.statuses" />
        </div>
      </div>
    </div>
    <template #footer
      ><el-button @click="visible = false">取消</el-button
      ><el-button type="primary" :loading="busy" @click="save">保存模板</el-button></template
    >
  </Dialog>
</template>
<style scoped>
.template-body {
  max-height: calc(100dvh - 295px);
  overflow: auto;
  padding: 2px 10px;
}
</style>
