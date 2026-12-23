<!-- 工作台页 -->
<script lang="ts" setup>
import { canEnter } from '../handlers'
import { selectVersion } from '@/views/pms/pm/selectVersion'
import { checkPermi } from '@/utils/permission'
import { useUserStore } from '@/store/modules/user'
import { ElMessageBox } from 'element-plus'
import type { PmsProjectMemberRespVO } from '@/api/pms/pm/project/member'
import type {
  PmsWorkbenchIterationRespVO,
  PmsWorkbenchPageReqVO,
  PmsWorkbenchWorkItemRespVO
} from '@/api/pms/pm/workbench'
import type { PmsWorkItemStatusRespVO } from '@/api/pms/pm/workitem/status'

import { getProjectMemberList } from '@/api/pms/pm/project/member'
import { getWorkbenchIterationPage, getWorkbenchWorkItemPage } from '@/api/pms/pm/workbench'
import { getWorkItem, updateWorkItem, updateWorkItemStatus } from '@/api/pms/pm/workitem'
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
import { DICT_TYPE, PmsWorkItemStatusType, PmsWorkItemType } from '@/utils/constants'
import { getDictLabel, getIntDictOptions } from '@/utils/dict'
import { formatDateTime } from '@/utils/date'
import { IterationSelect } from '@/views/pms/pm/iteration/components'
import { PmsWorkbenchTab } from '@/views/pms/pm/utils'
import { WorkItemDetail } from '@/views/pms/pm/workitem/detail/components'

import StatusDot from '../StatusDot.vue'
import PersonalBoard from './modules/personal-board.vue'
import { getAllPageItems } from '@/utils'
import ProjectSelect from './modules/project-select.vue'
import type { PmsProjectRespVO } from '@/api/pms/pm/project'

defineOptions({ name: 'PmsWorkbench' })

type WorkbenchTab = (typeof PmsWorkbenchTab)[keyof typeof PmsWorkbenchTab]
type QuickUpdateField = 'priority' | 'assigneeUserId' | 'endTime'
type QuickEditField = QuickUpdateField | 'statusId'

import FieldSummary from '../FieldSummary.vue'
import { useStorage } from '@vueuse/core'
const optionalColumns = [
  '优先级',
  '处理人',
  '创建人',
  '截止日期',
  '创建日期',
  '业务字段',
  '所属项目',
  '任务分类'
]
const shown = useStorage<string[]>('pms.personal.task.columns', optionalColumns.slice(0, 5))
const message = useMessage()
const { push } = useRouter()

