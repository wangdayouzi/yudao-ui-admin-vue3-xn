<script lang="ts" setup>
import { useUserStore } from '@/store/modules/user'
const me = useUserStore().getUser.id
import { handlerLabel } from '../../../handlers'
import { selectVersion } from '@/views/pms/pm/selectVersion'
import FieldSummary from '../../../FieldSummary.vue'
import ProjectFiles from '../../../project/detail/modules/project-files.vue'
import { ElMessageBox } from 'element-plus'
const worklogEnabled = ref(false)
const admin = ref(false)
import type { PmsWorkItemRespVO } from '@/api/pms/pm/workitem'

import { getProject } from '@/api/pms/pm/project'
import {
  archiveWorkItem,
  getWorkItem,
  recycleWorkItem,
  updateWorkItem,
  updateWorkItemStatus
} from '@/api/pms/pm/workitem'
import {
  DICT_TYPE,
  PmsProjectStatus,
  PmsProjectType,
  PmsWorkItemLifecycleStatus,
  PmsWorkItemType
} from '@/utils/constants'
import { getDictLabel, getIntDictOptions } from '@/utils/dict'
import request from '@/config/axios'
import { drive } from '../../../drive'
import { formatDateTime } from '@/utils/date'
import { checkPermi } from '@/utils/permission'
import { formatWorkHours, getWorkItemStatusTagType } from '@/views/pms/pm/utils'

import { IterationSelect } from '../../../iteration/components'
import { ProjectMemberSelect } from '../../../project/components'
import { WorkItemSelect } from '../../components'
import WorkItemForm from '../../list/components/work-item-form.vue'
import { WorkItemStatusSelect } from '../../status/components'
import { WorkItemWorkLogList } from '../../worklog/components'
import WorkItemActivity from './work-item-activity.vue'
import WorkItemComment from './work-item-comment.vue'
import WorkItemSubtaskList from './work-item-subtask-list.vue'

defineOptions({ name: 'PmsWorkItemDetail' })
const emit = defineEmits<{ success: [] }>()

type InlineEditField =
  | 'statusId'
  | 'assigneeUserId'
  | 'priority'
  | 'iterationId'
  | 'relatedRequirementId'
  | 'progress'
  | 'estimatedHours'
  | 'startTime'
  | 'endTime'

const message = useMessage()

const drawerVisible = ref(false)
const loading = ref(false)
const editable = ref(false)
const fieldSchema = ref<string>()
const projectType = ref<number>(PmsProjectType.GENERAL)
const workItem = ref<PmsWorkItemRespVO>()
const activeTab = ref('comment')
const filePanel = ref<InstanceType<typeof ProjectFiles>>()
const attachmentAllowed = ref(false)
const attachmentCount = ref(0)
async function pickAttachment() {
  activeTab.value = 'files'
  await nextTick()
  filePanel.value?.pick()
}
const expandedPanels = ref(['basic'])
const workItemFormRef = ref<InstanceType<typeof WorkItemForm>>()
const workItemActivityRef = ref<InstanceType<typeof WorkItemActivity>>()
const workItemTypeName = computed(() =>
  getDictLabel(DICT_TYPE.PMS_WORK_ITEM_TYPE, workItem.value?.type || 0)
)
const canMove = computed(
  () =>
    !!workItem.value &&
    !workItem.value.summaryTask &&
    canUpdate.value &&
    (admin.value || me === (workItem.value.reviewerId || workItem.value.assigneeUserId))
)
const canUpdate = computed(() => editable.value && checkPermi(['pms:pm:work-item:update'])) // 可编辑且有更新权限时允许更新工作项
const inlineEditingField = ref<InlineEditField>()

/** 打开工作项详情 */
async function open(id: number) {
  drawerVisible.value = true
  activeTab.value = 'comment'
  inlineEditingField.value = undefined
  await loadWorkItem(id)
}

/** 开始编辑工作项属性 */
function startInlineEditing(field: InlineEditField) {
  if (canUpdate.value) {
    inlineEditingField.value = field
  }
}

/** 结束编辑工作项属性 */
function cancelInlineEditing() {
  inlineEditingField.value = undefined
}

