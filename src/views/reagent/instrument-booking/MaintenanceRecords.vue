<template>
  <el-table v-loading="loading" :data="visible" stripe empty-text="没有匹配的执行记录">
    <el-table-column label="完成日期" prop="done" width="118" />
    <el-table-column label="仪器" min-width="190"
      ><template #default="{ row }"
        ><el-link type="primary" @click="emit('detail', row.device.id)">{{
          row.device.code
        }}</el-link>
        {{ row.device.name }}</template
      ></el-table-column
    >
    <el-table-column label="检查项目" prop="task" min-width="115" />
    <el-table-column label="结果" min-width="110"
      ><template #default="{ row }"
        ><el-tag
          :type="row.result === '合格' ? 'success' : row.result === '不合格' ? 'danger' : 'info'"
          >{{ row.result }}</el-tag
        ></template
      ></el-table-column
    >
    <el-table-column label="执行人或机构" prop="performer" min-width="126" />
    <el-table-column label="下次到期" prop="next_due" width="115" />
    <el-table-column label="登记人" prop="nickname" width="99" />
    <el-table-column label="备注" prop="notes" min-width="150" show-overflow-tooltip />
    <el-table-column label="报告" width="70"
      ><template #default="{ row }"
        ><el-link v-if="safe(row.attachment)" :href="row.attachment" target="_blank"
          >查看</el-link
        ></template
      ></el-table-column
    >
  </el-table>
  <el-pagination
    v-model:current-page="page"
    v-model:page-size="size"
    :page-sizes="[20, 50, 100]"
    :total="matches.length"
    layout="total,sizes,prev,pager,next,jumper"
    style="margin-top: 14px; flex-wrap: wrap"
  />
</template>
<script setup lang="ts">
import request from '@/config/axios'
import type { Report } from './excel'
type Device = { id: number; code: string; name: string }
type EventRow = {
  instrument_id: number
  task: string
  done: string
  result: string
  performer?: string
  nickname?: string
  notes?: string
  attachment?: string
  next_due?: string
}
const props = defineProps<{
  devices: Device[]
  filters: { range: string[]; task: string; result: string; person: string }
}>()
const emit = defineEmits<{ detail: [id: number] }>()
const records = ref<EventRow[]>([])
const page = ref(1),
  size = ref(20),
  loading = ref(false)
const taskNames = computed(() => [
  ...new Set(records.value.filter((e) => e.task !== '状态变更').map((e) => e.task))
])
const results = computed(() => [
  ...new Set(records.value.filter((e) => e.task !== '状态变更').map((e) => e.result))
])
const safe = (url?: string) => !!url && /^(https?:\/\/|\/[^/])/i.test(url)
const matches = computed(() => {
  const byId = new Map(props.devices.map((d) => [d.id, d]))
  const key = props.filters.person.trim().toLowerCase()
  return records.value
    .filter(
      (e) =>
        e.task !== '状态变更' &&
        byId.has(e.instrument_id) &&
        (!props.filters.task || e.task === props.filters.task) &&
        (!props.filters.result || e.result === props.filters.result) &&
        (!props.filters.range?.length ||
          (e.done >= props.filters.range[0] && e.done <= props.filters.range[1])) &&
        [e.performer, e.nickname].join(' ').toLowerCase().includes(key)
    )
    .map((e) => ({ ...e, device: byId.get(e.instrument_id)! }))
})
const visible = computed(() =>
  matches.value.slice((page.value - 1) * size.value, page.value * size.value)
)
watch([matches, size], () => {
  page.value = 1
})
let sequence = 0
async function load() {
  const id = ++sequence
  loading.value = true
  try {
    const data = await request.get<EventRow[]>({ url: '/reagent/instrument-booking/events' })
    if (id === sequence) records.value = data
  } finally {
    if (id === sequence) loading.value = false
  }
}
function report(): Report {
  return {
    title: '维护记录',
    columns: [
      '仪器编号',
      '仪器名称',
      '完成日期',
      '检查项目',
      '结果',
      '执行人或机构',
      '下次到期',
      '登记人',
      '备注',
      '报告地址'
    ],
    rows: matches.value.map((e) => [
      e.device.code,
      e.device.name,
      e.done,
      e.task,
      e.result,
      e.performer,
      e.next_due,
      e.nickname,
      e.notes,
      e.attachment
    ])
  }
}
defineExpose({
  report,
  taskNames,
  results,
  load,
  loading,
  count: computed(() => matches.value.length)
})
onMounted(load)
</script>