const view = useStorage<'list' | 'board'>('pms.personal.view', 'list')
const activeTab = ref<WorkbenchTab>(PmsWorkbenchTab.ALL) // 当前事项类型
const scopes = {
  joined: '我参与的',
  review: '待我处理',
  today: '今日到期',
  overdue: '已逾期'
}
const priorityOptions = getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_PRIORITY)
const loading = ref(false)
const workItemList = ref<PmsWorkbenchWorkItemRespVO[]>([])
const iterationList = ref<PmsWorkbenchIterationRespVO[]>([])
const total = ref(0)
const queryParams = reactive<PmsWorkbenchPageReqVO & { pageNo: number; pageSize: number }>({
  scope: 'joined',
  pageNo: 1,
  pageSize: 20,
  projectId: undefined,
  name: undefined,
  status: 0,
  priority: undefined,
  iterationId: undefined,
  endTime: undefined
})
import TaskTitle from '../TaskTitle.vue'
import { useTaskTree } from '../taskTree'
import WorkItemForm from '../workitem/list/components/work-item-form.vue'
const taskForm = ref<InstanceType<typeof WorkItemForm>>()
const {
  rows: treeRows,
  total: treeTotal,
  meta,
  toggle,
  expand
} = useTaskTree(() => workItemList.value, queryParams)
const projects = ref<PmsProjectRespVO[]>()
const projectPicker = ref(false)
const projectKeyword = ref('')
const opening = ref(false)
const createOptions = computed(() =>
  (projects.value || []).filter(
    (p) =>
      p.memberStatus &&
      p.writeStatus &&
      p.status === 1 &&
      (!p.projectState || p.projectState === 'ACTIVE') &&
      (!queryParams.projectId || p.id === queryParams.projectId)
  )
)
const matchingProjects = computed(() =>
  createOptions.value.filter((p) =>
    p.name.toLowerCase().includes(projectKeyword.value.trim().toLowerCase())
  )
)
function createTask() {
  if (opening.value) return
  if (!createOptions.value.length) {
    return message.warning(
      queryParams.projectId ? '当前项目无法新建任务，请切换项目' : '暂无可新建任务的进行中项目'
    )
  }
  if (createOptions.value.length === 1) return openTask(createOptions.value[0])
  projectKeyword.value = ''
  projectPicker.value = true
}
async function openTask(project: PmsProjectRespVO) {
  if (opening.value) return
  projectPicker.value = false
  opening.value = true
  try {
    await taskForm.value?.open(undefined, {
      projectId: project.id,
      projectType: project.type,
      type: PmsWorkItemType.TASK,
      assigneeUserId: currentUser.getUser.id,
      projectName: project.name
    })
  } finally {
    opening.value = false
  }
}
function addChild(parent: PmsWorkbenchWorkItemRespVO) {
  expand(parent.id)
  taskForm.value?.open(undefined, {
    parent,
    projectId: parent.projectId,
    projectType: parent.projectType,
    type: parent.type,
    iterationId: parent.iterationId,
    assigneeUserId:
      parent.assigneeUserId === currentUser.getUser.id ? currentUser.getUser.id : undefined
  })
}
const statusOptionMap = ref<Record<string, PmsWorkItemStatusRespVO[]>>({})
const memberOptionMap = ref<Record<number, PmsProjectMemberRespVO[]>>({})
const quickEditingKey = ref<string>() // 当前行内编辑字段
const workItemDetailRef = ref<InstanceType<typeof WorkItemDetail>>()

/** 获得行内编辑字段键 */
function getQuickEditKey(item: PmsWorkbenchWorkItemRespVO, field: QuickEditField) {
  return `${item.id}-${field}`
}

/** 判断字段是否处于行内编辑状态 */
function isQuickEditing(item: PmsWorkbenchWorkItemRespVO, field: QuickEditField) {
  return quickEditingKey.value === getQuickEditKey(item, field)
}

/** 开始行内编辑 */
async function startQuickEdit(item: PmsWorkbenchWorkItemRespVO, field: QuickEditField) {
  quickEditingKey.value = getQuickEditKey(item, field)
  if (field === 'statusId') {
    await getStatusOptions(item, true)
  } else if (field === 'assigneeUserId') {
    await getMemberOptions(item.projectId, true)
  }
}

/** 取消行内编辑 */
function cancelQuickEdit() {
  quickEditingKey.value = undefined
}

/** 点击当前编辑器外部时退出行内编辑 */
function handleDocumentPointerDown(event: PointerEvent) {
  if (!quickEditingKey.value || !(event.target instanceof Element)) {
    return
  }
  const activeEditor = document.querySelector('.el-table .el-select, .el-table .el-date-editor')
  const isEditorClick = activeEditor?.contains(event.target)
  const isPopupClick = event.target.closest('.el-select-dropdown, .el-picker-panel')
  if (!isEditorClick && !isPopupClick) {
    cancelQuickEdit()
  }
}

