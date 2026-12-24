<script lang="ts" setup>
import { useUserStore } from '@/store/modules/user'
const me = useUserStore().getUser.id
import { canEnter, handlerLabel } from '../../../handlers'
import type { PmsWorkItemRespVO, PmsWorkItemSaveReqVO } from '@/api/pms/pm/workitem'
import type { PmsWorkItemStatusRespVO } from '@/api/pms/pm/workitem/status'

import {
  createWorkItem,
  getWorkItemPage,
  recycleWorkItem,
  updateWorkItemName,
  updateWorkItemStatus
} from '@/api/pms/pm/workitem'
import { getWorkItemStatusList } from '@/api/pms/pm/workitem/status'
import { getAllPageItems } from '@/utils'
import { selectVersion } from '../../../selectVersion'
import { ElMessageBox } from 'element-plus'
import { PmsWorkItemLifecycleStatus } from '@/utils/constants'

defineOptions({ name: 'PmsWorkItemSubtaskList' })

const props = withDefaults(
  defineProps<{
    parentWorkItem: PmsWorkItemRespVO
    admin?: boolean
    editable: boolean
    showTitle?: boolean
  }>(),
  { showTitle: true }
)
const emit = defineEmits<{ changed: [] }>()

const message = useMessage()

const loading = ref(false)
const creating = ref(false)
const statusSavingId = ref<number>() // 正在更新状态的子任务编号
const subtaskList = ref<PmsWorkItemRespVO[]>([])
const statusList = ref<PmsWorkItemStatusRespVO[]>([])
const newSubtaskName = ref('')
const editingId = ref<number>() // 正在改名的子任务编号
const editingName = ref('')

/** 加载子任务列表 */
async function loadSubtaskList() {
  loading.value = true
  try {
    const params = {
      projectId: props.parentWorkItem.projectId,
      type: props.parentWorkItem.type,
      lifecycleStatus: PmsWorkItemLifecycleStatus.ACTIVE,
      parentId: props.parentWorkItem.id
    }
    const [page, fetchedStatuses] = await Promise.all([
      getAllPageItems<PmsWorkItemRespVO>((pageNo, pageSize) =>
        getWorkItemPage({ ...params, pageNo, pageSize })
      ),
      getWorkItemStatusList(props.parentWorkItem.projectId, props.parentWorkItem.type)
    ])
    subtaskList.value = page
    statusList.value = fetchedStatuses
  } finally {
    loading.value = false
  }
}

/** 新增子任务 */
async function handleCreate() {
  if (creating.value) return
  // 校验子任务标题
  const name = newSubtaskName.value.trim()
  if (!name) {
    message.warning('请输入子任务标题')
    return
  }
  // 继承父工作项的核心属性并创建子任务
  creating.value = true
  try {
    const data: PmsWorkItemSaveReqVO = {
      projectId: props.parentWorkItem.projectId,
      type: props.parentWorkItem.type,
      name,
      priority: props.parentWorkItem.priority,
      assigneeUserId: props.parentWorkItem.assigneeUserId,
      memberUserIds: props.parentWorkItem.memberUserIds,
      iterationId: props.parentWorkItem.iterationId,
      parentId: props.parentWorkItem.id,
      relatedRequirementId: props.parentWorkItem.relatedRequirementId,
      defectType: props.parentWorkItem.defectType,
      progress: 0,
      fileUrls: [],
      labelIds: []
    }
    await createWorkItem(data)
    // 清空输入并刷新子任务列表
    newSubtaskName.value = ''
    message.success('子任务创建成功')
    await loadSubtaskList()
    emit('changed')
  } finally {
    creating.value = false
  }
}

/** 开始重命名 */
function startRename(workItem: PmsWorkItemRespVO) {
  editingId.value = workItem.id
  editingName.value = workItem.name
}

/** 提交重命名 */
async function handleRename(workItem: PmsWorkItemRespVO) {
  // 校验子任务标题
  const name = editingName.value.trim()
  if (!name) {
    message.warning('请输入子任务标题')
    return
  }
  // 更新标题并刷新列表
  await updateWorkItemName(workItem.id!, name)
  editingId.value = undefined
  message.success('子任务名称已更新')
  await loadSubtaskList()
  emit('changed')
}

