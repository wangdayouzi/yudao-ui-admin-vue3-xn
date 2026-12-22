<!-- 项目新增和编辑表单 -->
<script lang="ts" setup>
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
import { UserSelectV2 } from '@/views/system/user/components'

defineOptions({ name: 'PmsProjectForm' })
const router = useRouter()
const emit = defineEmits<{ success: [] }>()

const { t } = useI18n()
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
const plan = ref<PlanRow[]>([])
function chooseTemplate(id?: number) {
  const selected = templates.value.find((t) => t.id === id)
  formData.value.worklogEnabled = !!selected?.worklogEnabled
  plan.value = readPlan(selected?.taskPlan)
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
      ).filter((t) => t.itemTypes.includes(3) && readPlan(t.taskPlan).length)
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
  if (!valid) {
    return
  }
  formLoading.value = true
  try {
    // 提交请求
    if (!formData.value.id) {
      if (formData.value.templateId && !plan.value.length)
        return message.warning('模板没有任务计划，请先维护模板或选择空白项目')
      const error = checkPlan(plan.value, true, useUserStore().getUser.id)
      if (error) return message.warning(error)
      const members = new Set(formData.value.memberUserIds || [])
      for (const row of plan.value) {
        if (row.assignee) members.add(row.assignee)
        if (row.reviewer) members.add(row.reviewer)
      }
      const createdId = await createProject({
        ...formData.value,
        memberUserIds: [...members],
        taskPlan: JSON.stringify(plan.value)
      })
      message.success(t('common.createSuccess'))
      if (formData.value.templateId)
        void router.push({
          name: 'PmsProjectDetail',
          params: { id: createdId },
          query: { tabs: 'task' }
        })
    } else {
      await updateProject(formData.value)
      message.success(t('common.updateSuccess'))
    }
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
  formRef.value?.resetFields()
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
  <Dialog
    v-model="dialogVisible"
    :title="title"
    :width="plan.length ? 'min(1060px,95vw)' : '760px'"
  >
    <el-form
      ref="formRef"
      v-loading="formLoading"
      :model="formData"
      :rules="formRules"
      label-width="96px"
    >
      <!-- 项目基本信息 -->
      <el-form-item v-if="!formData.id" label="项目模板">
        <el-select
          v-model="formData.templateId"
          filterable
          clearable
          placeholder="空白项目"
          @change="chooseTemplate"
        >
          <el-option v-for="t in templates" :key="t.id" :label="t.name" :value="t.id" />
        </el-select>
      </el-form-item>

      <el-form-item label="项目选项">
        <el-checkbox v-model="formData.worklogEnabled">启用工时</el-checkbox>
        <el-checkbox
          v-model="formData.restrictedTasks"
          @change="
            (val) => {
              if (val) formData.openStatus = false
            }
          "
          >成员仅看相关任务</el-checkbox
        >
      </el-form-item>
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="项目名称" prop="name">
            <el-input
              v-model="formData.name"
              clearable
              maxlength="31"
              placeholder="请输入项目名称"
              show-word-limit
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="项目封面" prop="icon">
            <IconSelect v-model="formData.icon" class="!w-100%" clearable />
          </el-form-item>
        </el-col>
      </el-row>
      <!-- 项目周期 -->
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="开始时间" prop="startTime">
            <el-date-picker
              v-model="formData.startTime"
              class="!w-100%"
              placeholder="请选择开始时间"
              type="datetime"
              value-format="x"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="截止时间" prop="endTime">
            <el-date-picker
              v-model="formData.endTime"
              class="!w-100%"
              placeholder="请选择截止时间"
              type="datetime"
              value-format="x"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="项目描述" prop="description">
        <el-input
          v-model="formData.description"
          :rows="3"
          maxlength="500"
          placeholder="请输入项目描述"
          show-word-limit
          type="textarea"
        />
      </el-form-item>
      <!-- 项目权限 -->
      <el-form-item label="可见范围" prop="openStatus">
        <el-radio-group v-model="formData.openStatus">
          <el-radio :value="false">私有：只有项目成员可以查看</el-radio>
          <el-radio :value="true">公开：所有人可查看，只有项目成员可以编辑</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item
        v-if="!formData.id && !formData.openStatus"
        label="项目成员"
        prop="memberUserIds"
      >
        <UserSelectV2
          v-model="formData.memberUserIds"
          :multiple="true"
          placeholder="请选择项目成员；创建人会自动加入"
        />
      </el-form-item>
      <PlanEditor
        v-if="!formData.id && plan.length"
        :key="formData.templateId"
        v-model="plan"
        :start="formData.startTime"
        preview
      />
    </el-form>
    <template #footer>
      <el-button :disabled="formLoading" type="primary" @click="submitForm">{{
        formData.templateId ? '创建项目并生成 ' + plan.length + ' 项任务' : '确定'
      }}</el-button>
      <el-button @click="dialogVisible = false">取 消</el-button>
    </template>
  </Dialog>
</template>