/** 加载工作台列表 */
const deadlineScope = computed(
  () => queryParams.scope === 'today' || queryParams.scope === 'overdue'
)
function scopeChanged() {
  if (queryParams.scope === 'review' && ![1, 2].includes(queryParams.status ?? 0))
    queryParams.status = 0
  cancelQuickEdit()
  workItemList.value = []
  handleQuery()
}
function taskParams() {
  if (deadlineScope.value) {
    return { ...queryParams, endTime: undefined, status: undefined, includeCompleted: false }
  }
  const { status = 0, ...rest } = queryParams
  return {
    ...rest,
    status: status > 0 ? status : undefined,
    includeCompleted: status === -1 || status === PmsWorkItemStatusType.COMPLETED
  }
}
let listVersion = 0
async function getWorkbenchItemList() {
  const version = ++listVersion
  loading.value = true
  try {
    const params = { ...taskParams(), type: getWorkItemType() }
    if (activeTab.value === PmsWorkbenchTab.ITERATION) {
      const data = await getWorkbenchIterationPage(params)
      iterationList.value = data.list
      workItemList.value = []
      total.value = data.total
      return
    }
    const items = await getAllPageItems<PmsWorkbenchWorkItemRespVO>((pageNo, pageSize) =>
      getWorkbenchWorkItemPage({ ...params, pageNo, pageSize })
    )
    if (version !== listVersion) return
    if (view.value === 'board') {
      const projects = new Map(items.map((item) => [getWorkItemOptionKey(item), item]))
      const statuses: Record<string, PmsWorkItemStatusRespVO[]> = {}
      await Promise.all(
        Array.from(projects, async ([key, item]) => {
          statuses[key] = await getWorkItemStatusList(item.projectId, item.type)
        })
      )
      if (version !== listVersion) return
      statusOptionMap.value = statuses
    } else statusOptionMap.value = {}
    workItemList.value = items
    iterationList.value = []
    total.value = items.length
  } finally {
    if (version === listVersion) loading.value = false
  }
}

/** 获得当前页签的工作项类型 */
function getWorkItemType() {
  return {
    [PmsWorkbenchTab.REQUIREMENT]: PmsWorkItemType.REQUIREMENT,
    [PmsWorkbenchTab.TASK]: PmsWorkItemType.TASK,
    [PmsWorkbenchTab.DEFECT]: PmsWorkItemType.DEFECT
  }[activeTab.value]
}

/** 刷新列表 */
async function handleRefresh() {
  await getWorkbenchItemList()
}

/** 搜索列表 */
function handleQuery() {
  queryParams.pageNo = 1
  handleRefresh()
}

/** 获得工作项选项缓存键 */
function getWorkItemOptionKey(item: PmsWorkbenchWorkItemRespVO) {
  return `${item.projectId}-${item.type}`
}

/** 获得工作项状态选项 */
function getStatusOptionList(item: PmsWorkbenchWorkItemRespVO) {
  return (
    statusOptionMap.value[getWorkItemOptionKey(item)] || [
      {
        id: item.statusId,
        projectId: item.projectId,
        workItemType: item.type,
        name: item.statusName,
        color: item.statusColor,
        statusType: item.status,
        boardName: '',
        defaultStatus: false,
        sort: 0
      }
    ]
  )
}

/** 获得项目成员选项 */
function getMemberOptionList(item: PmsWorkbenchWorkItemRespVO) {
  if (memberOptionMap.value[item.projectId]) {
    return memberOptionMap.value[item.projectId]
  }
  return item.assigneeUserId
    ? [
        {
          userId: item.assigneeUserId,
          nickname: item.assigneeUserName || `用户 #${item.assigneeUserId}`,
          level: 0,
          creatorStatus: false
        }
      ]
    : []
}

/** 加载工作项状态选项 */
async function getStatusOptions(item: PmsWorkbenchWorkItemRespVO, visible: boolean) {
  const key = getWorkItemOptionKey(item)
  if (!visible || statusOptionMap.value[key]) {
    return
  }
  statusOptionMap.value[key] = await getWorkItemStatusList(item.projectId, item.type)
}

/** 加载项目成员选项 */
async function getMemberOptions(projectId: number, visible: boolean) {
  if (!visible || memberOptionMap.value[projectId]) {
    return
  }
  memberOptionMap.value[projectId] = await getProjectMemberList(projectId)
}

