<!-- 项目新增和编辑表单 -->
<script lang="ts" setup>
import FieldValues from '../../FieldValues.vue'
import FieldEditor from '../../FieldEditor.vue'
import PlanEditor from '../template/modules/plan-editor.vue'
import { useUserStore } from '@/store/modules/user'
import { checkPlan, readPlan, type PlanRow } from '../template/modules/plan'
import {
  getProjectTemplatePage,
  type PmsProjectTemplateRespVO
} from '@/api/pms/pm/project/template'
import { getAllPageItems } from '@/utils'
import { checkPermi } from '@/utils/permission'
import type { FormInstance, FormRules } from 'element-plus'

import type { PmsProjectSaveReqVO } from '@/api/pms/pm/project'

import { createProject, getProject, updateProject } from '@/api/pms/pm/project'
import { PmsProjectLevel, PmsProjectType } from '@/utils/constants'
import { UserDialogSelect } from '@/views/system/user/components'

defineOptions({ name: 'PmsProjectForm' })
const router = useRouter()
const emit = defineEmits<{ success: [] }>()

const message = useMessage()

const dialogVisible = ref(false)
const title = computed(() => `${formData.value.id ? '编辑' : '新增'}项目`)
const formLoading = ref(false)
const formData = ref<PmsProjectSaveReqVO>(getDefaultFormData())
const formRules = reactive<FormRules<PmsProjectSaveReqVO>>({
  type: [{ required: true, message: '请选择项目类型', trigger: 'change' }],
  name: [{ required: true, message: '请输入项目名称', trigger: 'blur' }],
  icon: [{ required: true, message: '请选择项目封面', trigger: 'change' }],
  openStatus: [{ required: true, message: '请选择项目可见范围', trigger: 'change' }],
  startTime: [{ validator: validateProjectTimeRange, trigger: 'change' }],
  endTime: [{ validator: validateProjectTimeRange, trigger: 'change' }]
})
const formRef = ref<FormInstance>()
const templates = ref<PmsProjectTemplateRespVO[]>([])
const page = ref('base')
watch(page, async () => {
  await nextTick()
  formRef.value?.$el?.scrollTo({ top: 0 })
})
async function goToPlan() {
  const valid = await formRef.value?.validate(() => undefined)
  if (valid) page.value = 'plan'
}
const planEditor = ref<InstanceType<typeof PlanEditor>>()
const states = computed(
  () => templates.value.find((t) => t.id === formData.value.templateId)?.statuses || []
)
const fixedStates = computed(() => states.value.filter((x) => x.review && x.handlerRole))
const statusHandlers = ref<Record<string, number>>({})
const fieldCount = computed(() => JSON.parse(formData.value.fieldSchema || '[]').length)
const planEnabled = computed(() => !formData.value.id && !!formData.value.templateId)
const needsStart = computed(
  () => planEnabled.value && plan.value.some((row) => row.days != null && !row.fixedDate)
)
const plan = ref<PlanRow[]>([])
function chooseTemplate(id?: number) {
  const selected = templates.value.find((t) => t.id === id)
  formData.value.fieldSchema = selected?.fieldSchema
  formData.value.fieldValues = undefined
  statusHandlers.value = {}
  plan.value = readPlan(selected?.taskPlan, selected?.statuses)
}
/** 校验项目时间范围 */
function validateProjectTimeRange(
  _rule: unknown,
  _value: unknown,
  callback: (error?: Error) => void
) {
  if (
    formData.value.startTime &&
    formData.value.endTime &&
    Number(formData.value.startTime) >= Number(formData.value.endTime)
  ) {
    callback(new Error('开始时间必须早于截止时间'))
    return
  }
  callback()
}

/** 打开表单 */
async function open(id?: number, preset?: PmsProjectTemplateRespVO) {
  dialogVisible.value = true
  resetForm()
  page.value = 'base'
  plan.value = []
  if (!id) {
    if (preset) {
      templates.value = [preset]
      formData.value.templateId = preset.id
      chooseTemplate(preset.id)
    }
    if (checkPermi(['pms:pm:project-template:query'])) {
      templates.value = (
        await getAllPageItems<PmsProjectTemplateRespVO>((pageNo, pageSize) =>
          getProjectTemplatePage({ pageNo, pageSize, status: 0, projectType: 1 })
        )
      ).filter((t) => t.itemTypes.includes(3))
    }
    return
  }
  formData.value.id = id
  formLoading.value = true
  try {
    formData.value = await getProject(id)
  } catch (error) {
    dialogVisible.value = false
    throw error
  } finally {
    formLoading.value = false
  }
}

