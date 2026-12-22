<!-- 工作台页 -->
<script lang="ts" setup>
import { checkPermi } from '@/utils/permission'
import { useUserStore } from '@/store/modules/user'
import { ElMessageBox } from 'element-plus'
import type { PmsProjectMemberRespVO } from '@/api/pms/pm/project/member'
import type {
  PmsWorkbenchCountRespVO,
  PmsWorkbenchIterationRespVO,
  PmsWorkbenchPageReqVO,
  PmsWorkbenchWorkItemRespVO
} from '@/api/pms/pm/workbench'
import type { PmsWorkItemStatusRespVO } from '@/api/pms/pm/workitem/status'

import { getProjectMemberList } from '@/api/pms/pm/project/member'
import {
  getWorkbenchCount,
  getWorkbenchIterationPage,
  getWorkbenchWorkItemPage
} from '@/api/pms/pm/workbench'
import { getWorkItem, updateWorkItem, updateWorkItemStatus } from '@/api/pms/pm/workitem'
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
import { DICT_TYPE, PmsWorkItemStatusType, PmsWorkItemType } from '@/utils/constants'
import { getDictLabel, getIntDictOptions } from '@/utils/dict'
import { formatDateTime } from '@/utils/date'
import { IterationSelect } from '@/views/pms/pm/iteration/components'
import { PmsWorkbenchTab } from '@/views/pms/pm/utils'
import { WorkItemDetail } from '@/views/pms/pm/workitem/detail/components'

import ProjectSelect from './modules/project-select.vue'

defineOptions({ name: 'PmsWorkbench' })

type WorkbenchTab = (typeof PmsWorkbenchTab)[keyof typeof PmsWorkbenchTab]
type QuickUpdateField = 'priority' | 'assigneeUserId' | 'endTime'
type QuickEditField = QuickUpdateField | 'statusId'

const message = useMessage()
const { push } = useRouter()

const activeTab = ref<WorkbenchTab>(PmsWorkbenchTab.ALL) // 当前事项类型
const scopes = { assigned: '我负责的', joined: '我参与的', created: '我创建的', review: '待我验收' }
const priorityOptions = getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_PRIORITY)
const countData = ref<PmsWorkbenchCountRespVO>({
  requirementCount: 0,
  taskCount: 0,
  defectCount: 0,
  iterationCount: 0
}) // 各事项数量
const displayCountData = computed(() => ({
  ...countData.value,
  allCount:
    countData.value.requirementCount + countData.value.taskCount + countData.value.defectCount
})) // “全部”页签只展示工作项，不包含独立的迭代页签
const loading = ref(false)
const workItemList = ref<PmsWorkbenchWorkItemRespVO[]>([])
const iterationList = ref<PmsWorkbenchIterationRespVO[]>([])
const total = ref(0)
const queryParams = reactive<PmsWorkbenchPageReqVO>({
  scope: 'assigned',
  pageNo: 1,
  pageSize: 20,
  projectId: undefined,
  name: undefined,
  status: undefined,
  priority: undefined,
  iterationId: undefined,
  endTime: undefined
})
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
let listVersion = 0
async function getWorkbenchItemList() {
  const version = ++listVersion
  loading.value = true
  try {
    const params = { ...queryParams, type: getWorkItemType() }
    if (activeTab.value === PmsWorkbenchTab.ITERATION) {
      const data = await getWorkbenchIterationPage(params)
      iterationList.value = data.list
      workItemList.value = []
      total.value = data.total
      return
    }
    const data = await getWorkbenchWorkItemPage(params)
    if (version !== listVersion) return
    workItemList.value = data.list
    iterationList.value = []
    total.value = data.total
  } finally {
    if (version === listVersion) loading.value = false
  }
}

