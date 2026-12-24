<script lang="ts" setup>
import { canEnter, handlerLabel } from '../../../handlers'
import { selectVersion } from '@/views/pms/pm/selectVersion'
import type { FormInstance } from 'element-plus'

import type { PmsProjectMemberRespVO } from '@/api/pms/pm/project/member'
import type { PmsWorkItemBoardRespVO, PmsWorkItemRespVO } from '@/api/pms/pm/workitem'
import type { PmsWorkItemStatusRespVO } from '@/api/pms/pm/workitem/status'

import { getWorkItem, createWorkItem, updateWorkItem } from '@/api/pms/pm/workitem'
import { useUserStore } from '@/store/modules/user'
import { ElMessageBox } from 'element-plus'
import dayjs from 'dayjs'
import draggable from 'vuedraggable'

import {
  archiveWorkItem,
  deleteWorkItem,
  exportWorkItemList,
  getWorkItemBoard,
  getWorkItemPage,
  recycleWorkItem,
  restoreWorkItem,
  updateWorkItemSort,
  updateWorkItemStatus
} from '@/api/pms/pm/workitem'
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
import { DICT_TYPE, PmsWorkItemLifecycleStatus, PmsWorkItemStatusType } from '@/utils/constants'
import { getDictLabel, getIntDictOptions } from '@/utils/dict'
import download from '@/utils/download'
import { formatDate, dateTimeColumnFormatter } from '@/utils/date'
import { parseId, getAllPageItems } from '@/utils'
import { checkPermi } from '@/utils/permission'
import { IterationSelect } from '@/views/pms/pm/iteration/components'
import { ProjectMemberSelect } from '@/views/pms/pm/project/components'
import { getPriorityColor, getPriorityTagType } from '@/views/pms/pm/utils'
import { WorkItemLabelSelect } from '@/views/pms/pm/workitem/label/components'

import { WorkItemDetail } from '../../detail/components'
import WorkItemForm from './work-item-form.vue'
import WorkItemImportForm from './work-item-import-form.vue'

defineOptions({ name: 'PmsWorkItemList' })

const props = defineProps<{
  metric?: string
  active?: boolean
  projectId: number
  projectType: number
  type: number
  editable: boolean
  restricted?: boolean
  defaultViewMode?: 'list' | 'board'
  iterationId?: number
}>()
const emit = defineEmits<{ changed: [] }>()

type BoardStatusGroup = {
  status: PmsWorkItemStatusRespVO
  items: PmsWorkItemRespVO[]
}
type BoardColumn = PmsWorkItemBoardRespVO & {
  statusGroups: BoardStatusGroup[]
}

const route = useRoute()
const message = useMessage()