/** 判断工作项属性是否处于编辑状态 */
function isInlineEditing(field: InlineEditField) {
  return inlineEditingField.value === field
}

/** 加载工作项详情 */
async function loadWorkItem(id: number) {
  loading.value = true
  try {
    const currentWorkItem = await getWorkItem(id)
    const project = await getProject(currentWorkItem.projectId)
    workItem.value = currentWorkItem
    attachmentAllowed.value = false
    attachmentCount.value = 0
    request
      .get({ url: drive + 'list', params: { projectId: currentWorkItem.projectId, itemId: id } })
      .then((data) => {
        if (workItem.value?.id === id) {
          attachmentCount.value = data.total
          attachmentAllowed.value = data.writer && data.uploadAllowed
        }
      })
      .catch(() => {})
    fieldSchema.value = project.fieldSchema
    worklogEnabled.value = !!project.worklogEnabled
    admin.value = !!project.adminStatus
    projectType.value = project.type
    editable.value = Boolean(
      project.projectState === 'ACTIVE' &&
      project.writeStatus &&
      project.status === PmsProjectStatus.ACTIVE &&
      currentWorkItem.lifecycleStatus === PmsWorkItemLifecycleStatus.ACTIVE
    )
  } finally {
    loading.value = false
  }
}

/** 编辑工作项 */
function handleEdit() {
  if (workItem.value?.id) {
    workItemFormRef.value?.open(workItem.value.id)
  }
}

/** 快速切换工作项状态 */
async function handleQuickStatusChange(statusId: number) {
  if (!workItem.value?.id) {
    return
  }
  cancelInlineEditing()
  const current = workItem.value
  const options = await import('@/api/pms/pm/workitem/status').then((api) =>
    api.getWorkItemStatusList(current.projectId, current.type)
  )
  const needReason =
    current.status === 3 && options.find((x) => x.id === statusId)?.statusType !== 3
  const reason = needReason
    ? (await ElMessageBox.prompt('请输入重开原因', '任务变更', { inputPattern: /\S/ })).value
    : undefined
  await updateWorkItemStatus(
    current.id!,
    statusId,
    current.revision,
    undefined,
    reason,
    await selectVersion(
      current,
      options.find((x) => x.id === statusId)
    )
  )
  await loadWorkItem(workItem.value.id)
  message.success('状态已更新')
  workItemActivityRef.value?.getWorkItemActivityList()
  emit('success')
}

/** 就地保存工作项属性 */
async function saveInlineWorkItem() {
  if (!workItem.value?.id) {
    return
  }
  cancelInlineEditing()
  try {
    await updateWorkItem(workItem.value)
    await loadWorkItem(workItem.value.id)
    workItemActivityRef.value?.getWorkItemActivityList()
    message.success('工作项已更新')
    emit('success')
  } catch {
    await loadWorkItem(workItem.value.id)
  }
}

/** 处理扩展信息变化 */
function handleExtensionChanged() {
  workItemActivityRef.value?.getWorkItemActivityList()
  emit('success')
}

/** 处理工作项编辑成功 */
async function handleFormSuccess() {
  if (!workItem.value?.id) {
    return
  }
  await loadWorkItem(workItem.value.id)
  emit('success')
}

/** 处理更多操作 */
function handleMoreCommand(command: 'edit' | 'archive' | 'recycle') {
  if (command === 'edit') {
    handleEdit()
    return
  }
  if (command === 'archive') {
    handleArchive()
    return
  }
  handleRecycle()
}

/** 归档工作项 */
async function handleArchive() {
  if (!workItem.value?.id) {
    return
  }
  try {
    if (workItem.value.status !== 3) {
      const { value } = await ElMessageBox.prompt(
        '取消后移入归档，不再催办，可从归档恢复。',
        '取消任务',
        {
          inputPlaceholder: '请填写取消原因',
          inputType: 'textarea',
          inputValidator: (v) => (!!v?.trim() && v.length <= 500) || '请填写 1 至 500 字的原因'
        }
      )
      await archiveWorkItem(workItem.value.id!, value.trim())
      message.success('任务已取消')
    } else {
      await message.confirm(`确认归档“${workItem.value.name}”吗？`)
      await archiveWorkItem(workItem.value.id!)
      message.success('归档成功')
    }
    drawerVisible.value = false
    emit('success')
  } catch {}
}

