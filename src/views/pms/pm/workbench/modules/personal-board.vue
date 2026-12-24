<script setup lang="ts">
import { handlerLabel } from '../../handlers'
import type { PmsWorkbenchWorkItemRespVO as Task } from '@/api/pms/pm/workbench'
import type { PmsWorkItemStatusRespVO as Status } from '@/api/pms/pm/workitem/status'
import { useStorage } from '@vueuse/core'
import StatusDot from '../../StatusDot.vue'
import BoardChildren from '../../BoardChildren.vue'
import { buildTaskTree } from '../../taskTree'
import dayjs from 'dayjs'

const props = defineProps<{
  items: Task[]
  statuses: Record<string, Status[]>
  busy: boolean
  user: number
  lock: (item: Task) => boolean
  blocked: (item: Task, status: Status) => boolean
}>()
const emit = defineEmits<{ change: [item: Task, target: number]; open: [item: Task] }>()
const keyFor = (item: Task) => item.projectId + '-' + item.type
const order = useStorage<Record<string, number[]>>('pms.board.order.' + props.user, {})
const children = computed(() => buildTaskTree(props.items).children)
const visibleParents = computed(() => new Map(props.items.map((item) => [item.id, item.name])))
const groups = computed(() => {
  const projects = new Map<string, Task[]>()
  for (const item of props.items) {
    const key = keyFor(item)
    if (!projects.has(key)) projects.set(key, [])
    projects.get(key)!.push(item)
  }
  return Array.from(projects, ([key, items]) => {
    const options = [...(props.statuses[key] || [])].sort((a, b) => a.sort - b.sort)
    const columns = options.map((status) => {
      const id = key + '-' + status.id
      const ranks = new Map((order.value[id] || []).map((n, i) => [n, i]))
      const cards = items.filter((i) => i.statusId === status.id)
      cards.sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity))
      return { id, status, cards }
    })
    const unknown = items.filter((item) => !options.some((s) => s.id === item.statusId))
    return { key, project: items[0].projectName, options, columns, unknown, count: items.length }
  })
})
const active = ref<Task>()
const over = ref('')
const before = ref<number>()
function clear() {
  active.value = undefined
  over.value = ''
  before.value = undefined
}
watch(() => props.items, clear)
function start(e: DragEvent, item: Task) {
  if (props.busy || props.lock(item)) {
    e.preventDefault()
    return
  }
  active.value = item
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', item.name)
  }
}
function canDrop(key: string, status: Status) {
  const task = active.value
  return (
    !!task &&
    !props.busy &&
    key === keyFor(task) &&
    !props.lock(task) &&
    (task.statusId === status.id || !props.blocked(task, status))
  )
}
function hover(e: DragEvent, key: string, status: Status, id: string) {
  if (!canDrop(key, status)) return
  e.preventDefault()
  over.value = id
  const cards = Array.from(
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-task]')
  )
  const next = cards.find((card) => {
    const rect = card.getBoundingClientRect()
    return e.clientY < rect.top + rect.height / 2
  })
  before.value = next ? Number(next.dataset.task) : undefined
}
function drop(key: string, status: Status, id: string, cards: Task[]) {
  const task = active.value
  const anchor = before.value
  const allowed = canDrop(key, status) && over.value === id
  clear()
  if (!task || !allowed) return
  if (task.statusId !== status.id) {
    emit('change', task, status.id)
    return
  }
  if (anchor === task.id) return
  const ids = cards.map((t) => t.id).filter((n) => n !== task.id)
  ids.splice(anchor == null ? ids.length : ids.indexOf(anchor), 0, task.id)
  const current = new Set(ids)
  const stored = order.value[id] || []
  let cursor = 0
  const sorted = stored.map((n) => (current.has(n) ? ids[cursor++] : n))
  order.value[id] = sorted.concat(ids.slice(cursor))
}
</script>
<template>
  <div class="personal-board">
    <el-empty v-if="!items.length && !busy" description="暂无符合条件的任务" />
    <section v-for="group in groups" :key="group.key">
      <header
        ><strong>{{ group.project }}</strong
        ><span>{{ group.count }} 项任务</span></header
      >
      <div v-if="group.unknown.length" class="mb-12px">
        状态配置已变化，请刷新。
        <el-button
          v-for="item in group.unknown"
          :key="item.id"
          link
          type="primary"
          @click="emit('open', item)"
          >{{ item.name }}</el-button
        >
      </div>
      <div class="lanes">
        <div
          v-for="col in group.columns"
          :key="col.id"
          class="lane"
          :class="{ over: over === col.id, blocked: active && !canDrop(group.key, col.status) }"
          @dragover="hover($event, group.key, col.status, col.id)"
          @dragleave="
            !($event.currentTarget as HTMLElement).contains($event.relatedTarget as Node | null) &&
            (over = '')
          "
          @drop.prevent="drop(group.key, col.status, col.id, col.cards)"
        >
          <div class="heading"
            ><StatusDot
              :color="col.status.color"
              :type="col.status.statusType"
              :name="col.status.name"
            />{{ col.status.name
            }}<small v-if="col.status.handlerMode">{{
              col.status.handlerMode === 'TASK' ? '按任务指定' : '统一处理人'
            }}</small
            ><span>{{ col.cards.length }}</span></div
          >
          <article
            v-for="item in col.cards"
            :key="item.id"
            :data-task="item.id"
            :draggable="!busy && !lock(item)"
            :class="{
              moving: active?.id === item.id,
              insert: over === col.id && before === item.id
            }"
            @dragstart="start($event, item)"
            @dragend="clear"
          >
            <div v-if="item.parentId" class="text-12px text-gray-500 mb-6px"
              >↳ {{ visibleParents.get(item.parentId) || '子任务' }}</div
            >
            <button class="name" @click="emit('open', item)">{{ item.name }}</button>
            <el-tag v-if="handlerLabel(item)" type="warning" size="small">{{
              handlerLabel(item)
            }}</el-tag>
            <div class="meta"
              ><span>#{{ item.serialNumber }}</span
              ><span v-if="item.priority === 3" class="urgent">高优先级</span>
              <span
                v-if="item.endTime"
                :class="{ urgent: item.status !== 3 && dayjs(item.endTime).isBefore(dayjs()) }"
                >{{ dayjs(item.endTime).format('MM月DD日') }} 截止</span
              ></div
            >
            <footer
              ><span>{{ item.assigneeUserName || '未分派' }}</span>
              <span v-if="item.summaryTask">自动汇总</span>
            </footer>
            <BoardChildren v-if="item.summaryTask" :items="children.get(item.id)" />
          </article>
          <div v-if="!col.cards.length" class="empty">拖到这里</div>
          <div v-if="over === col.id && !before" class="insert"></div>
        </div> </div
    ></section>
  </div>