const loading = ref(true)
import {
  getIterationPage,
  createIteration,
  deleteIteration,
  updateIteration,
  type PmsIterationRespVO
} from '@/api/pms/pm/iteration'
import { updateWorkItemIteration } from '@/api/pms/pm/workitem'
const grouping = ref<'none' | 'phase' | 'status' | 'user'>('none')
const phases = ref<PmsIterationRespVO[]>([])
const groups = computed(() => {
  const map = new Map<string, { id?: number; name: string; items: PmsWorkItemRespVO[] }>()
  if (grouping.value === 'phase') {
    for (const p of phases.value) map.set(String(p.id), { id: p.id, name: p.name, items: [] })
    map.set('0', { name: '未分类', items: [] })
  }
  for (const task of searchableWorkItemList.value.filter((task) => matchSearchKeyword(task))) {
    const byPhase = grouping.value === 'phase',
      byUser = grouping.value === 'user'
    const key = String(
      (byPhase ? task.iterationId : byUser ? task.assigneeUserId : task.statusId) || 0
    )
    const label = byPhase ? task.iterationName : byUser ? task.assigneeUserName : task.statusName
    if (!map.has(key))
      map.set(key, {
        id: byPhase ? task.iterationId : undefined,
        name: label || '未分配',
        items: []
      })
    map.get(key)!.items.push(task)
  }
  return Array.from(map.values())
})
const categoryVersion = ref(0)
async function reloadPhases() {
  const projectId = props.projectId
  if (!checkPermi(['pms:pm:iteration:query'])) return
  const data = await getAllPageItems<PmsIterationRespVO>((pageNo, pageSize) =>
    getIterationPage({ projectId, pageNo, pageSize })
  )
  if (props.projectId === projectId) phases.value = data
}
async function refreshCategories() {
  categoryVersion.value++
  await Promise.all([reloadPhases(), handleDataChanged()])
}
async function editCategory(group?: { id?: number; name: string }) {
  const projectId = props.projectId
  const result = await ElMessageBox.prompt('分类名称', group ? '重命名分类' : '新建分类', {
    inputValue: group?.name || '',
    inputPlaceholder: '例如：采购、设备校准、报告编制',
    inputValidator: (value) => {
      const name = value?.trim()
      if (!name || name.length > 100) return '请输入 1 至 100 个字符'
      if (
        name === '未分类' ||
        phases.value.some(
          (p) => p.id !== group?.id && p.name.trim().toLowerCase() === name.toLowerCase()
        )
      )
        return '请换一个分类名称'
      return true
    }
  }).catch(() => null)
  if (!result || projectId !== props.projectId) return
  const name = result.value.trim()
  if (group?.id) await updateIteration({ id: group.id, projectId, name })
  else await createIteration({ projectId, name })
  await refreshCategories()
}
async function removeCategory(id: number, name: string) {
  const confirmed = await ElMessageBox.confirm(
    '删除“' + name + '”后，该分类下的所有任务（含筛选外的任务）都会归入“未分类”。任务会保留。',
    '删除分类',
    { type: 'warning', confirmButtonText: '删除分类' }
  ).catch(() => false)
  if (!confirmed) return
  await deleteIteration(id)
  queryParams.iterationIds = queryParams.iterationIds.filter((key) => key !== id)
  queryParams.excludedIterationIds = queryParams.excludedIterationIds.filter((key) => key !== id)
  await refreshCategories()
}
async function dropPhase(event: { added?: { element: PmsWorkItemRespVO } }, phaseId?: number) {
  const task = event.added?.element
  if (!task) return
  try {
    await updateWorkItemIteration(task.id!, phaseId)
  } finally {
    await handleDataChanged()
  }
}
watch([grouping, () => props.projectId], ([g]) => {
  phases.value = []
  if (g === 'phase') reloadPhases()
})
const boardSaving = ref(false)
const showFilterPopover = ref(false)
const me = useUserStore().getUser.id
const viewKey = 'pms-view-' + me + '-' + props.projectId + '-' + props.type
const remembered = localStorage.getItem(viewKey)
const viewMode = ref<'list' | 'board'>(
  remembered === 'board' || remembered === 'list' ? remembered : props.defaultViewMode || 'list'
)
watch(viewMode, (value) => {
  if (isActiveLifecycle.value) localStorage.setItem(viewKey, value)
})
const folded = ref<number[]>([])
const editCard = ref<PmsWorkItemRespVO>()
const quickField = ref<'assignee' | 'date'>('assignee')
const creating = ref<number>()
const draft = ref('')
async function addCard(status: PmsWorkItemStatusRespVO) {
  if (!draft.value.trim() || boardSaving.value) return
  boardSaving.value = true
  try {
    await createWorkItem({
      projectId: props.projectId,
      type: props.type,
      initialStatusId: status.id,
      iterationId: props.iterationId,
      name: draft.value.trim(),
      priority: 2,
      progress: 0,
      assigneeUserId: me
    })
    creating.value = undefined
    draft.value = ''
    await handleDataChanged()
  } finally {
    boardSaving.value = false
  }
}
async function startQuick(item: PmsWorkItemRespVO, field: 'assignee' | 'date') {
  if (!props.editable || item.submittedBy) return
  quickField.value = field
  editCard.value = await getWorkItem(item.id!)
}
async function saveQuick() {
  if (!editCard.value) return
  await updateWorkItem(editCard.value)
  editCard.value = undefined
  await handleDataChanged()
}
async function move(item: PmsWorkItemRespVO, target: number, ids?: number[]) {
  const status = statusOptions.value.find((s) => s.id === target)
  let reason: string | undefined
  if (item.status === 3 && status?.statusType !== 3) {
    reason = (
      await ElMessageBox.prompt('请填写原因', '重新打开任务', {
        inputPattern: /\S/,
        inputErrorMessage: '请输入原因'
      })
    ).value
  }
  await updateWorkItemStatus(
    item.id!,
    target,
    item.revision,
    ids,
    reason,
    await selectVersion(item, status)
  )
}
const searchKeyword = ref('') // 当前页前端搜索关键字

const searchableWorkItemList = ref<PmsWorkItemRespVO[]>([])
const board = ref<BoardColumn[]>([])
const statusOptions = ref<PmsWorkItemStatusRespVO[]>([])
const memberOptions = ref<PmsProjectMemberRespVO[]>([])
import { getProject } from '@/api/pms/pm/project'
import type { Field } from '../../../fields'
const canManage = ref(false)
const fields = ref<Field[]>([])
const activeField = computed(() => fields.value.find((f) => f.id === queryParams.fieldId))
onMounted(async () => {
  const project = await getProject(props.projectId)
  canManage.value = !!project.adminStatus
  fields.value = JSON.parse(project.fieldSchema || '[]').filter(
    (f: Field) => f.scope === 'task' && f.searchable && !f.disabled
  )
})
const queryParams = reactive({
  fieldId: undefined as string | undefined,
  fieldValue: '',
  fieldEnd: '',
  statusId: undefined as number | undefined,
  pageNo: 1,
  pageSize: 10,
  projectId: props.projectId,
  type: props.type,
  statuses: (props.metric === '待处理'
    ? [1]
    : props.metric === '进行中'
      ? [2]
      : props.metric === '已完成 / 总数'
        ? [3]
        : []) as number[],
  priorities: [] as number[],
  iterationId: props.iterationId,
  iterationIds: [] as number[],
  excludedIterationIds: [] as number[],
  assigneeUserIds: [parseId(route.query.assigneeUserId)].filter((id) => id !== undefined),
  labelIds: [] as number[],
  overdue: props.metric === '已逾期',
  reviewOnly: props.metric === '已转交',
  leavesOnly: !!props.metric,
  rootOnly: false,
  lifecycleStatus: PmsWorkItemLifecycleStatus.ACTIVE as number
})
const queryFormRef = ref<FormInstance>()
const formRef = ref<InstanceType<typeof WorkItemForm>>()
const detailRef = ref<InstanceType<typeof WorkItemDetail>>()
const importFormRef = ref<InstanceType<typeof WorkItemImportForm>>()
const workItemTypeName = computed(() => getDictLabel(DICT_TYPE.PMS_WORK_ITEM_TYPE, props.type))
const normalizedSearchKeyword = computed(() => searchKeyword.value.trim().toLowerCase())
import { useTaskTree } from '../../../taskTree'
import StatusDot from '../../../StatusDot.vue'
import BoardChildren from '../../../BoardChildren.vue'
import { buildTaskTree } from '../../../taskTree'
import TaskTitle from '../../../TaskTitle.vue'
const {
  rows: filteredWorkItemList,
  total,
  meta,
  toggle,
  expand
} = useTaskTree(() => searchableWorkItemList.value.filter(matchSearchKeyword), queryParams)
function addChild(parent: PmsWorkItemRespVO) {
  expand(parent.id)
  formRef.value?.open(undefined, {
    parent,
    projectId: props.projectId,
    projectType: props.projectType,
    type: props.type,
    iterationId: parent.iterationId
  })
}
watch(normalizedSearchKeyword, () => {
  queryParams.pageNo = 1
})
const visibleParents = computed(
  () => new Map(searchableWorkItemList.value.map((t) => [t.id, t.name]))
)
const boardChildren = computed(() => buildTaskTree(searchableWorkItemList.value).children)
function matchesCard(item: PmsWorkItemRespVO) {
  return (
    matchSearchKeyword(item) ||
    !!(
      item.parentId &&
      visibleParents.value.get(item.parentId)?.toLowerCase().includes(normalizedSearchKeyword.value)
    )
  )
}
const filteredBoard = computed(() =>
  normalizedSearchKeyword.value
    ? board.value.map((column) => ({
        ...column,
        items: column.items.filter(matchesCard),
        statusGroups: column.statusGroups.map((statusGroup) => ({
          ...statusGroup,
          items: statusGroup.items.filter(matchesCard)
        }))
      }))
    : board.value
) // 看板前端搜索结果
const memberMap = computed(
  () => new Map(memberOptions.value.map((member) => [member.userId, member]))
)
const isActiveLifecycle = computed(
  () => queryParams.lifecycleStatus === PmsWorkItemLifecycleStatus.ACTIVE
) // 是否展示当前（未归档、未回收）的工作项
const hasBoardFilter = computed(() =>
  Boolean(
    props.restricted ||
    queryParams.leavesOnly ||
    queryParams.fieldId ||
    queryParams.statusId ||
    queryParams.overdue ||
    normalizedSearchKeyword.value ||
    queryParams.statuses.length ||
    queryParams.priorities.length ||
    queryParams.iterationId ||
    queryParams.iterationIds.length ||
    queryParams.excludedIterationIds.length ||
    queryParams.assigneeUserIds.length ||
    queryParams.labelIds.length
  )
) // 看板是否正在筛选，筛选结果不允许拖拽排序