/** 提交表单 */
async function submitForm() {
  // 校验表单
  const valid = await formRef.value?.validate(() => undefined)
  if (!valid || (needsStart.value && !formData.value.startTime)) {
    page.value = 'base'
    if (valid) message.warning('请先选择项目开始时间，以计算任务截止日期')
    return
  }
  formLoading.value = true
  try {
    // 提交请求
    if (!formData.value.id) {
      const error = checkPlan(plan.value, true, useUserStore().getUser.id)
      if (error) {
        page.value = 'plan'
        const index = Number(error.match(/第 (\d+) 行/)?.[1]) - 1
        await nextTick()
        if (index >= 0) planEditor.value?.reveal(index)
        return message.warning(error)
      }
      formData.value.requestKey ||= Date.now().toString(36) + Math.random().toString(36).slice(2)
      const members = new Set(formData.value.memberUserIds || [])
      for (const state of fixedStates.value) {
        const member = statusHandlers.value[state.code]
        if (!member) {
          page.value = 'base'
          return message.warning('请选择「' + state.name + '」的处理人')
        }
        members.add(member)
      }
      for (const row of plan.value) {
        if (row.assignee) members.add(row.assignee)
        Object.values(row.handlers || {}).forEach((id) => members.add(id))
      }
      const createdId = await createProject({
        ...formData.value,
        statusHandlers: statusHandlers.value,
        memberUserIds: [...members],
        templateVersion: templates.value.find((t) => t.id === formData.value.templateId)?.versionNo,
        taskPlan: formData.value.templateId ? JSON.stringify(plan.value) : undefined
      })
      if (formData.value.templateId)
        void router.push({
          name: 'PmsProjectDetail',
          params: { id: createdId },
          query: { tabs: 'task' }
        })
    } else {
      await updateProject(formData.value)
    }
    message.success('操作成功')
    dialogVisible.value = false
    // 发送操作成功的事件
    emit('success')
  } finally {
    formLoading.value = false
  }
}

/** 重置表单 */
function resetForm() {
  formData.value = getDefaultFormData()
  formRef.value?.clearValidate()
}

/** 获得默认表单数据 */
function getDefaultFormData(): PmsProjectSaveReqVO {
  return {
    id: undefined,
    name: '',
    type: PmsProjectType.GENERAL,
    level: PmsProjectLevel.NORMAL,
    description: '',
    openStatus: false,
    icon: 'ep:folder',
    startTime: undefined,
    endTime: undefined,
    memberUserIds: []
  }
}

/** 供父组件打开表单弹窗 */
defineExpose({ open })
</script>

