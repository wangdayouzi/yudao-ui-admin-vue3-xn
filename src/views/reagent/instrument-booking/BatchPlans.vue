<template>
  <el-dialog
    :model-value="true"
    :title="copyOnly ? '复制同类仪器计划至 ' + selected[0]?.code : '批量维护计划'"
    width="min(940px,96vw)"
    top="5vh"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <div class="batch">
      <div v-if="!copyOnly" class="line">
        <el-radio-group v-model="action">
          <el-radio-button value="create">新增计划</el-radio-button>
          <el-radio-button value="edit">修改已有计划</el-radio-button>
        </el-radio-group>
        <el-divider direction="vertical" />
        <el-radio-group v-model="scope">
          <el-radio-button value="category">按分类</el-radio-button>
          <el-radio-button value="filtered">当前筛选</el-radio-button>
          <el-radio-button v-if="selected.length" value="selected">已勾选</el-radio-button>
        </el-radio-group>
      </div>
      <div class="line">
        <el-select
          v-if="scope === 'category'"
          v-model="category"
          filterable
          placeholder="选择仪器分类"
          style="width: 240px"
        >
          <el-option v-for="c in categoryOptions" :key="c.key" :value="c.key" :label="c.label" />
        </el-select>
        <span v-if="scope === 'category'">本次按整个分类处理，不沿用列表的其他筛选。</span>
        <span v-else-if="scope === 'filtered'">包含当前筛选的所有页。</span>
        <span>{{ devicesInScope.length }} 台仪器，已排除退役、转移设备</span>
      </div>
      <template v-if="create">
        <div class="line">
          <el-select
            v-model="source"
            filterable
            placeholder="从同类仪器复制启用的计划"
            no-data-text="没有可复制的同类计划"
            style="width: 310px"
            @change="copyRules"
          >
            <el-option
              v-for="d in sources"
              :key="d.id"
              :value="d.id"
              :label="d.code + ' · ' + d.name"
            />
          </el-select>
          <span>复用项目、周期和预约限制，首次到期日请单独设置。</span>
        </div>
        <div v-for="(r, i) in rules" :key="i" class="line">
          <el-select
            v-model="r.task"
            filterable
            allow-create
            default-first-option
            placeholder="选择或输入检查项目"
            style="width: 195px"
          >
            <el-option v-for="t in tasks" :key="t" :value="t" />
          </el-select>
          <el-input-number
            v-if="r.unit !== '不定期'"
            v-model="r.period"
            :min="1"
            :max="9999"
            :precision="0"
            controls-position="right"
            style="width: 100px"
          />
          <el-select v-model="r.unit" style="width: 95px"
            ><el-option v-for="u in units" :key="u" :value="u"
          /></el-select>
          <el-date-picker
            v-model="r.due"
            value-format="YYYY-MM-DD"
            placeholder="首次到期（可空）"
            style="width: 178px"
          />
          <el-checkbox v-model="r.blocking">逾期限制预约</el-checkbox>
          <el-button v-if="rules.length > 1" link @click="rules.splice(i, 1)">移除</el-button>
        </div>
        <div class="line"
          ><el-button link type="primary" @click="rules.push(newRule())">＋ 添加检查项目</el-button
          >新计划默认启用，同名计划含已暂停的计划均跳过。</div
        >
      </template>
      <template v-else>
        <div class="line">
          <el-select
            v-model="editTasks"
            multiple
            collapse-tags
            collapse-tags-tooltip
            filterable
            placeholder="选择要修改的检查项目"
            style="width: 310px"
          >
            <el-option v-for="t in existingTasks" :key="t" :value="t" />
          </el-select>
          <span>只修改下方指定的字段，不补建缺少的计划。</span>
        </div>
        <div class="line">
          <el-checkbox v-model="changePeriod">修改周期</el-checkbox>
          <template v-if="changePeriod">
            <el-input-number
              v-if="patch.unit !== '不定期'"
              v-model="patch.period"
              :min="1"
              :max="9999"
              :precision="0"
              style="width: 120px"
            />
            <el-select v-model="patch.unit" style="width: 95px"
              ><el-option v-for="u in units" :key="u" :value="u"
            /></el-select>
          </template>
          <el-date-picker
            v-model="patch.due"
            value-format="YYYY-MM-DD"
            placeholder="保留各自到期日"
            style="width: 172px"
          />
          <el-select v-model="active" style="width: 142px"
            ><el-option label="保留启停状态" value="keep" /><el-option
              label="启用计划"
              value="yes" /><el-option label="暂停计划" value="no"
          /></el-select>
          <el-select v-model="blocking" style="width: 162px"
            ><el-option label="保留预约限制" value="keep" /><el-option
              label="逾期限制预约"
              value="yes" /><el-option label="逾期不限制预约" value="no"
          /></el-select>
        </div>
      </template>
      <div class="line"
        ><strong>变更预览</strong> {{ affected }} 台 · {{ changes.length }} 条将{{
          create ? '新增' : '修改'
        }}
        · {{ skipped }} 条{{ create ? '已存在' : '无变化' }} · 已排除
        {{ preview.result.length - changes.length }} 条
        <el-button v-if="excluded.size" link type="primary" @click="excluded.clear()"
          >恢复排除项</el-button
        >
      </div>
      <el-alert v-if="error" :title="error" :closable="false" type="warning" />
      <el-table
        :data="visible"
        size="small"
        max-height="275"
        stripe
        empty-text="暂无变更，请选择仪器范围、检查项目和修改内容"
      >
        <el-table-column label="仪器" min-width="170"
          ><template #default="{ row }"
            >{{ row.device.code }} · {{ row.device.name }}</template
          ></el-table-column
        >
        <el-table-column label="检查项目" prop="task" min-width="120" />
        <el-table-column v-if="!create" label="修改前" min-width="194" prop="before" />
        <el-table-column :label="create ? '新增内容' : '修改后'" min-width="194" prop="after" />
        <el-table-column width="65"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="excluded.add(row.key)"
              >排除</el-button
            ></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-if="changes.length > 10"
        v-model:current-page="page"
        :page-size="10"
        layout="prev,pager,next"
        :total="changes.length"
      />
    </div>
    <template #footer
      ><el-button :disabled="saving" @click="emit('close')">取消</el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="!!error || !changes.length"
        @click="submit"
        >确认{{ create ? '新增' : '修改' }} {{ changes.length }} 条</el-button
      ></template
    >
  </el-dialog>
