<script lang="ts" setup>
import FieldValues from '../../../FieldValues.vue'
import type { FormInstance } from 'element-plus'

import type { PmsWorkItemSaveReqVO } from '@/api/pms/pm/workitem'

import { getProject } from '@/api/pms/pm/project'
import { createWorkItem, getWorkItem, updateWorkItem } from '@/api/pms/pm/workitem'
import {
  DICT_TYPE,
  PmsProjectType,
  PmsWorkItemDefectType,
  PmsWorkItemPriority,
  PmsWorkItemType
} from '@/utils/constants'
import { getDictLabel, getIntDictOptions } from '@/utils/dict'
import { IterationSelect } from '@/views/pms/pm/iteration/components'
import { ProjectMemberSelect } from '@/views/pms/pm/project/components'

import { WorkItemSelect } from '../../components'
import { WorkItemLabelList, WorkItemLabelSelect } from '../../label/components'

defineOptions({ name: 'PmsWorkItemForm' })
const emit = defineEmits<{ success: [] }>()

interface WorkItemCreateContext {
  projectName?: string
  projectId: number
  projectType: number
  type: number
  iterationId?: number
  parent?: { id: number; name: string }
  assigneeUserId?: number
}

const message = useMessage()
const parentName = ref('')
const creationProject = ref('')
const chooseFields = ref(false)

const dialogVisible = ref(false)
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
const handlerStates = ref<{ name: string; flowKey: string }[]>([])
const selections = ref<Record<string, number>>({})
async function loadHandlers(id: number) {
  const states = await getWorkItemStatusList(id, 3)
  if (projectId.value === id)
    handlerStates.value = states
      .filter((x) => x.handlerMode === 'TASK' && x.flowKey)
      .map((x) => ({ name: x.name, flowKey: x.flowKey! }))
}
const projectId = ref(0)
const fieldAdmin = ref(false)
const fieldSchema = ref<string>()
const selectableFields = computed(() =>
  JSON.parse(fieldSchema.value || '[]').filter(
    (f: { selectedOnly?: boolean; disabled?: boolean }) => f.selectedOnly && !f.disabled
  )
)
const worklogEnabled = ref(false)
const expanded = ref<string[]>(['extra'])
const rich = ref(false)
const note = ref('')
const previousEnd = ref<number>()
const delayed = computed(
  () =>
    previousEnd.value &&
    (!formData.value.endTime || Number(formData.value.endTime) > previousEnd.value!)
)
function plainDescription() {
  const node = document.createElement('div')
  node.textContent = note.value
  return node.innerHTML.replace(/\n/g, '<br>')
}
function editRich() {
  formData.value.description = plainDescription()
  rich.value = true
}
async function loadProject(id: number) {
  await loadHandlers(id)
  const project = await getProject(id)
  fieldSchema.value = project.fieldSchema
  worklogEnabled.value = !!project.worklogEnabled
  fieldAdmin.value = !!project.adminStatus
  projectType.value = project.type
}
const projectType = ref<number>(PmsProjectType.GENERAL)
const type = ref<number>(PmsWorkItemType.TASK)
const workItemTypeName = computed(() => getDictLabel(DICT_TYPE.PMS_WORK_ITEM_TYPE, type.value))
const title = computed(() => `${formData.value.id ? '编辑' : '新建'}${workItemTypeName.value}`)
const formLoading = ref(false)
const formData = ref<PmsWorkItemSaveReqVO>(getDefaultFormData())
const formRules = computed(() => ({
  name: [{ required: true, message: `${workItemTypeName.value}标题不能为空`, trigger: 'blur' }],
  priority: [{ required: true, message: '优先级不能为空', trigger: 'change' }],
  startTime: [{ validator: validateWorkItemTimeRange, trigger: 'change' }],
  endTime: [{ validator: validateWorkItemTimeRange, trigger: 'change' }],
  defectType:
    type.value === PmsWorkItemType.DEFECT
      ? [{ required: true, message: '缺陷类型不能为空', trigger: 'change' }]
      : []
}))
const formRef = ref<FormInstance>()
const labelManageRef = ref<InstanceType<typeof WorkItemLabelList>>()
const labelSelectRef = ref<InstanceType<typeof WorkItemLabelSelect>>()