/** 加载各页签数量 */
async function getCount() {
  const params = { ...queryParams }
  const counts = await getWorkbenchCount(params)
  if (params.scope === queryParams.scope) countData.value = counts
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
  await Promise.all([getCount(), getWorkbenchItemList()])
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
  if (!item.writeStatus || !checkPermi(['pms:pm:work-item:update'])) return '只读'
  if (item.submittedBy && item.reviewerId !== currentUser.getUser.id) return '等待验收人处理'
  return ''
}
async function handleStatusChange(item: PmsWorkbenchWorkItemRespVO, next: number) {
  if (savingStatus.value || next === item.statusId) return
  savingStatus.value = item.id
  cancelQuickEdit()
  try {
    const target = statusOptionMap.value[getWorkItemOptionKey(item)]?.find((x) => x.id === next)
    const reason =
      (item.submittedBy || item.status === 3) && target?.statusType !== 3
        ? (await ElMessageBox.prompt('请填写退回或重开原因', '任务变更', { inputPattern: /\S/ }))
            .value
        : undefined
    await updateWorkItemStatus(item.id, next, item.revision, undefined, reason)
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
  queryParams.name = undefined
  queryParams.status = undefined
  queryParams.priority = undefined
  queryParams.iterationId = undefined
  queryParams.endTime = undefined
  handleQuery()
}

/** 查看迭代详情 */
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

/** 切换页签 */
function handleTabChange() {
  queryParams.pageNo = 1
  handleRefresh()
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
    <el-form
      ref="queryFormRef"
      :inline="true"
      :model="queryParams"
      class="-mb-15px"
      label-width="68px"
    >
      <el-form-item label="项目" prop="projectId">
        <ProjectSelect v-model="queryParams.projectId" @change="handleProjectChange" />
      </el-form-item>
      <el-form-item label="任务" prop="name">
        <el-input
          v-model="queryParams.name"
          class="!w-240px"
          clearable
          placeholder="搜索标题或编号"
          @keyup.enter="handleQuery"
        />
      </el-form-item>
      <el-form-item label="状态" prop="status">
        <el-select v-model="queryParams.status" class="!w-240px" clearable placeholder="全部状态">
          <el-option label="未开始" :value="PmsWorkItemStatusType.PENDING" />
          <el-option label="进行中" :value="PmsWorkItemStatusType.PROCESSING" />
          <el-option label="已完成" :value="PmsWorkItemStatusType.COMPLETED" />
        </el-select>
      </el-form-item>
      <el-form-item label="优先级" prop="priority">
        <el-select
          v-model="queryParams.priority"
          class="!w-240px"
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
      <el-form-item v-if="queryParams.projectId" label="阶段" prop="iterationId">
        <IterationSelect
          v-model="queryParams.iterationId"
          :project-id="queryParams.projectId"
          clearable
          class="!w-240px"
          placeholder="全部迭代"
        />
      </el-form-item>
      <el-form-item label="截止日期" prop="endTime">
        <el-date-picker
          v-model="queryParams.endTime"
          class="!w-240px"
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
      </el-form-item>
    </el-form>
  </ContentWrap>

  <ContentWrap>
    <el-tabs
      v-model="queryParams.scope"
      class="workbench-tabs -mt-8px"
      @tab-change="handleTabChange"
    >
      <el-tab-pane v-for="(label, key) in scopes" :key="key" :name="key">
        <template #label
          >{{ label
          }}{{
            queryParams.scope === key && displayCountData.allCount
              ? ' (' + displayCountData.allCount + ')'
              : ''
          }}</template
        >
      </el-tab-pane>
    </el-tabs>

    <!-- 工作项列表 -->
    <el-table
      v-if="activeTab !== PmsWorkbenchTab.ITERATION"
      v-loading="loading"
      :data="workItemList"
      :show-overflow-tooltip="true"
    >
      <el-table-column fixed="left" label="任务 / 所属项目" min-width="235">
        <template #default="{ row }">
          <el-button link type="primary" @click="handleDetail(row)">{{ row.name }}</el-button>
          <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]"
            >{{ row.projectName }} · #{{ row.serialNumber }}</div
          >
        </template>
      </el-table-column>
      <el-table-column fixed="left" label="修改状态" width="168">
        <template #default="{ row }">
          <div v-if="statusLock(row)"
            >{{ row.statusName }}<small class="block">{{ statusLock(row) }}</small></div
          >
          <el-select
            v-else
            :aria-label="'修改状态 ' + row.name"
            :model-value="row.statusId"
            :disabled="!!savingStatus"
            :loading="savingStatus === row.id"
            @visible-change="getStatusOptions(row, $event)"
            @change="handleStatusChange(row, $event)"
          >
            <el-option
              v-for="option in getStatusOptionList(row)"
              :key="option.id"
              :value="option.id"
              :disabled="
                option.id === row.statusId ||
                (option.systemCode === 'REVIEW' &&
                  (!row.reviewerId ||
                    row.status === 3 ||
                    row.assigneeUserId !== currentUser.getUser.id)) ||
                (option.statusType === 3 &&
                  !!row.reviewerId &&
                  !row.submittedBy &&
                  row.status !== 3)
              "
              :label="option.name"
            />
          </el-select>
        </template>
      </el-table-column>
      <el-table-column align="center" label="优先级" width="120">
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
      <el-table-column label="处理人" min-width="150">
        <template #default="scope">
          <el-select
            v-if="isQuickEditing(scope.row, 'assigneeUserId')"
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
      <el-table-column label="创建人" min-width="120" prop="creatorUserName" />

      <el-table-column align="center" label="截止日期" width="190">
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
      <el-table-column align="center" label="创建日期" width="180">
        <template #default="scope">{{ formatDateTime(scope.row.createTime) }}</template>
      </el-table-column>
    </el-table>

    <!-- 迭代列表 -->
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
      v-model:limit="queryParams.pageSize"
      v-model:page="queryParams.pageNo"
      :total="total"
      @pagination="getWorkbenchItemList"
    />
  </ContentWrap>

  <!-- 工作项详情 -->
  <WorkItemDetail ref="workItemDetailRef" @success="handleRefresh" />
</template>

<style lang="scss" scoped>
.workbench-tabs {
  :deep(.el-tabs__header) {
    margin-bottom: 0;
  }
}
</style>