</template>
<script setup lang="ts">
import request from '@/config/axios'
type Device = { id: number; name: string; code: string; category: string; state: string }
type Rule = {
  task: string
  period: number
  unit: string
  blocking: boolean
  due?: string | null
  active: boolean
}
type Plan = Rule & { id: number; version: number; instrument_id: number; last_done?: string }
const props = defineProps<{
  copyOnly?: boolean
  devices: Device[]
  plans: Plan[]
  tasks: string[]
  label: (category: string) => string
  initialCategory: string
  initialTask: string
  filtered: Device[]
  filteredPlans: Plan[]
  selected: Device[]
  selectedPlans: Plan[]
}>()
const emit = defineEmits<{ close: []; saved: [] }>()
const message = useMessage()
const scope = ref(props.selected.length ? 'selected' : 'filtered')
const category = ref(props.initialCategory)
const action = ref(props.selectedPlans.length ? 'edit' : 'create')
const create = computed(() => action.value === 'create')
const units = ['天', '月', '年', '不定期']
const newRule = (): Rule => ({ task: '', period: 1, unit: '月', blocking: false, active: true })
const rules = ref<Rule[]>(props.copyOnly ? [] : [{ ...newRule(), task: props.initialTask }])
const patch = ref(newRule()),
  changePeriod = ref(false),
  active = ref('keep'),
  blocking = ref('keep')
const editTasks = ref([
  ...new Set(
    props.selectedPlans.length
      ? props.selectedPlans.map((p) => p.task)
      : props.initialTask
        ? [props.initialTask]
        : []
  )
])
const saving = ref(false),
  page = ref(1)