/** 修改工作项状态 */
const savingStatus = ref<number>()
const currentUser = useUserStore()
function statusLock(item: PmsWorkbenchWorkItemRespVO) {
  const handler = item.reviewerId ?? item.assigneeUserId
  const allowed = item.canHandle ?? (handler != null && handler === currentUser.getUser.id)
  return (
    !!item.summaryTask || !item.writeStatus || !checkPermi(['pms:pm:work-item:update']) || !allowed
  )
}
function blocked(row: PmsWorkbenchWorkItemRespVO, option: PmsWorkItemStatusRespVO) {
  return (
    statusLock(row) ||
    !canEnter(row, option, statusOptionMap.value[getWorkItemOptionKey(row)] || [])
  )
}
function switchView() {
  workItemList.value = []
  cancelQuickEdit()
  handleQuery()
}
async function handleStatusChange(item: PmsWorkbenchWorkItemRespVO, next: number) {
  if (savingStatus.value || next === item.statusId) return
  savingStatus.value = item.id
  cancelQuickEdit()
  try {
    const target = statusOptionMap.value[getWorkItemOptionKey(item)]?.find((x) => x.id === next)
    if (!target || blocked(item, target)) return message.warning('当前任务不能转入该状态')
    const reason =
      item.status === 3 && target?.statusType !== 3
        ? (await ElMessageBox.prompt('请填写重开原因', '任务变更', { inputPattern: /\S/ })).value
        : undefined
    await updateWorkItemStatus(
      item.id,
      next,
      item.revision,
      undefined,
      reason,
      await selectVersion(item, target)
    )
    message.success('状态已更新')
  } catch (err) {
    if (err !== 'cancel' && err !== 'close') throw err
  } finally {
    savingStatus.value = undefined
    await handleRefresh()
  }
}

/** 快速修改工作项字段 */
async function handleQuickUpdate(item: PmsWorkbenchWorkItemRespVO, field: QuickUpdateField) {
  cancelQuickEdit()
  try {
    // 查询完整工作项，避免快速修改覆盖未展示字段
    const workItem = await getWorkItem(item.id)
    // 提交请求
    const reason =
      field === 'endTime' &&
      workItem.endTime &&
      (!item.endTime || Number(item.endTime) > Number(workItem.endTime))
        ? (await ElMessageBox.prompt('请填写改期原因', '调整截止日期', { inputPattern: /\S/ }))
            .value
        : undefined
    await updateWorkItem({ ...workItem, [field]: item[field], reason })
    message.success('工作项已更新')
  } finally {
    await handleRefresh()
  }
}

/** 重置搜索条件 */
function handleReset() {
  queryParams.scope = 'joined'
  queryParams.projectId = undefined
  queryParams.name = undefined
  queryParams.status = 0
  queryParams.priority = undefined
  queryParams.iterationId = undefined
  queryParams.endTime = undefined
  handleQuery()
}

/** 查看分类详情 */
async function handleIterationDetail(item: PmsWorkbenchIterationRespVO) {
  await push({
    name: 'PmsIterationDetail',
    params: {
      id: item.id
    }
  })
}

/** 切换项目 */
async function handleProjectChange() {
  queryParams.pageNo = 1
  queryParams.iterationId = undefined
  await handleRefresh()
}

/** 查看工作项详情 */
function handleDetail(item: PmsWorkbenchWorkItemRespVO) {
  workItemDetailRef.value?.open(item.id)
}

/** 初始化 */
onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  handleRefresh()
})

/** 卸载 */
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
})
</script>