/** 刷新列表 */
let loadVersion = 0
async function handleRefresh() {
  const version = ++loadVersion
  loading.value = true
  try {
    const params = { ...queryParams }
    const boardData =
      viewMode.value === 'board'
        ? await getWorkItemBoard({ ...params, boardChildren: true })
        : undefined
    const [items, statuses] = boardData
      ? ([
          boardData.flatMap((column) => column.items),
          boardData.flatMap((column) => column.statuses)
        ] as const)
      : await Promise.all([
          getAllPageItems<PmsWorkItemRespVO>((pageNo, pageSize) =>
            getWorkItemPage({ ...params, pageNo, pageSize })
          ),
          getWorkItemStatusList(props.projectId, props.type)
        ])
    if (version !== loadVersion) return
    searchableWorkItemList.value = items
    statusOptions.value = statuses
    if (boardData) {
      board.value = boardData.map((column) => {
        const cards = column.items
        return {
          ...column,
          items: cards,
          statusGroups: column.statuses.map((status) => ({
            status,
            items: cards.filter((t) => t.statusId === status.id)
          }))
        }
      })
    }
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

/** 判断工作项是否匹配前端搜索关键字 */
function matchSearchKeyword(workItem: PmsWorkItemRespVO) {
  return (
    workItem.name.toLowerCase().includes(normalizedSearchKeyword.value) ||
    String(workItem.serialNumber).includes(normalizedSearchKeyword.value)
  )
}

/** 获得看板列包含的状态名称 */
function getBoardColumnStatusNames(column: PmsWorkItemBoardRespVO) {
  return column.statuses.map((item) => item.name).join(' · ')
}

/** 获得看板列内工作项数量 */
function getBoardColumnItemCount(column: BoardColumn) {
  return column.statusGroups.reduce((count, group) => count + group.items.length, 0)
}

/** 确认高级筛选 */
async function handleAdvancedQuery() {
  showFilterPopover.value = false
  queryParams.pageNo = 1
  if (!isActiveLifecycle.value) {
    viewMode.value = 'list'
  }
  await handleRefresh()
}

/** 重置搜索条件 */
async function handleReset() {
  queryFormRef.value?.resetFields()
  queryParams.fieldId = undefined
  queryParams.fieldValue = ''
  queryParams.fieldEnd = ''
  queryParams.statusId = undefined
  queryParams.leavesOnly = false
  queryParams.statuses = []
  queryParams.rootOnly = false
  queryParams.overdue = false
  queryParams.reviewOnly = false
  queryParams.assigneeUserIds = []
  searchKeyword.value = ''
  showFilterPopover.value = false
  queryParams.pageNo = 1
  await handleRefresh()
}

/** 新增或编辑工作项 */
function handleForm(id?: number) {
  // 新增上下文只在新增时使用，编辑时表单按详情确定项目和事项类型
  formRef.value?.open(id, {
    projectId: props.projectId,
    projectType: props.projectType,
    type: props.type,
    iterationId: props.iterationId
  })
}

/** 查看工作项详情 */
function handleDetail(workItem: PmsWorkItemRespVO) {
  detailRef.value?.open(workItem.id!)
}

/** 刷新工作项并通知上层统计同步 */
async function handleDataChanged() {
  await handleRefresh()
  emit('changed')
}

/** 归档工作项 */
async function handleArchive(workItem: PmsWorkItemRespVO) {
  try {
    if (workItem.status !== 3) {
      const { value } = await ElMessageBox.prompt(
        '取消后移入归档，不再催办，可从归档恢复。',
        '取消任务',
        {
          inputPlaceholder: '请填写取消原因',
          inputType: 'textarea',
          inputValidator: (v) => (!!v?.trim() && v.length <= 500) || '请填写 1 至 500 字的原因'
        }
      )
      await archiveWorkItem(workItem.id!, value.trim())
      message.success('任务已取消')
    } else {
      await message.confirm(`确认归档“${workItem.name}”吗？`)
      await archiveWorkItem(workItem.id!)
      message.success('归档成功')
    }
    await handleDataChanged()
  } catch {}
}

/** 将工作项移入回收站 */
async function handleRecycle(workItem: PmsWorkItemRespVO) {
  try {
    await message.delConfirm(`确认将${workItemTypeName.value}“${workItem.name}”移入回收站吗？`)
    // 发起删除
    await recycleWorkItem(workItem.id!)
    message.success('已移入回收站')
    await handleDataChanged()
  } catch {}
}

/** 恢复工作项 */
async function handleRestore(workItem: PmsWorkItemRespVO) {
  try {
    await message.confirm(`确认恢复${workItemTypeName.value}“${workItem.name}”吗？`)
    // 发起恢复
    await restoreWorkItem(workItem.id!)
    message.success('恢复成功')
    await handleDataChanged()
  } catch {}
}

/** 彻底删除回收站中的工作项 */
async function handleDelete(workItem: PmsWorkItemRespVO) {
  try {
    await message.delConfirm(`确认彻底删除${workItemTypeName.value}“${workItem.name}”吗？`)
    // 发起删除
    await deleteWorkItem(workItem.id!)
    message.success('删除成功')
    await handleDataChanged()
  } catch {}
}

/** 打开状态设置 */
const settingsRouter = useRouter()
function handleStatusConfig() {
  void settingsRouter.push({
    name: 'PmsProjectConfig',
    params: { id: props.projectId },
    query: { tabs: 'configuration' }
  })
}

/** 处理工作项工具栏更多操作 */
function handleToolbarCommand(command: string) {
  if (command === 'status-config') {
    handleStatusConfig()
  } else if (command === 'import') {
    importFormRef.value?.open(props.projectId, props.type)
  } else if (command === 'export') {
    handleExport()
  }
}

/** 判断工作项是否已经逾期 */
function isWorkItemOverdue(workItem: PmsWorkItemRespVO) {
  return (
    workItem.status !== PmsWorkItemStatusType.COMPLETED &&
    Boolean(workItem.endTime) &&
    dayjs(workItem.endTime).valueOf() < Date.now()
  )
}

/** 修改工作项状态 */
async function handleStatusChange(workItem: PmsWorkItemRespVO, id: number) {
  try {
    await move(workItem, id)
    message.success('状态已更新')
    await handleDataChanged()
  } catch {
    await handleRefresh()
  }
}

/** 看板跨列移动工作项 */
async function handleBoardAdd(event: { newIndex?: number }, statusGroup: BoardStatusGroup) {
  // 定位跨列拖入的工作项
  if (boardSaving.value || event.newIndex === undefined) {
    return
  }
  const statusId = statusGroup.status.id
  const workItem = statusGroup.items[event.newIndex]
  if (!workItem || workItem.statusId === statusId) {
    return
  }
  // 更新工作项状态和目标列排序
  boardSaving.value = true
  try {
    await move(
      workItem,
      statusId,
      hasBoardFilter.value ? undefined : statusGroup.items.map((i) => i.id!)
    )
    message.success('已移至' + statusGroup.status.name)
    emit('changed')
  } finally {
    try {
      await handleRefresh()
    } finally {
      boardSaving.value = false
    }
  }
}

/** 保存看板列内工作项顺序 */
async function handleBoardSort(statusGroup: BoardStatusGroup) {
  if (boardSaving.value) {
    return
  }
  // 筛选状态下只允许跨列换状态，不能用部分结果持久化列内顺序。
  if (hasBoardFilter.value) {
    message.info('仅显示部分任务，无法保存整列顺序')
    await handleRefresh()
    return
  }
  // 保存当前列的工作项顺序
  boardSaving.value = true
  try {
    await updateWorkItemSort(
      statusGroup.status.id,
      statusGroup.items.map((item) => item.id!)
    )
  } catch {
    await handleRefresh()
  } finally {
    boardSaving.value = false
  }
}

/** 导出工作项 */
async function handleExport() {
  const data = await exportWorkItemList({
    ...queryParams,
    name: searchKeyword.value.trim() || undefined
  })
  download.excel(data, `${workItemTypeName.value}.xlsx`)
}

/** 离开当前页签时收起高级筛选 */
watch(
  () => props.active,
  (active) => {
    if (active === false) {
      showFilterPopover.value = false
    }
  }
)

/** 离开缓存页面时收起高级筛选 */
onDeactivated(() => {
  showFilterPopover.value = false
})

/** 初始化 */
onMounted(handleRefresh)

defineExpose({ refresh: handleRefresh })
</script>

<template>
  <!-- 项目工作项列表 -->
  <div class="mb-16px flex flex-wrap items-center justify-between gap-12px">
    <!-- 搜索与高级筛选 -->
    <div class="flex flex-wrap items-center gap-8px">
      <el-form
        ref="queryFormRef"
        :inline="true"
        :model="queryParams"
        class="!m-0 flex items-center gap-8px"
      >
        <el-form-item class="!mb-0 !mr-0">
          <el-input
            v-model="searchKeyword"
            class="!w-240px"
            clearable
            :placeholder="`请输入${workItemTypeName}标题`"
          />
        </el-form-item>
        <!-- 高级筛选 -->
        <el-form-item class="!mb-0 !mr-0">
          <el-popover
            :visible="showFilterPopover"
            :show-arrow="false"
            :width="420"
            persistent
            placement="bottom-start"
          >
            <template #reference>
              <el-button @click="showFilterPopover = !showFilterPopover">
                <Icon class="mr-5px" icon="ep:plus" />高级筛选
              </el-button>
            </template>
            <div class="max-h-360px overflow-y-auto pr-4px">
              <el-form-item
                class="font-bold"
                label="数据范围"
                label-position="top"
                prop="lifecycleStatus"
              >
                <el-radio-group v-model="queryParams.lifecycleStatus">
                  <el-radio-button :value="PmsWorkItemLifecycleStatus.ACTIVE">当前</el-radio-button>
                  <el-radio-button :value="PmsWorkItemLifecycleStatus.ARCHIVED">
                    已归档
                  </el-radio-button>
                  <el-radio-button :value="PmsWorkItemLifecycleStatus.RECYCLED">
                    回收站
                  </el-radio-button>
                </el-radio-group>
              </el-form-item>
              <el-form-item label="任务状态"
                ><el-select clearable v-model="queryParams.statusId"
                  ><el-option
                    v-for="s in statusOptions"
                    :key="s.id"
                    :value="s.id"
                    :label="s.name" /></el-select
              ></el-form-item>
              <el-form-item v-if="fields.length" label="业务字段">
                <el-select
                  v-model="queryParams.fieldId"
                  clearable
                  @change="
                    () => {
                      queryParams.fieldValue = ''
                      queryParams.fieldEnd = ''
                    }
                  "
                  ><el-option v-for="f in fields" :key="f.id" :label="f.name" :value="f.id"
                /></el-select>
                <template v-if="activeField">
                  <el-select
                    v-if="['one', 'many'].includes(activeField.type)"
                    v-model="queryParams.fieldValue"
                    ><el-option
                      v-for="o in activeField.options"
                      :key="o.id"
                      :value="o.id"
                      :label="o.name"
                  /></el-select>
                  <el-select
                    v-else-if="activeField.type === 'bool'"
                    v-model="queryParams.fieldValue"
                    ><el-option label="是" value="true" /><el-option label="否" value="false"
                  /></el-select>
                  <el-input
                    v-else
                    v-model="queryParams.fieldValue"
                    :placeholder="
                      activeField.type === 'date' ? '起始日期 YYYY-MM-DD' : '输入查询值'
                    "
                  />
                  <el-input
                    v-if="['integer', 'number', 'date'].includes(activeField.type)"
                    v-model="queryParams.fieldEnd"
                    placeholder="范围上限（可选）"
                  /> </template
              ></el-form-item>
              <el-form-item class="font-bold" label="状态类型" label-position="top" prop="statuses">
                <el-select
                  v-model="queryParams.statuses"
                  class="!w-full"
                  clearable
                  collapse-tags
                  collapse-tags-tooltip
                  multiple
                  placeholder="全部状态"
                >
                  <el-option
                    v-for="option in getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_STATUS_TYPE)"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </el-form-item>
              <el-form-item class="font-bold" label="优先级" label-position="top" prop="priorities">
                <el-select
                  v-model="queryParams.priorities"
                  class="!w-full"
                  clearable
                  collapse-tags
                  collapse-tags-tooltip
                  multiple
                  placeholder="全部优先级"
                >
                  <el-option
                    v-for="option in getIntDictOptions(DICT_TYPE.PMS_WORK_ITEM_PRIORITY)"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </el-form-item>
              <el-form-item
                v-if="!iterationId"
                class="font-bold"
                label="任务分类"
                label-position="top"
                prop="iterationIds"
              >
                <IterationSelect
                  :key="'include' + categoryVersion"
                  v-model="queryParams.iterationIds"
                  class="!w-full"
                  multiple
                  :project-id="projectId"
                  placeholder="全部分类"
                />
              </el-form-item>
              <el-form-item
                v-if="!iterationId"
                class="font-bold"
                label="排除分类"
                label-position="top"
                prop="excludedIterationIds"
              >
                <IterationSelect
                  :key="'exclude' + categoryVersion"
                  v-model="queryParams.excludedIterationIds"
                  class="!w-full"
                  multiple
                  :project-id="projectId"
                  placeholder="不显示所选分类"
                />
              </el-form-item>
              <el-form-item
                class="font-bold"
                label="负责人"
                label-position="top"
                prop="assigneeUserIds"
              >
                <ProjectMemberSelect
                  v-model="queryParams.assigneeUserIds"
                  class="!w-full"
                  multiple
                  :project-id="projectId"
                  placeholder="全部负责人"
                  @loaded="memberOptions = $event"
                />
              </el-form-item>
              <el-form-item class="font-bold" label="标签" label-position="top" prop="labelIds">
                <WorkItemLabelSelect
                  v-model="queryParams.labelIds"
                  class="!w-full"
                  placeholder="全部标签"
                />
              </el-form-item>
            </div>
            <el-form-item class="font-bold" label-position="top">
              <div class="flex w-full justify-end">
                <el-button @click="handleReset">清空</el-button>
                <el-button @click="showFilterPopover = false">取消</el-button>
                <el-button type="primary" @click="handleAdvancedQuery">确认</el-button>
              </div>
            </el-form-item>
          </el-popover>
        </el-form-item>
      </el-form>
      <!-- 展示模式 -->
      <el-check-tag
        :checked="queryParams.assigneeUserIds.length === 1 && queryParams.assigneeUserIds[0] === me"
        @change="
          (val) => {
            queryParams.assigneeUserIds = val ? [me] : []
            handleAdvancedQuery()
          }
        "
        >只看我的</el-check-tag
      >
      <el-check-tag
        :checked="queryParams.overdue"
        @change="
          (val) => {
            queryParams.overdue = val
            handleAdvancedQuery()
          }
        "
        >已逾期</el-check-tag
      >
      <el-tag v-if="queryParams.leavesOnly" closable @close="handleReset"
        >{{ metric }} · 末级任务</el-tag
      >
      <el-button v-if="hasBoardFilter && !restricted" link @click="handleReset">清除筛选</el-button>
      <el-radio-group v-model="viewMode" @change="handleRefresh">
        <el-radio-button value="list">列表</el-radio-button>
        <el-radio-button :disabled="!isActiveLifecycle" value="board">看板</el-radio-button>
      </el-radio-group>
    </div>

    <!-- 创建与更多操作 -->
    <div class="flex items-center gap-8px">
      <el-button
        v-if="editable && isActiveLifecycle"
        v-hasPermi="['pms:pm:work-item:create']"
        type="primary"
        @click="handleForm()"
      >
        创建{{ workItemTypeName }}
      </el-button>
      <el-dropdown trigger="click" @command="handleToolbarCommand">
        <el-button aria-label="更多操作">
          <Icon icon="ep:more-filled" />
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
              v-if="editable && isActiveLifecycle && checkPermi(['pms:pm:work-item:update'])"
              command="status-config"
            >
              状态设置
            </el-dropdown-item>
            <el-dropdown-item
              v-if="editable && isActiveLifecycle && checkPermi(['pms:pm:work-item:import'])"
              command="import"
            >
              导入
            </el-dropdown-item>
            <el-dropdown-item v-if="checkPermi(['pms:pm:work-item:export'])" command="export">
              导出
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>

  <template v-if="viewMode === 'list'">
    <div v-if="!iterationId && isActiveLifecycle" class="flex items-center gap-12px mb-12px">
      <el-radio-group v-model="grouping" size="small"
        ><el-radio-button value="none">不分组</el-radio-button
        ><el-radio-button value="phase">按分类</el-radio-button
        ><el-radio-button value="status">按状态</el-radio-button
        ><el-radio-button value="user">按负责人</el-radio-button></el-radio-group
      >
      <el-button
        v-if="editable && grouping === 'phase'"
        v-hasPermi="['pms:pm:iteration:create']"
        link
        type="primary"
        @click="editCategory()"
        >＋ 新建分类</el-button
      >
    </div>
    <div v-if="grouping !== 'none' && isActiveLifecycle" v-loading="loading">
      <div v-for="(g, i) in groups" :key="g.id || g.name + i" class="mb-14px">
        <div class="flex items-center gap-10px bg-[var(--el-fill-color-light)] px-12px py-8px">
          <strong class="truncate" :title="g.name">{{ g.name }}</strong>
          <span class="shrink-0 text-secondary">{{ g.items.length }} 项</span>
          <template v-if="grouping === 'phase' && g.id && editable">
            <el-button
              v-hasPermi="['pms:pm:iteration:update']"
              link
              type="primary"
              @click="editCategory(g)"
              >重命名</el-button
            >
            <el-button
              v-hasPermi="['pms:pm:iteration:delete']"
              link
              type="danger"
              @click="removeCategory(g.id, g.name)"
              >删除</el-button
            >
          </template>
        </div>
        <draggable
          :list="g.items"
          :disabled="!editable || grouping !== 'phase'"
          group="pms-phase"
          item-key="id"
          :sort="false"
          class="min-h-42px"
          @change="dropPhase($event, g.id)"
        >
          <template #item="{ element }"
            ><div
              class="flex cursor-pointer gap-12px items-center p-10px border-b border-[var(--el-border-color)]"
              @click="handleDetail(element)"
            >
              <span class="flex-1">{{ element.name }}</span
              ><el-tag>{{ element.statusName }}</el-tag
              ><span>{{ handlerLabel(element) || element.assigneeUserName || '未分配' }}</span
              ><span>{{
                element.endTime ? formatDate(element.endTime, 'YYYY-MM-DD') : '未排期'
              }}</span>
            </div></template
          >
        </draggable>
      </div>
    </div>
    <el-table
      v-else
      row-key="id"
      v-loading="loading"
      :data="filteredWorkItemList"
      :show-overflow-tooltip="true"
    >
      <el-table-column label="任务名称" min-width="320" fixed="left">
        <template #default="{ row }"
          ><TaskTitle
            :task="row"
            :meta="meta(row)"
            :editable="editable && isActiveLifecycle"
            @toggle="toggle(row.id)"
            @open="handleDetail(row)"
            @add="addChild(row)"
        /></template>
      </el-table-column>
      <el-table-column label="编号" width="78"
        ><template #default="{ row }">#{{ row.serialNumber }}</template></el-table-column
      >
      <el-table-column align="center" label="优先级" width="90">
        <template #default="scope">
          <el-tag :type="getPriorityTagType(scope.row.priority)">
            {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, scope.row.priority) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="修改状态" width="150">
        <template #default="scope">
          <el-select
            v-if="
              editable &&
              isActiveLifecycle &&
              !scope.row.summaryTask &&
              (canManage || (scope.row.reviewerId || scope.row.assigneeUserId) === me)
            "
            class="status-select"
            title="点击修改任务状态"
            :aria-label="'修改状态 ' + scope.row.name"
            :model-value="scope.row.statusId"
            size="small"
            @change="handleStatusChange(scope.row, $event)"
          >
            <template #prefix
              ><StatusDot
                :color="scope.row.statusColor"
                :type="scope.row.status"
                :name="scope.row.statusName"
            /></template>
            <el-option
              v-for="status in statusOptions"
              :key="status.id"
              :disabled="!canEnter(scope.row, status, statusOptions)"
              :label="status.name"
              :value="status.id"
              ><StatusDot
                class="mr-8px"
                :type="status.statusType"
                :color="status.color"
                :name="status.name"
              />{{ status.name }}</el-option
            >
          </el-select>
          <span v-else
            ><StatusDot
              class="mr-8px"
              :color="scope.row.statusColor"
              :type="scope.row.status"
              :name="scope.row.statusName"
            />{{ scope.row.statusName }}{{ scope.row.summaryTask ? ' · 自动汇总' : '' }}</span
          >
        </template>
      </el-table-column>
      <el-table-column label="负责人" min-width="125"
        ><template #default="{ row }"
          >{{ row.assigneeUserName || '未分配'
          }}<div v-if="handlerLabel(row)" class="text-12px text-[var(--el-color-warning-dark-2)]">{{
            handlerLabel(row)
          }}</div></template
        ></el-table-column
      >
      <el-table-column label="标签" min-width="150">
        <template #default="scope">
          <el-space wrap>
            <el-tag
              v-for="label in scope.row.labels"
              :key="label.id"
              :color="label.color"
              effect="dark"
              size="small"
            >
              {{ label.name }}
            </el-tag>
          </el-space>
        </template>
      </el-table-column>
      <el-table-column v-if="!iterationId" label="任务分类" min-width="130" prop="iterationName">
        <template #default="{ row }">{{ row.iterationName || '未分类' }}</template>
      </el-table-column>
      <el-table-column
        :formatter="dateTimeColumnFormatter"
        label="截止时间"
        prop="endTime"
        width="180"
      />
      <el-table-column align="center" fixed="right" label="操作" width="220">
        <template #default="scope">
          <el-button
            v-if="editable && isActiveLifecycle"
            v-hasPermi="['pms:pm:work-item:update']"
            link
            type="primary"
            @click="handleForm(scope.row.id)"
          >
            编辑
          </el-button>
          <el-button v-else link type="primary" @click="handleDetail(scope.row)"> 查看 </el-button>
          <el-button
            v-if="editable && isActiveLifecycle"
            v-hasPermi="['pms:pm:work-item:create']"
            link
            type="primary"
            @click="formRef?.copy(scope.row.id)"
            >复制</el-button
          >
          <el-button
            v-if="canManage && editable && isActiveLifecycle"
            v-hasPermi="['pms:pm:work-item:update']"
            link
            :disabled="scope.row.summaryTask"
            @click="handleArchive(scope.row)"
          >
            {{ scope.row.status === 3 ? '归档' : '取消任务' }}
          </el-button>
          <el-button
            v-if="
              canManage &&
              editable &&
              !scope.row.summaryTask &&
              (!isActiveLifecycle || scope.row.status === 3) &&
              queryParams.lifecycleStatus !== PmsWorkItemLifecycleStatus.RECYCLED
            "
            v-hasPermi="['pms:pm:work-item:update']"
            link
            type="danger"
            @click="handleRecycle(scope.row)"
          >
            回收站
          </el-button>
          <el-button
            v-if="canManage && editable && !isActiveLifecycle"
            v-hasPermi="['pms:pm:work-item:update']"
            link
            type="primary"
            @click="handleRestore(scope.row)"
          >
            恢复
          </el-button>
          <el-button
            v-if="
              canManage &&
              editable &&
              queryParams.lifecycleStatus === PmsWorkItemLifecycleStatus.RECYCLED
            "
            v-hasPermi="['pms:pm:work-item:delete']"
            link
            type="danger"
            @click="handleDelete(scope.row)"
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <Pagination
      v-if="grouping === 'none' || !isActiveLifecycle"
      v-model:limit="queryParams.pageSize"
      v-model:page="queryParams.pageNo"
      :total="total"
    />
  </template>

  <div v-else v-loading="loading" class="flex min-h-460px gap-16px overflow-x-auto pb-12px">
    <!-- 看板 -->
    <section
      v-for="column in filteredBoard"
      :key="column.name"
      class="basis-300px shrink-0 grow-0 rounded-8px bg-[var(--el-fill-color-light)] p-12px"
    >
      <header class="flex items-center justify-between px-4px pb-12px font-600">
        <div>
          <span
            ><StatusDot
              class="mr-8px"
              :color="column.statuses[0]?.color"
              :type="column.statuses[0]?.statusType"
              :name="column.name"
            />{{ column.name }}</span
          >
          <div
            class="text-12px font-normal text-gray-500"
            v-if="column.statuses.length === 1 && column.statuses[0].handlerMode"
          >
            {{
              column.statuses[0].handlerMode === 'PROJECT'
                ? '处理人：' +
                  (memberMap.get(column.statuses[0].handlerUserId || 0)?.nickname || '项目指定成员')
                : '按任务指定处理人'
            }}
          </div>
          <div v-if="column.statuses.length > 1" class="mt-4px text-11px font-normal opacity-70">
            {{ getBoardColumnStatusNames(column) }}
          </div>
        </div>
        <el-button
          v-if="column.statuses.length && column.statuses.every((s) => s.statusType === 3)"
          link
          @click="
            folded = folded.includes(column.id)
              ? folded.filter((i) => i !== column.id)
              : [...folded, column.id]
          "
          >{{ folded.includes(column.id) ? '展开' : '折叠' }}</el-button
        >
        <el-tag round size="small" type="info">{{ getBoardColumnItemCount(column) }}</el-tag>
      </header>
      <!-- 合并列按具体状态拆分投放区，避免拖入列后静默落到第一个状态 -->
      <div
        v-for="statusGroup in column.statusGroups"
        :key="statusGroup.status.id"
        class="mb-12px last:mb-0"
      >
        <div
          v-if="column.statusGroups.length > 1"
          class="mb-6px text-12px font-500 text-[var(--el-text-color-secondary)]"
        >
          {{ statusGroup.status.name
          }}<small v-if="statusGroup.status.handlerMode">
            ·
            {{ statusGroup.status.handlerMode === 'PROJECT' ? '统一处理人' : '按任务指定' }}</small
          >
        </div>
        <draggable
          v-model="statusGroup.items"
          class="min-h-90px rounded-4px border border-dashed border-[var(--el-border-color)] p-6px"
          :disabled="boardSaving || !editable"
          group="pms-work-items"
          filter=".summary-card,.no-move"
          :prevent-on-filter="false"
          item-key="id"
          @add="handleBoardAdd($event, statusGroup)"
          @update="handleBoardSort(statusGroup)"
        >
          <template #item="{ element }">
            <article
              v-show="!folded.includes(column.id)"
              :class="{
                'summary-card': element.summaryTask,
                'no-move': !canManage && me !== (element.reviewerId || element.assigneeUserId)
              }"
              class="mb-10px cursor-pointer rounded-6px border border-solid border-[var(--el-border-color-lighter)] bg-[var(--el-bg-color)] p-12px shadow-[var(--el-box-shadow-lighter)] last:mb-0"
              @click="handleDetail(element)"
            >
              <div v-if="element.parentId" class="mb-6px truncate text-12px text-gray-500">
                ↳ {{ visibleParents.get(element.parentId) || '子任务' }}
              </div>
              <div class="line-clamp-2 text-14px font-500 leading-21px">{{ element.name }}</div
              ><el-tag type="warning" size="small" v-if="handlerLabel(element)">{{
                handlerLabel(element)
              }}</el-tag>
              <div class="mt-8px" @click.stop="startQuick(element, 'date')">
                <el-button v-if="!element.endTime && editable" link size="small"
                  >＋ 截止日期</el-button
                >
                <el-tag
                  v-if="element.endTime"
                  :type="isWorkItemOverdue(element) ? 'danger' : 'info'"
                  size="small"
                >
                  {{ formatDate(element.endTime, 'MM月DD日') }}截止
                </el-tag>
              </div>
              <div class="mt-12px flex items-center justify-between gap-8px">
                <span
                  class="flex items-center gap-4px text-12px text-[var(--el-text-color-secondary)]"
                >
                  <Icon :size="15" icon="ep:list" />#{{ element.serialNumber }}
                </span>
                <div class="flex min-w-0 items-center gap-8px">
                  <span
                    class="flex items-center gap-4px whitespace-nowrap text-12px"
                    :style="{ color: getPriorityColor(element.priority) }"
                  >
                    <span class="h-8px w-8px rounded-full bg-current"></span>
                    {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_PRIORITY, element.priority) }}
                  </span>
                  <el-tooltip :content="element.assigneeUserName || '未分配'" placement="top">
                    <el-avatar
                      @click.stop="startQuick(element, 'assignee')"
                      :size="24"
                      :src="memberMap.get(element.assigneeUserId || 0)?.avatar"
                    >
                      {{ element.assigneeUserName?.slice(0, 1) || '未' }}
                    </el-avatar>
                  </el-tooltip>
                </div>
              </div>
              <BoardChildren v-if="element.summaryTask" :items="boardChildren.get(element.id)" />
            </article>
          </template>
        </draggable>
        <template
          v-if="
            editable &&
            type === 3 &&
            statusGroup.status.statusType !== 3 &&
            !statusGroup.status.handlerMode &&
            checkPermi(['pms:pm:work-item:create'])
          "
        >
          <div v-if="creating === statusGroup.status.id" class="mt-8px">
            <el-input
              v-model="draft"
              maxlength="100"
              placeholder="任务名称，回车创建"
              @keyup.enter="addCard(statusGroup.status)"
            />
            <el-button link type="primary" @click="addCard(statusGroup.status)"
              >创建并指派给我</el-button
            >
            <el-button link @click="creating = undefined">取消</el-button>
          </div>
          <el-button
            v-else
            link
            class="mt-8px"
            @click="
              () => {
                creating = statusGroup.status.id
                draft = ''
              }
            "
            >＋ 新建任务</el-button
          >
        </template>
      </div>
    </section>
  </div>

  <el-dialog
    :model-value="!!editCard"
    title="快捷修改"
    width="410px"
    append-to-body
    @close="editCard = undefined"
  >
    <template v-if="editCard">
      <p>{{ editCard.name }}</p>
      <ProjectMemberSelect
        v-if="quickField === 'assignee'"
        v-model="editCard.assigneeUserId"
        :project-id="projectId"
      />
      <template v-else>
        <el-date-picker v-model="editCard.endTime" type="datetime" value-format="x" />
        <el-input
          v-model="editCard.reason"
          maxlength="500"
          class="mt-12px"
          placeholder="延后或取消截止日期，请填写原因"
        />
      </template>
    </template>
    <template #footer
      ><el-button @click="editCard = undefined">取消</el-button
      ><el-button type="primary" @click="saveQuick">保存</el-button></template
    >
  </el-dialog>
  <!-- 表单弹窗 -->
  <WorkItemForm ref="formRef" @success="handleDataChanged" />
  <!-- 详情抽屉 -->
  <WorkItemDetail ref="detailRef" @success="handleDataChanged" />
  <!-- 状态设置弹窗 -->

  <!-- 导入弹窗 -->
  <WorkItemImportForm ref="importFormRef" @success="handleRefresh" />
</template>
<style scoped src="../../../status-select.css"></style>