/** 打开表单 */
import { uploadFile } from '../../../drive'
const pending = ref<import('element-plus').UploadUserFile[]>([])
const created = ref<number>()
async function open(id?: number, createContext?: WorkItemCreateContext) {
  pending.value = []
  created.value = undefined
  expanded.value = ['extra']
  parentName.value = ''
  creationProject.value = createContext?.projectName || ''
  chooseFields.value = false
  previousEnd.value = undefined
  note.value = ''
  rich.value = false
  formLoading.value = true
  try {
    if (id) {
      // 修改场景通过工作项详情确定项目和事项类型
      const workItem = await getWorkItem(id)
      selections.value = JSON.parse(workItem.taskHandlers || '{}')
      projectId.value = workItem.projectId
      await loadProject(projectId.value)
      previousEnd.value = Number(workItem.endTime) || undefined
      rich.value = !!workItem.description
      type.value = workItem.type
      formData.value = {
        ...workItem,
        fileUrls: workItem.fileUrls ?? [],
        labelIds: workItem.labelIds ?? []
      }
      dialogVisible.value = true
      return
    }
    // 新建场景没有工作项编号，需要由业务入口提供项目和事项类型
    if (!createContext) {
      return
    }
    selections.value = {}
    projectId.value = createContext.projectId
    await loadProject(projectId.value)
    type.value = createContext.type
    resetForm()
    formData.value.iterationId = createContext.iterationId
    formData.value.parentId = createContext.parent?.id
    formData.value.assigneeUserId = createContext.assigneeUserId
    parentName.value = createContext.parent?.name || ''
    dialogVisible.value = true
  } finally {
    formLoading.value = false
  }
}

