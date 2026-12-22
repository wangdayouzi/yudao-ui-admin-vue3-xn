<script setup lang="ts">
import { ElMessage } from 'element-plus'
import type { PlanRow } from './plan'
import { UserSelectV2 } from '@/views/system/user/components'
const rows = defineModel<PlanRow[]>({ required: true })
import dayjs from 'dayjs'
const props = defineProps<{ preview?: boolean; start?: Date | string | number }>()
const roles = computed(() => [
  ...new Set(
    rows.value
      .flatMap((r) => [r.role?.trim(), r.reviewRole?.trim()])
      .filter((v): v is string => !!v)
  )
])
const selected = ref<Record<string, number | undefined>>(Object.create(null))
function assign(role: string, value?: number | string | number[]) {
  const uid = Number(Array.isArray(value) ? value[0] : value) || undefined
  for (const row of rows.value) {
    if (row.role?.trim() === role) row.assignee = uid
    if (row.reviewRole?.trim() === role) row.reviewer = uid
  }
}
function dateFor(days?: number) {
  return days == null
    ? '不排期'
    : dayjs(props.start || undefined)
        .add(days, 'day')
        .format('YYYY-MM-DD')
}
function remove(index: number) {
  if (rows.value.some((r) => r.parentNo === index + 1)) {
    ElMessage.warning('请先调整或移除子任务')
    return
  }
  rows.value.splice(index, 1)
  rows.value.forEach((r) => {
    if (r.parentNo && r.parentNo > index + 1) r.parentNo--
  })
}
function move(index: number, delta: number) {
  const next = rows.value.slice()
  const parents = next.map((r) => (r.parentNo ? next[r.parentNo - 1] : undefined))
  const old = next.slice()
  next.splice(index + delta, 0, ...next.splice(index, 1))
  const order = next.map((r) => parents[old.indexOf(r)])
  if (order.some((parent, i) => parent && next.indexOf(parent) >= i)) {
    ElMessage.warning('子任务必须排在父任务后面')
    return
  }
  next.forEach((r, i) => {
    r.parentNo = order[i] ? next.indexOf(order[i]!) + 1 : undefined
  })
  rows.value = next
}
import { getAllPageItems } from '@/utils'
import { getProjectPage, type PmsProjectRespVO } from '@/api/pms/pm/project'
import { getWorkItemPage, type PmsWorkItemRespVO } from '@/api/pms/pm/workitem'
const projects = ref<PmsProjectRespVO[]>([])
const source = ref<number>()
async function sources(show: boolean) {
  if (show)
    projects.value = await getAllPageItems<PmsProjectRespVO>((pageNo, pageSize) =>
      getProjectPage({ pageNo, pageSize, status: 1 })
    )
}
async function copyPlan(projectId: number, start?: Date) {
  try {
    const tasks = await getAllPageItems<PmsWorkItemRespVO>((pageNo, pageSize) =>
      getWorkItemPage({ projectId, pageNo, pageSize, type: 3, lifecycleStatus: 1 })
    )
    const people = new Map<number, string>()
    function roleFor(user?: number) {
      if (!user) return undefined
      if (!people.has(user)) people.set(user, '角色 ' + (people.size + 1))
      return people.get(user)
    }
    const seen = new Map<number, number>()
    const plan: PlanRow[] = []
    const byId = new Map(tasks.map((t) => [t.id, t]))
    function visit(task: PmsWorkItemRespVO) {
      if (seen.has(task.id)) return
      seen.set(task.id, 0)
      const parent = task.parentId && byId.get(task.parentId)
      if (parent) visit(parent)
      plan.push({
        name: task.name,
        role: roleFor(task.assigneeUserId),
        days:
          task.endTime && start
            ? Math.max(
                0,
                dayjs(task.endTime).startOf('day').diff(dayjs(start).startOf('day'), 'day')
              )
            : undefined,
        phase: task.iterationName || undefined,
        parentNo: parent ? seen.get(parent.id) || undefined : undefined,
        milestone: task.milestone,
        requireFile: task.requireFile,
        reviewRole: roleFor(task.reviewerId)
      })
      seen.set(task.id, plan.length)
    }
    start =
      start ||
      projects.value.find((p) => p.id === projectId)?.startTime ||
      tasks.find((t) => t.startTime)?.startTime ||
      new Date()
    tasks.sort((a, b) => a.serialNumber - b.serialNumber).forEach(visit)
    if (!plan.length) {
      ElMessage.warning('没有可导入的任务')
      return
    }
    if (rows.value.length)
      await ElMessageBox.confirm(
        '用该项目中可见的 ' +
          plan.length +
          ' 条任务替换当前计划？保留阶段、层级、相对日期和交付要求，请重新分配角色。',
        '复制项目计划'
      )
    rows.value = plan
  } finally {
    source.value = undefined
  }
}
defineExpose({ copyPlan })
</script>
<template>
  <section class="mb-16px">
    <div v-if="!preview" class="flex items-center justify-between gap-12px">
      <el-select
        class="!w-245px"
        v-model="source"
        filterable
        placeholder="从已有项目复制计划"
        @visible-change="sources"
        @change="copyPlan($event)"
      >
        <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id" />
      </el-select>
      <el-button type="primary" plain @click="rows.push({ name: '', phase: rows.at(-1)?.phase })"
        >＋ 添加任务</el-button
      >
    </div>
    <template v-else>
      <strong>分配项目角色</strong>
      <p>同一角色只需选择一次，每条任务仍可单独调整。未分配的任务由创建人负责。</p>
      <div class="grid grid-cols-3 gap-12px">
        <div v-for="role in roles" :key="role"
          ><div class="mb-4px">{{ role }}</div>
          <UserSelectV2
            v-model="selected[role]"
            :multiple="false"
            placeholder="选择成员"
            @update:model-value="assign(role, $event)"
        /></div>
      </div>
    </template>
    <p class="text-13px"
      >{{ rows.length }} 项任务 · {{ rows.filter((r) => r.milestone).length }} 个里程碑 ·
      {{ rows.filter((r) => r.reviewRole).length }} 项验收　{{
        preview
          ? '按 ' + dateFor(0) + ' 起算，截止时间为 17:00'
          : '截止天数从项目开始日计算，0 为当天，留空不排期'
      }}</p
    >
    <el-table :data="rows" max-height="420" border empty-text="点击添加任务，或从项目复制计划">
      <el-table-column type="index" width="44" />
      <el-table-column label="阶段 / 任务" min-width="184"
        ><template #default="{ row, $index }">
          <el-input v-model="row.phase" clearable placeholder="阶段（可选）" maxlength="100" />
          <el-input v-model="row.name" placeholder="任务名称" maxlength="100" />
          <el-select
            v-if="$index"
            v-model="row.parentNo"
            clearable
            placeholder="一级任务"
            :disabled="rows.some((r) => r.parentNo === $index + 1)"
          >
            <el-option
              v-for="(p, i) in rows.slice(0, $index)"
              :key="i"
              :disabled="!!p.parentNo"
              :label="'隶属 ' + p.name"
              :value="i + 1"
            />
          </el-select> </template
      ></el-table-column>
      <el-table-column label="执行 / 验收" min-width="180"
        ><template #default="{ row }">
          <template v-if="preview">
            <UserSelectV2
              :multiple="false"
              v-model="row.assignee"
              :placeholder="row.role || '默认创建人'"
            />
            <UserSelectV2
              :multiple="false"
              v-model="row.reviewer"
              :placeholder="row.reviewRole || '无需验收'"
            />
          </template>
          <template v-else
            ><el-input v-model="row.role" maxlength="50" placeholder="执行角色" /><el-input
              v-model="row.reviewRole"
              maxlength="50"
              placeholder="验收角色（留空免验收）"
          /></template> </template
      ></el-table-column>
      <el-table-column label="截止天数" width="142"
        ><template #default="{ row }">
          <el-input-number
            v-model="row.days"
            :min="0"
            :max="36500"
            :precision="0"
            :controls="false"
            placeholder="不排期"
            class="!w-full"
          />
          <div v-if="preview">{{ dateFor(row.days) }}</div>
        </template></el-table-column
      >
      <el-table-column label="交付要求" width="115"
        ><template #default="{ row }">
          <el-checkbox v-model="row.milestone">里程碑</el-checkbox>
          <el-checkbox v-model="row.requireFile">需文件</el-checkbox>
        </template></el-table-column
      >
      <el-table-column v-if="!preview" label="操作" width="118"
        ><template #default="{ $index }">
          <el-button link :disabled="!$index" @click="move($index, -1)">上移</el-button>
          <el-button link :disabled="$index === rows.length - 1" @click="move($index, 1)"
            >下移</el-button
          >
          <div><el-button link type="danger" @click="remove($index)">移除</el-button></div>
        </template></el-table-column
      >
    </el-table>
  </section>
</template>