<template>
  <!-- 搜索 -->
  <ContentWrap>
    <el-form ref="queryFormRef" :inline="true" :model="queryParams" class="workbench-search">
      <div class="range-row">
        <el-radio-group v-model="queryParams.scope" aria-label="任务范围" @change="scopeChanged">
          <el-radio-button
            v-for="(label, key) in scopes"
            :key="key"
            :value="key"
            :title="
              key === 'joined'
                ? '我负责或作为参与人加入的任务'
                : key === 'today'
                  ? '我负责且今天尚未到期的任务'
                  : key === 'overdue'
                    ? '我负责且已超过截止时间的未完成任务'
                    : label
            "
            >{{ label }}</el-radio-button
          >
        </el-radio-group>
        <div class="flex items-center gap-12px">
          <el-radio-group v-model="view" aria-label="展示方式" @change="switchView">
            <el-radio-button value="list">列表</el-radio-button>
            <el-radio-button value="board">看板</el-radio-button>
          </el-radio-group>
          <el-button
            v-hasPermi="['pms:pm:work-item:create']"
            type="primary"
            :loading="opening"
            :disabled="!projects"
            @click="createTask"
          >
            <Icon icon="ep:plus" class="mr-4px" />新建任务
          </el-button>
        </div>
      </div>
      <el-form-item label="项目" prop="projectId">
        <ProjectSelect
          @loaded="projects = $event"
          v-model="queryParams.projectId"
          @change="handleProjectChange"
        />
      </el-form-item>
      <el-form-item label="任务" prop="name">
        <el-input
          v-model="queryParams.name"
          class="!w-175px"
          clearable
          placeholder="搜索标题或编号"
          @keyup.enter="handleQuery"
        />
      </el-form-item>
      <el-form-item v-if="!deadlineScope" label="状态" prop="status">
        <el-select v-model="queryParams.status" class="!w-175px" @change="handleQuery">
          <el-option v-if="queryParams.scope !== 'review'" label="全部状态" :value="-1" />
          <el-option label="仅未完成" :value="0" />
          <el-option label="未开始" :value="PmsWorkItemStatusType.PENDING" />
          <el-option label="进行中" :value="PmsWorkItemStatusType.PROCESSING" />
          <el-option
            v-if="queryParams.scope !== 'review'"
            label="已完成"
            :value="PmsWorkItemStatusType.COMPLETED"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="优先级" prop="priority">
        <el-select
          v-model="queryParams.priority"
          class="!w-175px"
          clearable
          placeholder="全部优先级"
        >
          <el-option
            v-for="option in priorityOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item v-if="queryParams.projectId" label="分类" prop="iterationId">
        <IterationSelect
          v-model="queryParams.iterationId"
          :project-id="queryParams.projectId"
          clearable
          class="!w-175px"
          placeholder="全部分类"
        />
      </el-form-item>
      <el-form-item v-if="!deadlineScope" label="截止日期" prop="endTime">
        <el-date-picker
          v-model="queryParams.endTime"
          class="!w-245px"
          end-placeholder="结束日期"
          start-placeholder="开始日期"
          type="daterange"
          :default-time="[new Date('1 00:00:00'), new Date('1 23:59:59')]"
          value-format="YYYY-MM-DD HH:mm:ss"
        />
      </el-form-item>
      <el-form-item>
        <el-button @click="handleQuery">
          <Icon class="mr-5px" icon="ep:search" />
          搜索
        </el-button>
        <el-button @click="handleReset">
          <Icon class="mr-5px" icon="ep:refresh" />
          重置
        </el-button>
        <el-popover v-if="view === 'list'" trigger="click" width="220">
          <template #reference><el-button>显示列</el-button></template>
          <el-checkbox-group v-model="shown">
            <el-checkbox v-for="label in optionalColumns" :key="label" :value="label">{{
              label
            }}</el-checkbox>
          </el-checkbox-group>
        </el-popover>
      </el-form-item>
    </el-form>
  </ContentWrap>

  <ContentWrap>
    <div v-if="view === 'board'" v-loading="loading || !!savingStatus">
      <PersonalBoard
        :items="workItemList"
        :statuses="statusOptionMap"
        :busy="loading || !!savingStatus"
        :user="currentUser.getUser.id"
        :lock="statusLock"
        :blocked="blocked"
        @change="handleStatusChange"
        @open="handleDetail"
      />
    </div>
    <!-- 工作项列表 -->
    <el-table
      v-else-if="activeTab !== PmsWorkbenchTab.ITERATION"
      v-loading="loading"
      row-key="id"
      :data="treeRows"
      :empty-text="queryParams.scope === 'joined' ? '暂无我参与的任务' : '暂无符合条件的任务'"
      :show-overflow-tooltip="true"
    >
      <el-table-column fixed="left" label="任务名称" min-width="325">
        <template #default="{ row }">
          <TaskTitle
            :task="row"
            :meta="meta(row)"
            :editable="!!row.writeStatus && checkPermi(['pms:pm:work-item:create'])"
            @toggle="toggle(row.id)"
            @add="addChild(row)"
            @open="handleDetail(row)"
          />
        </template>
      </el-table-column>
      <el-table-column fixed="left" label="状态" width="150">
        <template #default="{ row }">
          <div v-if="statusLock(row)" class="flex items-center gap-6px">
            <StatusDot :color="row.statusColor" :type="row.status" :name="row.statusName" />
            <span class="truncate" :title="row.statusName">{{ row.statusName }}</span>
            <small v-if="row.summaryTask" class="shrink-0 text-[var(--el-text-color-secondary)]"
              >自动汇总</small
            >
          </div>
          <el-select
            v-else
            :aria-label="'修改状态 ' + row.name"
            title="点击修改任务状态"
            class="status-select"
            :model-value="row.statusId"
            :disabled="!!savingStatus"
            :loading="savingStatus === row.id"
            @visible-change="getStatusOptions(row, $event)"
            @change="handleStatusChange(row, $event)"
          >
            <template #prefix
              ><StatusDot :color="row.statusColor" :type="row.status" :name="row.statusName"
            /></template>
            <el-option
              v-for="option in getStatusOptionList(row)"
              :key="option.id"
              :value="option.id"
              :disabled="blocked(row, option)"
              :label="option.name"
              ><StatusDot
                class="mr-8px"
                :color="option.color"
                :type="option.statusType"
                :name="option.name"
              />{{ option.name }}</el-option
            >
          </el-select>
        </template>
      </el-table-column>
      <el-table-column
        v-if="shown.includes('所属项目')"
        label="所属项目"
        prop="projectName"
        min-width="180"
      />
      <el-table-column v-if="shown.includes('任务分类')" label="任务分类" min-width="130">
        <template #default="{ row }">{{ row.iterationName || '未分类' }}</template>
      </el-table-column>
      <el-table-column v-if="shown.includes('业务字段')" label="业务字段" min-width="240">
        <template #default="{ row }">
          <FieldSummary
            scope="task"
            :schema="row.businessSchema"
            :keys="row.businessKeys"
            :values="row.businessValues"
          />
        </template>
      </el-table-column>
      <el-table-column v-if="shown.includes('优先级')" align="center" label="优先级" width="92">
        <template #default="scope">
          <el-select
            v-if="isQuickEditing(scope.row, 'priority')"
            v-model="scope.row.priority"
            @blur="cancelQuickEdit"
            @change="handleQuickUpdate(scope.row, 'priority')"
            @keyup.esc.stop="cancelQuickEdit"
          >
            <el-option
              v-for="option in priorityOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-button
            v-else-if="scope.row.writeStatus"
            link
            @click="startQuickEdit(scope.row, 'priority')"
          >
            {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, scope.row.priority) }}
          </el-button>
          <span v-else>
            {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, scope.row.priority) }}
          </span>
        </template>
      </el-table-column>
      <el-table-column v-if="shown.includes('处理人')" label="处理人" min-width="115">
        <template #default="scope">
          <span
            v-if="scope.row.reviewerId && scope.row.reviewerId !== scope.row.assigneeUserId"
            :title="'任务负责人：' + (scope.row.assigneeUserName || '未分配')"
          >
            <Icon icon="ep:right" class="mr-4px text-[var(--el-color-warning)]" />{{
              scope.row.handlerName || '已转交'
            }}
          </span>
          <el-select
            v-else-if="isQuickEditing(scope.row, 'assigneeUserId')"
            v-model="scope.row.assigneeUserId"
            clearable
            filterable
            @blur="cancelQuickEdit"
            @visible-change="getMemberOptions(scope.row.projectId, $event)"
            @change="handleQuickUpdate(scope.row, 'assigneeUserId')"
            @keyup.esc.stop="cancelQuickEdit"
          >
            <el-option
              v-for="member in getMemberOptionList(scope.row)"
              :key="member.userId"
              :label="member.nickname"
              :value="member.userId"
            />
          </el-select>
          <el-button
            v-else-if="scope.row.writeStatus"
            link
            @click="startQuickEdit(scope.row, 'assigneeUserId')"
          >
            {{ scope.row.assigneeUserName || '未分配' }}
          </el-button>
          <span v-else>{{ scope.row.assigneeUserName }}</span>
        </template>
      </el-table-column>
      <el-table-column
        v-if="shown.includes('创建人')"
        label="创建人"
        min-width="120"
        prop="creatorUserName"
      />

      <el-table-column
        v-if="shown.includes('截止日期')"
        align="center"
        label="截止日期"
        width="190"
      >
        <template #default="scope">
          <el-date-picker
            v-if="isQuickEditing(scope.row, 'endTime')"
            v-model="scope.row.endTime"
            class="!w-170px"
            clearable
            placeholder="截止日期"
            type="datetime"
            value-format="x"
            @blur="cancelQuickEdit"
            @change="handleQuickUpdate(scope.row, 'endTime')"
            @keyup.esc.stop="cancelQuickEdit"
          />
          <el-button
            v-else-if="scope.row.writeStatus"
            link
            @click="startQuickEdit(scope.row, 'endTime')"
          >
            {{ formatDateTime(scope.row.endTime) || '未设置' }}
          </el-button>
          <span v-else>{{ formatDateTime(scope.row.endTime) }}</span>
        </template>
      </el-table-column>
      <el-table-column
        v-if="shown.includes('创建日期')"
        align="center"
        label="创建日期"
        width="180"
      >
        <template #default="scope">{{ formatDateTime(scope.row.createTime) }}</template>
      </el-table-column>
    </el-table>

    <!-- 分类列表 -->
    <el-table v-else v-loading="loading" :data="iterationList" :show-overflow-tooltip="true">
      <el-table-column align="center" label="ID" width="100" prop="id" />
      <el-table-column label="标题" min-width="260">
        <template #default="scope">
          <el-button link type="primary" @click="handleIterationDetail(scope.row)">
            {{ scope.row.name }}
          </el-button>
        </template>
      </el-table-column>
      <el-table-column align="center" label="状态" width="120">
        <template #default="scope">
          {{ getDictLabel(DICT_TYPE.PMS_ITERATION_STATUS, scope.row.status) }}
        </template>
      </el-table-column>
      <el-table-column label="所属项目" min-width="180" prop="projectName" />
      <el-table-column align="center" label="开始日期" width="180">
        <template #default="scope">{{ formatDateTime(scope.row.startTime) }}</template>
      </el-table-column>
      <el-table-column align="center" label="截止日期" width="180">
        <template #default="scope">{{ formatDateTime(scope.row.endTime) }}</template>
      </el-table-column>
    </el-table>

    <!-- 分页 -->
    <Pagination
      v-if="view === 'list'"
      v-model:limit="queryParams.pageSize"
      v-model:page="queryParams.pageNo"
      :total="activeTab === PmsWorkbenchTab.ITERATION ? total : treeTotal"
      @pagination="activeTab === PmsWorkbenchTab.ITERATION && getWorkbenchItemList()"
    />
  </ContentWrap>

  <el-dialog
    v-model="projectPicker"
    title="新建任务 · 选择项目"
    width="min(440px, 92vw)"
    append-to-body
  >
    <el-input
      v-if="createOptions.length > 5"
      v-model="projectKeyword"
      placeholder="搜索项目名称"
      clearable
      class="mb-10px"
    />
    <el-scrollbar max-height="340px">
      <button
        type="button"
        class="project-choice"
        v-for="project in matchingProjects"
        :key="project.id"
        @click="openTask(project)"
      >
        <span>{{ project.name }}</span
        ><Icon icon="ep:arrow-right" />
      </button>
      <el-empty v-if="!matchingProjects.length" description="未找到匹配的项目" :image-size="55" />
    </el-scrollbar>
  </el-dialog>
  <WorkItemForm ref="taskForm" @success="handleRefresh" />
  <!-- 工作项详情 -->
  <WorkItemDetail ref="workItemDetailRef" @success="handleRefresh" />
</template>

<style scoped src="../status-select.css"></style>
<style scoped>
.project-choice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  text-align: left;
  color: var(--el-text-color-primary);
  cursor: pointer;
}
.project-choice:hover,
.project-choice:focus-visible {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.range-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  margin-bottom: 16px;
  gap: 12px;
}
.workbench-search {
  margin-bottom: -12px;
}
.workbench-search :deep(.el-form-item) {
  margin: 0 16px 12px 0;
}
.workbench-search :deep(.el-form-item__label) {
  padding-right: 8px;
}
</style>