<template>
  <Dialog v-model="dialogVisible" :title="title" width="min(860px,95vw)">
    <ElTabs v-if="planEnabled" v-model="page" class="project-tabs">
      <ElTabPane label="项目信息" name="base" />
      <ElTabPane :label="'任务分派（' + plan.length + '）'" name="plan" />
    </ElTabs>
    <ElForm
      label-position="top"
      ref="formRef"
      v-loading="formLoading"
      :model="formData"
      :rules="formRules"
      class="project-body"
    >
      <div v-show="page === 'base'">
        <ElFormItem v-if="!formData.id" label="项目模板">
          <ElSelect
            v-model="formData.templateId"
            filterable
            clearable
            placeholder="空白项目"
            @change="chooseTemplate"
          >
            <ElOption v-for="t in templates" :key="t.id" :label="t.name" :value="t.id" />
          </ElSelect>
        </ElFormItem>

        <ElFormItem label="项目名称" prop="name">
          <ElInput
            v-model="formData.name"
            clearable
            maxlength="31"
            placeholder="请输入项目名称"
            show-word-limit
          />
        </ElFormItem>
        <!-- 项目周期 -->
        <ElRow :gutter="20">
          <ElCol :span="12">
            <ElFormItem
              :label="needsStart ? '开始时间（用于计算任务截止日期）' : '开始时间'"
              prop="startTime"
              :required="needsStart"
            >
              <ElDatePicker
                v-model="formData.startTime"
                class="!w-100%"
                placeholder="请选择开始时间"
                type="datetime"
                value-format="x"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :span="12">
            <ElFormItem label="截止时间" prop="endTime">
              <ElDatePicker
                v-model="formData.endTime"
                class="!w-100%"
                placeholder="请选择截止时间"
                type="datetime"
                value-format="x"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <ElFormItem label="项目描述" prop="description">
          <ElInput
            v-model="formData.description"
            :rows="2"
            maxlength="500"
            placeholder="请输入项目描述"
            show-word-limit
            type="textarea"
          />
        </ElFormItem>
        <ElFormItem
          v-if="!formData.id && !formData.openStatus"
          label="项目成员"
          prop="memberUserIds"
        >
          <UserDialogSelect
            v-model="formData.memberUserIds"
            :multiple="true"
            placeholder="请选择项目成员；创建人会自动加入"
          />
        </ElFormItem>

        <FieldValues
          v-model="formData.fieldValues"
          :schema="formData.fieldSchema"
          scope="project"
        />
        <ElCollapse
          ><ElCollapseItem title="更多设置 · 可见范围、工时和图标">
            <!-- 项目权限 -->
            <ElFormItem label="可见范围" prop="openStatus">
              <ElRadioGroup v-model="formData.openStatus">
                <ElRadio :value="false">私有：只有项目成员可以查看</ElRadio>
                <ElRadio :value="true" :disabled="!!formData.restrictedTasks"
                  >公开：所有人可查看，只有项目成员可以编辑</ElRadio
                >
              </ElRadioGroup>
            </ElFormItem>
            <ElFormItem label="项目选项">
              <ElCheckbox v-model="formData.worklogEnabled">启用工时</ElCheckbox>
              <ElCheckbox
                v-model="formData.restrictedTasks"
                @change="
                  (val) => {
                    if (val) formData.openStatus = false
                  }
                "
                >成员仅看相关任务</ElCheckbox
              >
            </ElFormItem>
            <ElFormItem label="项目图标" prop="icon">
              <IconSelect v-model="formData.icon" class="!w-100%" />
            </ElFormItem> </ElCollapseItem
        ></ElCollapse>
        <ElFormItem v-for="s in fixedStates" :key="s.code" :label="s.name + '处理人'" required
          ><UserDialogSelect
            :multiple="false"
            v-model="statusHandlers[s.code]"
            :placeholder="s.handlerRole"
        /></ElFormItem>
        <ElCollapse v-if="formData.id || !formData.templateId">
          <ElCollapseItem :title="'自定义字段（' + fieldCount + '）'">
            <FieldEditor v-model="formData.fieldSchema" />
          </ElCollapseItem>
        </ElCollapse>
      </div>
      <div v-if="planEnabled" v-show="page === 'plan'">
        <p v-if="needsStart" class="text-13px mb-10px">{{
          formData.startTime
            ? '截止时间按项目开始日计算，默认当日 17:00。'
            : '请在项目信息中选择开始时间，系统将自动计算任务截止日期。'
        }}</p>
        <PlanEditor
          :states="states"
          ref="planEditor"
          :schema="formData.fieldSchema"
          :key="formData.templateId"
          v-model="plan"
          :start="formData.startTime"
          preview
        /> </div
    ></ElForm>
    <template #footer>
      <ElButton @click="dialogVisible = false">取消</ElButton>
      <ElButton v-if="page === 'plan'" @click="page = 'base'">返回项目信息</ElButton>
      <ElButton
        v-if="planEnabled && page === 'base' && plan.length"
        type="primary"
        @click="goToPlan"
        >下一步 · 任务分派（{{ plan.length }}）</ElButton
      >
      <ElButton v-else type="primary" :loading="formLoading" @click="submitForm">{{
        formData.id
          ? '保存修改'
          : plan.length
            ? '创建项目并生成 ' + plan.length + ' 项任务'
            : '创建项目'
      }}</ElButton>
    </template></Dialog
  >
</template>
<style scoped>
.project-body {
  max-height: calc(100dvh - 265px);
  overflow: auto;
  padding: 2px 12px;
}
.project-body :deep(.el-col) {
  min-width: 0;
}
.project-body :deep(.el-form-item__label) {
  margin-bottom: 6px;
}
</style>