const excluded = ref(new Set<string>())
const eligible = (d: Device) => !['退役', '转移'].includes(d.state)
const categoryOptions = computed(() => {
  const counts = new Map<string, number>()
  for (const d of props.devices.filter(eligible))
    counts.set(d.category, (counts.get(d.category) || 0) + 1)
  return Array.from(counts, ([key, count]) => ({
    key,
    label: props.label(key) + '（' + count + ' 台）'
  }))
})
const devicesInScope = computed(() => {
  if (scope.value === 'category')
    return props.devices.filter((d) => eligible(d) && d.category === category.value)
  return (scope.value === 'selected' ? props.selected : props.filtered).filter(eligible)
})
const source = ref<number>()
const sources = computed(() => {
  const categories = new Set(devicesInScope.value.map((d) => d.category))
  const ids = new Set(props.plans.filter((p) => p.active).map((p) => p.instrument_id))
  return props.devices.filter(
    (d) =>
      eligible(d) &&
      ids.has(d.id) &&
      categories.has(d.category) &&
      (!props.copyOnly || d.id !== props.selected[0]?.id)
  )
})
function copyRules(id: number) {
  rules.value = props.plans
    .filter((p) => p.instrument_id === id && p.active)
    .map(({ task, period, unit, blocking }) => ({ task, period, unit, blocking, active: true }))
}
const planKey = (id: number, task: string) => JSON.stringify([id, task])
const existing = computed(
  () => new Map(props.plans.map((p) => [planKey(p.instrument_id, p.task), p]))
)
const editable = computed(() => {
  const ids = new Set(devicesInScope.value.map((d) => d.id))
  const plans =
    scope.value === 'selected' && props.selectedPlans.length
      ? props.selectedPlans
      : scope.value === 'filtered'
        ? props.filteredPlans
        : props.plans
  return plans.filter((p) => ids.has(p.instrument_id))
})
const existingTasks = computed(() => [...new Set(editable.value.map((p) => p.task))])
watch([category, scope], () => {
  editTasks.value = editTasks.value.filter((t) => existingTasks.value.includes(t))
})
function summary(r: Rule) {
  return [
    r.unit === '不定期' ? r.unit : r.period + r.unit,
    r.due || '未设到期日',
    r.active ? '启用' : '暂停',
    r.blocking ? '逾期限制预约' : '不限预约'
  ].join(' · ')
}
const preview = computed(() => {
  const result: {
    device: Device
    task: string
    key: string
    before: string
    after: string
    data: Record<string, unknown>
  }[] = []
  let skipped = 0
  const add = (device: Device, rule: Rule, old?: Plan) => {
    const task = rule.task.trim()
    if (!task) return
    const key = planKey(device.id, task)
    if (!old && existing.value.has(key)) {
      skipped++
      return
    }
    const before = old ? summary(old) : ''
    const after = summary(rule)
    if (before === after) {
      skipped++
      return
    }
    const data = {
      instrumentId: device.id,
      task,
      id: old?.id,
      version: old?.version,
      period: !old || changePeriod.value ? (rule.unit === '不定期' ? 1 : rule.period) : undefined,
      unit: !old || changePeriod.value ? rule.unit : undefined,
      active: !old || active.value !== 'keep' ? rule.active : undefined,
      blocking: !old || blocking.value !== 'keep' ? rule.blocking : undefined,
      due: old ? patch.value.due : rule.due
    }

    result.push({ device, task, key, before, after, data })
  }
  if (create.value) {
    for (const d of devicesInScope.value) for (const r of rules.value) add(d, r)
  } else {
    const byId = new Map(devicesInScope.value.map((d) => [d.id, d]))
    for (const p of editable.value) {
      if (!editTasks.value.includes(p.task)) continue
      add(
        byId.get(p.instrument_id)!,
        {
          ...p,
          period: changePeriod.value ? patch.value.period : p.period,
          unit: changePeriod.value ? patch.value.unit : p.unit,
          due: patch.value.due || p.due,
          active: active.value === 'keep' ? p.active : active.value === 'yes',
          blocking: blocking.value === 'keep' ? p.blocking : blocking.value === 'yes'
        },
        p
      )
    }
  }
  return { result, skipped }
})
const skipped = computed(() => preview.value.skipped)
const changes = computed(() => preview.value.result.filter((r) => !excluded.value.has(r.key)))
const affected = computed(() => new Set(changes.value.map((r) => r.device.id)).size)
const visible = computed(() => changes.value.slice((page.value - 1) * 10, page.value * 10))
watch(preview, () => {
  page.value = 1
})
// 保留逐条排除的选择，避免调整周期后意外将例外设备重新纳入。
watch([scope, category, action], () => excluded.value.clear())
watch(changes, () => {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(changes.value.length / 10)))
})
const error = computed(() => {
  if (create.value) {
    const names = rules.value.map((r) => r.task.trim())
    if (new Set(names.filter(Boolean)).size < names.filter(Boolean).length)
      return '检查项目不能重复'
    if (names.some((n) => n.length > 80)) return '检查项目最多 80 个字符'
    if (names.some((n) => !n) && changes.value.length) return '请补全检查项目或移除空行'
  }
  if (
    (create.value ? rules.value : changePeriod.value ? [patch.value] : []).some(
      (r) => r.unit !== '不定期' && !r.period
    )
  )
    return '请填写执行周期'
  if (
    !create.value &&
    patch.value.due &&
    changes.value.some((r) => (existing.value.get(r.key)?.last_done || '') >= patch.value.due!)
  )
    return '统一到期日期须晚于每台仪器的上次完成日期'
  return ''
})
async function submit() {
  if (saving.value || error.value || !changes.value.length) return
  const data = {
    create: create.value,
    category: scope.value === 'category' ? category.value : undefined,
    changes: changes.value.map((r) => r.data)
  }
  saving.value = true
  try {
    await message.confirm(
      '确认' +
        (create.value ? '新增' : '修改') +
        affected.value +
        ' 台仪器的 ' +
        data.changes.length +
        ' 条维护计划？'
    )
    const n = await request.post<number>({ url: '/reagent/instrument-booking/plans/batch', data })
    message.success('已保存 ' + n + ' 条计划')
    emit('saved')
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
.batch {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  max-height: 68vh;
  overflow: auto;
}
.line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.line :deep(.el-date-editor.el-input) {
  flex: none;
}
</style>