</template>
<style scoped lang="scss">
section + section {
  margin-top: 24px;
}
header,
.heading,
footer,
.meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  margin: 16px 0 10px;
  font-size: 15px;
}
header span,
.heading span,
footer,
.meta,
.empty {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.lanes {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(244px, 1fr);
  gap: 14px;
  overflow-x: auto;
  padding-bottom: 10px;
}
.lane {
  padding: 12px;
  min-height: 175px;
  border: 1px solid transparent;
  background: var(--el-fill-color-light);
  border-radius: 8px;
}
.heading {
  font-weight: 600;
  margin-bottom: 12px;
}
article {
  background: var(--el-bg-color);
  padding: 14px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  margin-bottom: 10px;
  box-shadow: 0 2px 4px #172c5010;
}
article[draggable='true'] {
  cursor: grab;
}
.name {
  display: block;
  color: var(--el-text-color-primary);
  font: inherit;
  font-weight: 500;
  text-align: left;
  overflow-wrap: anywhere;
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
}
.name:hover {
  color: var(--el-color-primary);
}
.meta {
  margin: 10px 0;
  flex-wrap: wrap;
}
footer {
  justify-content: space-between;
}
.urgent {
  color: var(--el-color-danger);
}
.over {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.blocked,
.moving {
  opacity: 0.52;
}
.insert {
  box-shadow: 0 -3px var(--el-color-primary);
}
.empty {
  text-align: center;
  border: 1px dashed var(--el-border-color);
  padding: 30px 0;
  border-radius: 6px;
}
</style>