/** 将工作项移入回收站 */
async function handleRecycle() {
  if (!workItem.value?.id) {
    return
  }
  try {
    await message.delConfirm(
      `确认将${workItemTypeName.value}“${workItem.value.name}”移入回收站吗？`
    )
    await recycleWorkItem(workItem.value.id)
    message.success('已移入回收站')
    drawerVisible.value = false
    emit('success')
  } catch {}
}

/** 供父组件打开详情抽屉 */
defineExpose({ open })
</script>

<template>
  <el-drawer
    v-model="drawerVisible"
    body-class="!p-0 !overflow-hidden"
    destroy-on-close
    size="76%"
    :with-header="false"
  >
    <div v-loading="loading" class="flex h-full min-w-900px flex-col bg-[var(--el-bg-color)]">
      <!-- 工作项标题与操作 -->
      <header class="flex shrink-0 items-start justify-between gap-24px px-28px py-20px">
        <div class="min-w-0 flex-1">
          <div class="mb-4px text-12px text-[var(--el-text-color-secondary)]">
            创建于 {{ formatDateTime(workItem?.createTime) }}
          </div>
          <div class="flex min-w-0 items-center gap-10px">
            <Icon class="shrink-0 text-[var(--el-color-primary)]" icon="ep:list" :size="22" />
            <h2 class="m-0 truncate text-22px font-600 leading-32px">
              #{{ workItem?.serialNumber }} {{ workItem?.name }}
            </h2>
          </div>
          <div v-if="workItem" class="mt-12px flex flex-wrap items-center gap-12px">
            <span v-if="workItem.cancelReason">已取消 · {{ workItem.cancelReason }}</span>
            <strong>{{
              workItem.summaryTask ? '自动汇总' : canMove ? '修改状态' : '任务状态'
            }}</strong>
            <WorkItemStatusSelect
              v-if="canMove"
              :task="workItem"
              :model-value="workItem.statusId"
              class="!w-148px"
              :project-id="workItem.projectId"
              :work-item-type="workItem.type"
              @change="handleQuickStatusChange"
            />
            <el-tag v-else :type="getWorkItemStatusTagType(workItem.status)">{{
              workItem.statusName
            }}</el-tag>
            <el-tag v-if="handlerLabel(workItem)" type="warning">{{
              handlerLabel(workItem)
            }}</el-tag>
            <span>负责人 {{ workItem.assigneeUserName || '未分配' }}</span>
            <span>截止 {{ workItem.endTime ? formatDateTime(workItem.endTime) : '未设置' }}</span>
          </div>
          <div class="mt-10px flex flex-wrap items-center gap-8px">
            <el-tag
              v-for="label in workItem?.labels || []"
              :key="label.id"
              :color="label.color"
              effect="dark"
              size="small"
            >
              {{ label.name }}
            </el-tag>
            <el-tooltip
              v-for="name in workItem?.memberUserNames || []"
              :key="name"
              :content="name"
              placement="top"
            >
              <el-avatar :size="26">{{ name.slice(0, 1) }}</el-avatar>
            </el-tooltip>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-8px">
          <el-dropdown v-if="editable" trigger="click" @command="handleMoreCommand">
            <el-button aria-label="更多操作"><Icon icon="ep:more-filled" /></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="edit">编辑</el-dropdown-item>
                <el-dropdown-item
                  v-if="admin && canUpdate && !workItem?.summaryTask"
                  command="archive"
                  >{{ workItem?.status === 3 ? '归档' : '取消任务' }}</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="admin && canUpdate && !workItem?.summaryTask && workItem?.status === 3"
                  command="recycle"
                  divided
                >
                  移入回收站
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button aria-label="关闭" circle @click="drawerVisible = false">
            <Icon icon="ep:close" />
          </el-button>
        </div>
      </header>

      <div
        class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] border-t border-solid border-[var(--el-border-color-lighter)]"
      >
        <!-- 工作项内容与协作信息 -->
        <div class="min-w-0 overflow-y-auto px-32px py-24px">
          <section class="mb-28px">
            <div v-if="editable" class="mb-18px flex items-center gap-8px">
              <el-button v-if="editable" link type="primary" @click="handleEdit">
                <Icon class="mr-4px" icon="ep:edit" />编辑描述
              </el-button>
              <el-button v-if="attachmentAllowed" link type="primary" @click="pickAttachment">
                <Icon class="mr-4px" icon="ep:paperclip" />上传附件
              </el-button>
            </div>
            <h3 class="mb-12px mt-0 text-16px font-600">{{ workItemTypeName }}描述</h3>
            <div
              v-if="workItem?.description"
              v-dompurify-html="workItem.description"
              class="min-h-48px break-words text-14px leading-24px [&_img]:max-w-full [&_p]:my-8px"
            ></div>
            <div v-else class="py-8px text-13px text-[var(--el-text-color-secondary)]">
              暂无描述
            </div>
          </section>

          <el-button v-if="attachmentCount" link type="primary" @click="activeTab = 'files'"
            >查看附件（{{ attachmentCount }}）</el-button
          >
          <!-- 评论、活动和扩展信息使用页签收敛，避免多个大表格纵向堆叠 -->
          <section v-if="workItem?.id">
            <h3 class="mb-8px mt-0 text-16px font-600">活动日志</h3>
            <el-tabs v-model="activeTab">
              <el-tab-pane label="评论" name="comment">
                <WorkItemComment
                  :project-id="workItem.projectId"
                  :editable="editable"
                  :show-title="false"
                  :work-item-id="workItem.id"
                  @changed="workItemActivityRef?.getWorkItemActivityList()"
                />
              </el-tab-pane>
              <el-tab-pane label="活动" name="activity">
                <WorkItemActivity
                  ref="workItemActivityRef"
                  :show-title="false"
                  :work-item-id="workItem.id"
                />
              </el-tab-pane>
              <el-tab-pane v-if="!workItem.parentId" label="子任务" name="subtask">
                <WorkItemSubtaskList
                  :admin="admin"
                  :editable="editable"
                  :parent-work-item="workItem"
                  :show-title="false"
                  @changed="handleExtensionChanged"
                />
              </el-tab-pane>
              <el-tab-pane label="文件" name="files" lazy>
                <FieldSummary
                  :schema="fieldSchema"
                  scope="task"
                  :keys="workItem.fieldKeys"
                  :values="workItem.fieldValues"
                />
                <ProjectFiles
                  ref="filePanel"
                  @loaded="attachmentCount = $event"
                  v-if="workItem && activeTab === 'files'"
                  :key="workItem.id"
                  :project-id="workItem.projectId"
                  :item-id="workItem.id"
                  :editable="editable"
                  :admin="admin"
                />
              </el-tab-pane>
              <el-tab-pane v-if="worklogEnabled" label="工时记录" name="worklog">
                <WorkItemWorkLogList
                  :editable="editable"
                  :show-title="false"
                  :work-item-id="workItem.id"
                  @changed="handleExtensionChanged"
                />
              </el-tab-pane>
            </el-tabs>
          </section>
        </div>

        <!-- 工作项属性 -->
        <aside
          class="overflow-y-auto border-l border-solid border-[var(--el-border-color-lighter)] bg-[var(--el-bg-color)] p-20px"
        >
          <el-collapse v-model="expandedPanels">
            <el-collapse-item name="basic" title="基础信息">
              <div class="flex flex-col gap-2px">
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">负责人</span>
                  <ProjectMemberSelect
                    v-if="workItem && canUpdate && isInlineEditing('assigneeUserId')"
                    v-model="workItem.assigneeUserId"
                    class="!w-100%"
                    clearable
                    :project-id="workItem.projectId"
                    @update:model-value="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('assigneeUserId')"
                  >
                    {{ workItem.assigneeUserName || '未分配' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ workItem?.assigneeUserName || '未分配' }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">优先级</span>
                  <el-select
                    v-if="workItem && canUpdate && isInlineEditing('priority')"
                    v-model="workItem.priority"
                    class="!w-100%"
                    @change="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  >
                    <el-option
                      v-for="option in getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_PRIORITY)"
                      :key="option.value"
                      :label="option.label"
                      :value="option.value"
                    />
                  </el-select>
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('priority')"
                  >
                    {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, workItem?.priority) }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, workItem?.priority) }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">任务分类</span>
                  <IterationSelect
                    v-if="workItem && canUpdate && isInlineEditing('iterationId')"
                    v-model="workItem.iterationId"
                    class="!w-100%"
                    :project-id="workItem.projectId"
                    @update:model-value="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('iterationId')"
                  >
                    {{ workItem?.iterationName || '未分类' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ workItem?.iterationName || '未分类' }}
                  </strong>
                </div>
                <div
                  v-if="
                    projectType === PmsProjectType.AGILE &&
                    workItem?.type !== PmsWorkItemType.REQUIREMENT
                  "
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">关联需求</span>
                  <WorkItemSelect
                    v-if="workItem && canUpdate && isInlineEditing('relatedRequirementId')"
                    v-model="workItem.relatedRequirementId"
                    class="!w-100%"
                    clearable
                    placeholder="请选择关联需求"
                    :project-id="workItem.projectId"
                    :type="PmsWorkItemType.REQUIREMENT"
                    @update:model-value="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('relatedRequirementId')"
                  >
                    {{ workItem?.relatedRequirementName || '未关联' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ workItem?.relatedRequirementName || '未关联' }}
                  </strong>
                </div>
                <div
                  v-if="workItem?.type === PmsWorkItemType.DEFECT"
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">缺陷类型</span>
                  <strong class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]">
                    {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_DEFECT_TYPE, workItem.defectType) }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">预估工时</span>
                  <el-input-number
                    v-if="workItem && canUpdate && isInlineEditing('estimatedHours')"
                    v-model="workItem.estimatedHours"
                    class="!w-100%"
                    :min="0"
                    @change="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('estimatedHours')"
                  >
                    {{ formatWorkHours(workItem?.estimatedHours) || '未设置' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ formatWorkHours(workItem?.estimatedHours) }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">开始时间</span>
                  <el-date-picker
                    v-if="workItem && canUpdate && isInlineEditing('startTime')"
                    v-model="workItem.startTime"
                    class="!w-100%"
                    clearable
                    placeholder="请选择开始时间"
                    type="datetime"
                    value-format="x"
                    @change="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('startTime')"
                  >
                    {{ formatDateTime(workItem?.startTime) || '未设置' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ formatDateTime(workItem?.startTime) }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">截止时间</span>
                  <el-date-picker
                    v-if="workItem && canUpdate && isInlineEditing('endTime')"
                    v-model="workItem.endTime"
                    class="!w-100%"
                    clearable
                    placeholder="请选择截止时间"
                    type="datetime"
                    value-format="x"
                    @change="saveInlineWorkItem"
                    @blur="cancelInlineEditing"
                    @keyup.esc.stop="cancelInlineEditing"
                  />
                  <el-button
                    v-else-if="workItem && canUpdate"
                    class="min-w-0 !justify-start !px-0 font-500"
                    link
                    @click="startInlineEditing('endTime')"
                  >
                    {{ formatDateTime(workItem?.endTime) || '未设置' }}
                  </el-button>
                  <strong
                    v-else
                    class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]"
                  >
                    {{ formatDateTime(workItem?.endTime) }}
                  </strong>
                </div>
                <div
                  class="grid min-h-42px grid-cols-[86px_minmax(0,1fr)] items-center gap-12px text-13px"
                >
                  <span class="text-[var(--el-text-color-secondary)]">创建时间</span>
                  <strong class="min-w-0 truncate font-500 text-[var(--el-text-color-regular)]">
                    {{ formatDateTime(workItem?.createTime) }}
                  </strong>
                </div>
              </div>
            </el-collapse-item>
          </el-collapse>
        </aside>
      </div>
    </div>
  </el-drawer>

  <!-- 表单弹窗 -->
  <WorkItemForm ref="workItemFormRef" @success="handleFormSuccess" />
</template>