/** 切换工作项状态 */
async function handleStatusChange(item: PmsWorkItemRespVO, id: number) {
  const target = statusList.value.find((status) => status.id === id)
  if (!target || statusSavingId.value || id === item.statusId) return
  statusSavingId.value = item.id
  try {
    const reason =
      item.status === 3 && target.statusType !== 3
        ? (await ElMessageBox.prompt('请填写重开原因', '子任务变更', { inputPattern: /\S/ })).value
        : undefined
    await updateWorkItemStatus(
      item.id,
      id,
      item.revision,
      undefined,
      reason,
      await selectVersion(item, target)
    )
    emit('changed')
  } catch (error) {
    if (error !== 'close' && error !== 'cancel') throw error
  } finally {
    statusSavingId.value = undefined
    await loadSubtaskList()
  }
}

/** 移入回收站 */
async function handleRecycle(workItem: PmsWorkItemRespVO) {
  await recycleWorkItem(workItem.id!)
  message.success('子任务已移入回收站')
  await loadSubtaskList()
  emit('changed')
}

watch(() => props.parentWorkItem.id, loadSubtaskList, { immediate: true })
</script>

<template>
  <el-divider v-if="showTitle" content-position="left">子任务</el-divider>
  <!-- 快速创建 -->
  <div v-if="editable" v-hasPermi="['pms:pm:work-item:create']" class="mb-12px flex gap-8px">
    <el-input
      v-model="newSubtaskName"
      maxlength="100"
      placeholder="输入子任务标题，按回车保存"
      @keyup.enter="handleCreate"
    />
    <el-button :loading="creating" type="primary" @click="handleCreate">添加</el-button>
  </div>
  <!-- 子任务列表 -->
  <el-table v-loading="loading" :data="subtaskList" size="small">
    <el-table-column label="标题" min-width="240">
      <template #default="scope">
        <div v-if="editingId === scope.row.id" class="flex gap-8px">
          <el-input
            v-model="editingName"
            maxlength="100"
            size="small"
            @keyup.enter="handleRename(scope.row)"
          />
          <el-button link type="primary" @click="handleRename(scope.row)">保存</el-button>
          <el-button link @click="editingId = undefined">取消</el-button>
        </div>
        <span v-else>{{ scope.row.name }}</span
        ><el-tag v-if="handlerLabel(scope.row)" type="warning" size="small">{{
          handlerLabel(scope.row)
        }}</el-tag>
      </template>
    </el-table-column>
    <el-table-column label="状态" width="138">
      <template #default="{ row }">
        <el-select
          v-if="editable && (admin || me === (row.reviewerId || row.assigneeUserId))"
          :model-value="row.statusId"
          :disabled="!!statusSavingId"
          @change="handleStatusChange(row, $event)"
        >
          <el-option
            v-for="state in statusList"
            :key="state.id"
            :label="state.name"
            :value="state.id"
            :disabled="state.id === row.statusId || !canEnter(row, state, statusList)"
          />
        </el-select>
        <span v-else>{{ row.statusName }}</span>
      </template>
    </el-table-column>
    <el-table-column label="负责人" prop="assigneeUserName" width="110" />
    <el-table-column v-if="editable" align="center" label="操作" width="120">
      <template #default="scope">
        <el-button link type="primary" @click="startRename(scope.row)">改名</el-button>
        <el-popconfirm
          v-if="admin && scope.row.status === 3"
          cancel-button-text="取消"
          confirm-button-text="确定"
          :title="`确认删除子任务“${scope.row.name}”吗？删除后可在回收站恢复。`"
          width="280"
          @confirm="handleRecycle(scope.row)"
        >
          <template #reference><el-button link type="danger">删除</el-button></template>
        </el-popconfirm>
      </template>
    </el-table-column>
  </el-table>
  <el-empty v-if="!loading && subtaskList.length === 0" :image-size="56" description="暂无子任务" />
</template>