/** 校验工作项时间范围 */
function validateWorkItemTimeRange(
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

/** 提交表单 */
async function submitForm() {
  formData.value.taskHandlers = JSON.stringify(
    Object.fromEntries(Object.entries(selections.value).filter(([, id]) => !!id))
  )
  // 校验表单
  const valid = await formRef.value?.validate(() => undefined)
  if (!valid) {
    return
  }
  formLoading.value = true
  try {
    if (!rich.value) formData.value.description = plainDescription()
    if (formData.value.parentId) formData.value.childWorkItemNames = []
    // 提交请求
    if (!formData.value.id) {
      if (!created.value) created.value = await createWorkItem(formData.value)
      const failed: typeof pending.value = []
      for (const file of pending.value) {
        if (!file.raw) continue
        try {
          await uploadFile(file.raw, projectId.value, created.value)
        } catch {
          failed.push(file)
        }
      }
      pending.value = failed
      if (failed.length) {
        emit('success')
        message.warning('任务已创建。可移除或重试失败的附件，不会重复创建任务')
        return
      }
      message.success('创建成功')
    } else {
      await updateWorkItem(formData.value)
      message.success('更新成功')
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
  formRef.value?.clearValidate()
}

/** 获得表单默认值 */
function getDefaultFormData(): PmsWorkItemSaveReqVO {
  return {
    projectId: projectId.value,
    type: type.value,
    name: '',
    priority: PmsWorkItemPriority.MEDIUM,
    memberUserIds: [],
    progress: 0,
    defectType: type.value === PmsWorkItemType.DEFECT ? PmsWorkItemDefectType.FUNCTION : undefined,
    fileUrls: [],
    labelIds: [],
    childWorkItemNames: []
  }
}

/** 供父组件打开表单弹窗 */
async function copy(id: number) {
  const task = await getWorkItem(id)
  await open(undefined, {
    projectId: task.projectId,
    projectType: (await getProject(task.projectId)).type,
    type: task.type,
    iterationId: task.iterationId
  })
  const { priority, description, labelIds, defectType, assigneeUserId } = task
  rich.value = !!description
  selections.value = JSON.parse(task.taskHandlers || '{}')
  Object.assign(formData.value, {
    name: task.name,
    priority,
    description,
    labelIds,
    defectType,
    assigneeUserId
  })
}
defineExpose({ open, copy })
</script>

<template>
  <Dialog
    v-model="dialogVisible"
    :title="parentName ? '添加子任务' : creationProject ? title + ' · ' + creationProject : title"
    width="min(740px,94vw)"
  >
    <el-form
      ref="formRef"
      v-loading="formLoading"
      :model="formData"
      :rules="formRules"
      label-position="top"
      class="task-sheet"
    >
      <div v-if="parentName" class="mb-16px text-13px text-gray-500">父任务　{{ parentName }}</div>
      <el-form-item :label="`${workItemTypeName}标题`" prop="name">
        <el-input
          v-model="formData.name"
          maxlength="100"
          :placeholder="`请输入${workItemTypeName}标题`"
        />
      </el-form-item>
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="优先级" prop="priority">
            <el-select v-model="formData.priority" class="!w-100%">
              <el-option
                v-for="option in getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_PRIORITY)"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="负责人" prop="assigneeUserId">
            <ProjectMemberSelect
              v-model="formData.assigneeUserId"
              class="!w-100%"
              :project-id="projectId"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-row :gutter="20">
        <el-col :span="12">
          <el-form-item label="开始时间" prop="startTime">
            <el-date-picker
              v-model="formData.startTime"
              class="!w-100%"
              clearable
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
              clearable
              placeholder="请选择截止时间"
              type="datetime"
              value-format="x"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item v-if="delayed" label="改期原因" required>
        <el-input
          v-model="formData.reason"
          maxlength="500"
          placeholder="请说明延后或取消截止日期的原因"
        />
      </el-form-item>
      <el-form-item label="任务说明">
        <template #label
          ><div class="flex items-center justify-between"
            >任务说明
            <el-button v-if="!rich" link type="primary" @click="editRich"
              >富文本编辑</el-button
            ></div
          ></template
        >
        <Editor v-if="rich" v-model="formData.description" height="180px" />
        <el-input
          v-else
          v-model="note"
          type="textarea"
          :autosize="{ minRows: 2, maxRows: 5 }"
          placeholder="补充工作内容或注意事项（选填）"
        />
      </el-form-item>
      <el-button
        v-if="
          fieldAdmin &&
          selectableFields.length &&
          !chooseFields &&
          !JSON.parse(formData.fieldKeys || '[]').length
        "
        link
        type="primary"
        class="mb-14px"
        @click="chooseFields = true"
        >＋ 添加业务字段</el-button
      >
      <el-form-item v-else-if="fieldAdmin && selectableFields.length" label="适用业务字段">
        <el-select
          placeholder="选择需要填写的业务信息"
          multiple
          :model-value="JSON.parse(formData.fieldKeys || '[]')"
          @update:model-value="formData.fieldKeys = JSON.stringify($event)"
        >
          <el-option
            v-for="f in selectableFields"
            :key="f.id"
            :label="f.name"
            :value="f.id" /></el-select
      ></el-form-item>
      <FieldValues
        v-model="formData.fieldValues"
        :schema="fieldSchema"
        :keys="formData.fieldKeys"
        scope="task"
        :stage="formData.id ? 'edit' : 'create'"
      />

      <el-form-item v-if="!formData.id" label="附件">
        <el-upload
          multiple
          :auto-upload="false"
          v-model:file-list="pending"
          :disabled="formLoading"
        >
          <el-button plain>选择文件</el-button>
          <template #tip
            ><small>{{
              created ? '任务已保存，仅重试下列附件' : '可选，每份最多 20 MiB'
            }}</small></template
          >
        </el-upload>
      </el-form-item>
      <el-form-item
        v-for="state in handlerStates"
        :key="state.flowKey"
        :label="state.name + '处理人'"
      >
        <ProjectMemberSelect
          v-model="selections[state.flowKey]"
          writable-only
          :project-id="projectId"
          :disabled="!!formData.id && !fieldAdmin"
          placeholder="进入该状态时转交给此人"
          clearable
        />
      </el-form-item>
      <el-collapse v-model="expanded">
        <el-collapse-item
          name="extra"
          :title="
            worklogEnabled
              ? '更多设置 · 分类、参与人、子任务与工时'
              : '更多设置 · 分类、参与人与任务关系'
          "
        >
          <el-row :gutter="20">
            <el-col :span="12">
              <el-form-item label="任务分类" prop="iterationId">
                <IterationSelect
                  v-model="formData.iterationId"
                  placeholder="选择任务分类（选填）"
                  class="!w-100%"
                  :project-id="projectId"
                />
              </el-form-item>
            </el-col>
            <el-col :span="12">
              <el-form-item v-if="!parentName" label="父任务" prop="parentId">
                <WorkItemSelect
                  v-model="formData.parentId"
                  class="!w-100%"
                  :exclude-id="formData.id"
                  placeholder="请选择父任务"
                  :project-id="projectId"
                  :type="type"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-row
            v-if="projectType === PmsProjectType.AGILE && type !== PmsWorkItemType.REQUIREMENT"
            :gutter="20"
          >
            <el-col :span="12">
              <el-form-item label="关联需求" prop="relatedRequirementId">
                <WorkItemSelect
                  v-model="formData.relatedRequirementId"
                  class="!w-100%"
                  placeholder="请选择关联需求"
                  :project-id="projectId"
                  :type="PmsWorkItemType.REQUIREMENT"
                />
              </el-form-item>
            </el-col>
            <el-col v-if="type === PmsWorkItemType.DEFECT" :span="12">
              <el-form-item label="缺陷类型" prop="defectType">
                <el-select v-model="formData.defectType" class="!w-100%">
                  <el-option
                    v-for="option in getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_DEFECT_TYPE)"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <el-row v-if="worklogEnabled || formData.id" :gutter="20">
            <el-col v-if="worklogEnabled" :span="12">
              <el-form-item label="预估工时" prop="estimatedHours">
                <el-input-number
                  v-model="formData.estimatedHours"
                  class="!w-100%"
                  :min="0"
                  placeholder="请输入预估工时"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="参与人" prop="memberUserIds">
            <ProjectMemberSelect
              v-model="formData.memberUserIds"
              class="!w-100%"
              multiple
              :project-id="projectId"
            />
          </el-form-item>
          <el-form-item label="标签" prop="labelIds">
            <div class="flex w-100% gap-8px">
              <WorkItemLabelSelect
                ref="labelSelectRef"
                v-model="formData.labelIds"
                class="flex-1"
              />
              <el-button @click="labelManageRef?.open()">标签管理</el-button>
            </div>
          </el-form-item>
          <template v-if="!formData.id">
            <el-form-item v-if="!formData.parentId" label="子任务">
              <div class="flex w-100% flex-col gap-8px">
                <div
                  v-for="(_, index) in formData.childWorkItemNames"
                  :key="index"
                  class="flex items-center gap-8px"
                >
                  <el-input
                    v-model="formData.childWorkItemNames![index]"
                    maxlength="100"
                    placeholder="请输入子任务标题"
                  />
                  <el-button
                    link
                    type="danger"
                    @click="formData.childWorkItemNames?.splice(index, 1)"
                  >
                    删除
                  </el-button>
                </div>
                <el-button class="!w-fit" plain @click="formData.childWorkItemNames?.push('')">
                  <Icon class="mr-4px" icon="ep:plus" />添加子任务
                </el-button>
              </div>
            </el-form-item>
            <el-row v-if="worklogEnabled" :gutter="20">
              <el-col :span="12">
                <el-form-item label="实际投入" prop="actualHours">
                  <el-input-number
                    v-model="formData.actualHours"
                    class="!w-100%"
                    :min="1"
                    placeholder="请输入实际投入工时"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="剩余工时" prop="remainingHours">
                  <el-input-number
                    v-model="formData.remainingHours"
                    class="!w-100%"
                    :min="0"
                    placeholder="请输入剩余工时"
                  />
                </el-form-item>
              </el-col>
            </el-row>
          </template>
        </el-collapse-item>
      </el-collapse>
    </el-form>

    <template #footer>
      <el-button @click="dialogVisible = false">取消</el-button>
      <el-button type="primary" :loading="formLoading" @click="submitForm">{{
        formData.id ? '保存修改' : '创建任务'
      }}</el-button>
    </template>
  </Dialog>

  <!-- 标签管理 -->
  <WorkItemLabelList ref="labelManageRef" @success="labelSelectRef?.getWorkItemLabelList()" />
</template>

<style scoped>
.task-sheet {
  max-height: calc(100dvh - 210px);
  overflow-y: auto;
  overflow-x: hidden;
  padding: 2px 12px;
}
.task-sheet :deep(.el-form-item) {
  margin-bottom: 16px;
}
.task-sheet :deep(.el-form-item__label) {
  margin-bottom: 6px;
}
.task-sheet :deep(.el-col),
.task-sheet :deep(.el-form-item__content) {
  min-width: 0;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}
</style>
