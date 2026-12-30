<script setup lang="ts">
import { ElMessage } from 'element-plus'
import type { PlanRow } from './plan'
import { UserDialogSelect } from '@/views/system/user/components'
const rows = defineModel<PlanRow[]>({ required: true })
import dayjs from 'dayjs'
import FieldValues from '../../../FieldValues.vue'
import type { Field } from '../../../fields'
function suggestCategories(query: string, done: (items: { value: string }[]) => void) {
  const names = new Map<string, string>()
  for (const row of rows.value) {
    const name = row.phase?.trim()
    if (name && name.toLowerCase().includes(query.trim().toLowerCase()))
      names.set(name.toLowerCase(), name)
  }
  done(Array.from(names.values(), (value) => ({ value })))
}
const specific = computed(() =>
  (JSON.parse(props.schema || '[]') as Field[]).filter((f) => f.selectedOnly && !f.disabled)
)
const props = defineProps<{
  schema?: string
  states?: { code: string; name: string; review?: boolean; handlerRole?: string }[]
  preview?: boolean
  start?: Date | string | number
}>()
const perTask = computed(() => props.states?.filter((x) => x.review && x.handlerRole == null) || [])
function setHandler(row: PlanRow, key: string, id?: number | string | number[]) {
  row.handlers ||= {}
  const value = Number(Array.isArray(id) ? id[0] : id)
  if (value) row.handlers[key] = value
  else delete row.handlers[key]
}
function setRole(row: PlanRow, key: string, value: string) {
  row.handlerRoles ||= {}
  if (value) row.handlerRoles[key] = value
  else delete row.handlerRoles[key]
}
const roles = computed(() => [
  ...new Set(
    rows.value
      .flatMap((r) => [r.role?.trim(), ...Object.values(r.handlerRoles || {}).map((x) => x.trim())])
      .filter((v): v is string => !!v)
  )
])
const selected = ref<Record<string, number | undefined>>(Object.create(null))
function assign(role: string, value?: number | string | number[]) {
  const uid = Number(Array.isArray(value) ? value[0] : value) || undefined
  for (const row of rows.value) {
    if (row.role?.trim() === role) row.assignee = uid
    for (const [key, label] of Object.entries(row.handlerRoles || {}))
      if (label.trim() === role) setHandler(row, key, uid)
  }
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
    function roleFor(user?: number, label = '执行人') {
      if (!user) return undefined
      if (!people.has(user)) people.set(user, label + ' ' + (people.size + 1))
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
        priority: task.priority,
        fieldKeys: props.schema ? task.fieldKeys : undefined,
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
        handlerRoles: Object.fromEntries(
          Object.entries(JSON.parse(task.taskHandlers || '{}')).map(([key, id]) => [
            key,
            roleFor(Number(id), '处理人') || '处理人'
          ])
        )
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
          ' 条任务替换当前计划？保留分类、层级和相对日期，请重新分配角色。',
        '复制项目计划'
      )
    rows.value = plan
  } finally {
    source.value = undefined
  }
}
function due(days?: number) {
  if (days == null) return '不排期'
  if (props.preview && props.start)
    return dayjs(Number(props.start) || props.start)
      .add(days, 'day')
      .format('YYYY-MM-DD')
  return days === 0 ? '开始当天' : '开始后 ' + days + ' 天'
}
const editing = ref<PlanRow>()
const ids = new WeakMap<PlanRow, number>()
let counter = 0
function rowKey(row: PlanRow) {
  if (!ids.has(row)) ids.set(row, ++counter)
  return ids.get(row)!
}
const root = ref<HTMLElement>()
function reveal(i: number) {
  editing.value = rows.value[i]
  nextTick(() =>
    root.value?.querySelector('[data-editing=true]')?.scrollIntoView({ block: 'nearest' })
  )
}
function addTask() {
  rows.value.push({ name: '', phase: rows.value.at(-1)?.phase })
  reveal(rows.value.length - 1)
  nextTick(() => root.value?.querySelector<HTMLInputElement>('[data-editing=true] input')?.focus())
}
function missingHandler(row: PlanRow) {
  return props.preview && Object.keys(row.handlerRoles || {}).some((k) => !row.handlers?.[k])
}
defineExpose({ copyPlan, reveal })
</script>
<template>
  <section ref="root" class="plan">
    <div v-if="preview && roles.length" class="roles">
      <div class="mb-10px"
        ><b>按角色分派</b
        ><span class="hint">　选择一次，同一角色的任务自动分派，可逐项调整。</span></div
      >
      <div class="grid-fields">
        <div v-for="role in roles" :key="role"
          ><div class="label">{{ role }}</div>
          <UserDialogSelect
            v-model="selected[role]"
            :multiple="false"
            placeholder="选择成员"
            @update:model-value="assign(role, $event)"
          />
        </div> </div
    ></div>
    <div class="toolbar">
      <b>任务计划 · {{ rows.length }} 项</b>
      <span v-if="preview" class="hint"
        >未分派 {{ rows.filter((r) => !r.assignee).length }} 项</span
      >
      <div class="flex-1"></div>
      <el-select
        v-if="!preview"
        class="!w-200px"
        v-model="source"
        filterable
        placeholder="从已有项目复制"
        @visible-change="sources"
        @change="copyPlan($event)"
      >
        <el-option v-for="p in projects" :key="p.id" :label="p.name" :value="p.id"
      /></el-select>
      <el-button type="primary" plain @click="addTask">＋ 添加任务</el-button>
    </div>
    <div v-if="!rows.length" class="empty"
      >暂无任务，可直接保存{{ preview ? '项目' : '模板' }}，也可以添加任务。</div
    >
    <div v-if="rows.length" class="line heading"
      ><span>任务名称</span><span>{{ preview ? '负责人' : '执行角色' }}</span
      ><span>截止日期</span><span></span
    ></div>
    <div v-for="(row, i) in rows" :key="rowKey(row)" class="entry" :data-editing="editing === row">
      <div class="line">
        <div class="summary" :class="{ indent: row.parentNo }">
          <el-button
            link
            class="task-title"
            @click="editing === row ? (editing = undefined) : reveal(i)"
            >{{ row.parentNo ? '↳ ' : '' }}{{ row.name || '未命名任务' }}</el-button
          >
          <div class="hint" v-if="row.phase || row.handlerRoles || row.fieldKeys">
            {{
              [
                row.phase,
                Object.values(row.handlerRoles || {}).join('、'),
                JSON.parse(row.fieldKeys || '[]').length ? '业务字段' : ''
              ]
                .filter(Boolean)
                .join(' · ')
            }}
            <span class="warn" v-if="missingHandler(row)"> 待选处理人</span>
          </div></div
        >
        <UserDialogSelect
          v-if="preview"
          :multiple="false"
          v-model="row.assignee"
          :placeholder="row.role || '未分派'"
        />
        <span v-else>{{ row.role || '未指定' }}</span>
        <span>{{ row.fixedDate ? row.fixedDate + ' 17:00' : due(row.days) }}</span>
        <el-button
          type="primary"
          link
          @click="editing === row ? (editing = undefined) : reveal(i)"
          >{{ editing === row ? '收起' : '调整' }}</el-button
        >
      </div>
      <div v-if="editing === row" class="details">
        <div class="grid-fields">
          <div
            ><div class="label">任务名称</div
            ><el-input v-model="row.name" placeholder="填写任务名称" maxlength="100"
          /></div>
          <div
            ><div class="label">分类</div
            ><el-autocomplete
              class="w-full"
              v-model="row.phase"
              :fetch-suggestions="suggestCategories"
              placeholder="选择或输入分类（选填）"
              clearable
              maxlength="100"
          /></div>
          <div
            ><div class="label">开始后几天截止（0 为当天）</div
            ><el-input-number
              v-model="row.days"
              :disabled="!!row.fixedDate"
              :min="0"
              :max="36500"
              :precision="0"
              :controls="false"
              placeholder="不排期"
              class="!w-full"
          /></div>
          <div v-if="preview">
            <div class="label">固定截止日期（清空后跟随起算日）</div>
            <el-date-picker
              class="!w-full"
              v-model="row.fixedDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="跟随起算日"
            />
          </div>
          <div v-if="!preview"
            ><div class="label">执行角色</div
            ><el-input v-model="row.role" placeholder="例如 设备管理员" maxlength="50"
          /></div>
          <div v-for="state in perTask" :key="state.code">
            <div class="label"
              >{{ state.name }} · {{ preview ? '处理人' : '处理角色'
              }}{{ preview && row.handlerRoles?.[state.code] ? ' *' : '' }}</div
            >
            <UserDialogSelect
              v-if="preview"
              :multiple="false"
              :model-value="row.handlers?.[state.code]"
              @update:model-value="setHandler(row, state.code, $event)"
              :placeholder="row.handlerRoles?.[state.code] || '按需指定'"
            />
            <el-input
              v-else
              :model-value="row.handlerRoles?.[state.code]"
              @update:model-value="setRole(row, state.code, $event)"
              placeholder="例如 采购员"
              maxlength="50"
            />
          </div>
          <div v-if="i"
            ><div class="label">父任务</div
            ><el-select
              v-model="row.parentNo"
              clearable
              placeholder="无"
              :disabled="rows.some((r) => r.parentNo === i + 1)"
            >
              <el-option
                v-for="(p, index) in rows.slice(0, i)"
                :key="index"
                :disabled="!!p.parentNo"
                :label="p.name"
                :value="index + 1" /></el-select
          ></div>
          <div
            ><div class="label">优先级</div
            ><el-select v-model="row.priority" placeholder="中"
              ><el-option
                v-for="(label, index) in ['低', '中', '高']"
                :key="index"
                :label="label"
                :value="index + 1" /></el-select
          ></div>
          <div v-if="specific.length && !preview"
            ><div class="label">业务字段</div
            ><el-select
              multiple
              placeholder="选择适用字段"
              :model-value="JSON.parse(row.fieldKeys || '[]')"
              @update:model-value="row.fieldKeys = JSON.stringify($event)"
              ><el-option
                v-for="f in specific"
                :key="f.id"
                :label="f.name"
                :value="f.id" /></el-select
          ></div>
        </div>
        <el-input class="my-12px" v-model="row.description" placeholder="补充任务说明（选填）" />
        <FieldValues
          v-if="preview"
          v-model="row.fieldValues"
          :schema="schema"
          scope="task"
          stage="create"
          :keys="row.fieldKeys"
        />
        <div class="toolbar"
          ><el-button link :disabled="!i" @click="move(i, -1)">上移</el-button
          ><el-button link :disabled="i === rows.length - 1" @click="move(i, 1)">下移</el-button>
          <el-button link type="danger" @click="remove(i)">移除</el-button
          ><div class="flex-1"></div>
          <el-button type="primary" plain size="small" @click="editing = undefined"
            >完成调整</el-button
          ></div
        >
      </div>
    </div>
  </section>
</template>
<style scoped>
.plan {
  font-size: 14px;
  color: var(--el-text-color-regular);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin: 14px 0;
}
.roles,
.details,
.heading,
.empty {
  background: var(--el-fill-color-light);
  border-radius: 6px;
}
.roles,
.details,
.empty {
  padding: 15px;
}
.grid-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(205px, 100%), 1fr));
  gap: 12px 18px;
  align-items: end;
}
.label {
  font-size: 13px;
  margin-bottom: 6px;
}
.hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(150px, 24%) 120px 48px;
  align-items: center;
  gap: 14px;
  padding: 12px;
}
.line > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.heading {
  font-size: 13px;
  padding-block: 9px;
}
.entry {
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.details .toolbar {
  margin-bottom: 0;
}
.indent {
  padding-left: 14px;
}
.task-title {
  white-space: normal;
  text-align: left;
  color: var(--el-text-color-primary);
  line-height: 1.5;
  max-width: 100%;
}
.warn {
  color: var(--el-color-danger);
}
@media (max-width: 650px) {
  .heading {
    display: none;
  }
  .line {
    grid-template-columns: 1fr 1fr;
  }
  .indent {
    padding-left: 4px;
  }
}
</style>
