<template>
  <ContentWrap>
    <div class="mb-16px flex items-center justify-between">
      <div>
        <div class="text-18px font-600">流水号规则</div>
        <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]">
          在这里定义编号格式和重置周期，知识库可选用同一条规则共用流水。
        </div>
      </div>
      <div class="flex items-center gap-12px">
        <el-select
          v-if="canSelectTenant"
          v-model="selectedTenantId"
          aria-label="筛选适用范围"
          placeholder="筛选适用范围"
          class="!w-200px"
          filterable
          clearable
          :disabled="loading || visible || saving"
          @change="load"
        >
          <el-option v-for="scope in scopes" :key="scope.id" :label="scope.name" :value="scope.id" />
        </el-select>
        <el-button type="primary" v-hasPermi="['infra:number-rule:update']" :disabled="loading" @click="open()">
          新增规则
        </el-button>
      </div>
    </div>
    <el-table v-loading="loading" :data="rules">
      <el-table-column prop="code" label="规则编码" min-width="140" />
      <el-table-column prop="name" label="规则名称" min-width="150" />
      <el-table-column label="适用范围" width="125">
        <template #default="{ row }">{{ scopeName(row.tenantId) }}</template>
      </el-table-column>
      <el-table-column label="分类" width="105">
        <template #default="{ row }">{{ row.builtIn ? '系统内置' : '通用' }}</template>
      </el-table-column>
      <el-table-column label="格式预览" min-width="180">
        <template #default="{ row }">{{ preview(row) }}</template>
      </el-table-column>
      <el-table-column prop="lastNo" label="已发流水" width="110" />
      <el-table-column label="状态" width="95">
        <template #default="{ row }">{{ row.status === 0 ? '启用' : '停用' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="100">
        <template #default="{ row }">
          <el-button link type="primary" v-hasPermi="['infra:number-rule:update']" @click="open(row)">编辑</el-button>
        </template>
      </el-table-column>
    </el-table>
  </ContentWrap>
  <Dialog v-model="visible" :title="form.id ? '编辑规则' : '新增规则'" width="min(92vw, 680px)">
    <el-form :model="form" label-width="105px">
      <el-form-item label="适用范围" required>
        <el-select v-if="canSelectTenant && !form.id" v-model="form.tenantId" filterable class="!w-220px">
          <el-option v-for="scope in scopes" :key="scope.id" :label="scope.name" :value="scope.id" />
        </el-select>
        <span v-else>{{ scopeName(form.tenantId) }}</span>
      </el-form-item>
      <el-form-item label="规则编码" required>
        <el-input v-model="form.code" :disabled="locked || form.builtIn" placeholder="如 EXTERNAL_DOC" />
      </el-form-item>
      <el-form-item label="规则名称" required><el-input v-model="form.name" /></el-form-item>
      <el-form-item label="分类" required>
        <el-select v-if="canCreateBuiltIn && !form.id" v-model="form.builtIn" class="!w-220px">
          <el-option label="通用" :value="false" />
          <el-option label="系统内置" :value="true" />
        </el-select>
        <span v-else>{{ form.builtIn ? '系统内置' : '通用' }}</span>
      </el-form-item>
      <el-form-item label="编号格式" :error="formatError" required>
        <el-input v-model="template" :disabled="locked" maxlength="2048" placeholder="如 SOP-{YYYYMM}-{SEQ}-QA" />
        <div v-if="!locked" class="mt-8px flex flex-wrap gap-6px">
          <el-button v-for="token in tokens" :key="token" size="small" class="!ml-0" @click="template += token">
            {{ token }}
          </el-button>
        </div>
        <div class="text-12px text-[var(--el-text-color-secondary)]">
          直接输入前缀、后缀和分隔符，{SEQ} 必须出现一次。花括号用双写表示。
        </div>
      </el-form-item>
      <el-form-item label="流水号位数" required>
        <el-input-number v-model="form.digits" :min="1" :max="16" :disabled="locked" />
      </el-form-item>
      <el-form-item label="起始值" required>
        <el-input-number v-model="form.startNo" :min="1" :max="Number.MAX_SAFE_INTEGER" :disabled="locked" />
      </el-form-item>
      <el-form-item label="重置周期">
        <el-select v-model="cycle" :disabled="locked" class="!w-220px">
          <el-option label="连续递增" value="NONE" />
          <el-option label="按年重置" value="YEAR" />
          <el-option label="按月重置" value="MONTH" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-switch
          :model-value="form.builtIn || form.status === 0"
          :disabled="form.builtIn"
          @update:model-value="form.status = $event ? 0 : 1"
        />
      </el-form-item>
      <el-form-item label="编号预览">
        <div class="min-w-0 break-all">
          <div>下一号 {{ preview(draftRule) }}</div>
          <div>再下一号 {{ preview(draftRule, 1) }}</div>
          <div v-if="cycle !== 'NONE'">下周期首号 {{ preview(draftRule, 0, nextPeriod) }}</div>
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { getNumberRules, saveNumberRule, type NumberResetCycle, type NumberRuleVO } from '@/api/infra/number-rule'
import { getSimpleTenantList } from '@/api/system/tenant'
import { getTenantId, getVisitTenantId } from '@/utils/auth'
import { checkPermi, checkRole } from '@/utils/permission'

defineOptions({ name: 'InfraNumberRule' })
const message = useMessage()
const loading = ref(false)
const saving = ref(false)
const visible = ref(false)
const rules = ref<NumberRuleVO[]>([])
const platformTenantId = 1
const canCreateBuiltIn = Number(getTenantId()) === platformTenantId && checkRole(['super_admin'])
const canSelectTenant = import.meta.env.VITE_APP_TENANT_ENABLE === 'true' &&
  canCreateBuiltIn && checkPermi(['system:tenant:visit'])
const tenants = ref<{ id: number; name: string }[]>([])
const selectedTenantId = ref<number>()
const currentTenantId = Number(getVisitTenantId() ?? getTenantId()) || undefined
const scopes = computed(() => [
  { id: platformTenantId, name: '平台' },
  ...tenants.value.filter((tenant) => tenant.id !== platformTenantId)
])
function scopeName(tenantId?: number) {
  if (tenantId === undefined || tenantId === 0) return '平台'
  return scopes.value.find((scope) => scope.id === tenantId)?.name ??
    (tenantId === currentTenantId ? '当前租户' : `租户 ${tenantId}`)
}
const empty = (): NumberRuleVO => ({
  code: '', name: '', prefix: '', digits: 4, startNo: 1, yearlyReset: false, status: 0, builtIn: false,
  tenantId: selectedTenantId.value || currentTenantId || platformTenantId
})
const form = ref<NumberRuleVO>(empty())
const template = ref('')
const cycle = ref<NumberResetCycle>('NONE')
const tokens = ['{SEQ}', '{YYYY}', '{YY}', '{MM}', '{DD}', '{YYYYMM}', '{YYYYMMDD}']
const locked = computed(() => Boolean(form.value.id && Number(form.value.lastNo) > 0))
const formatError = computed(() => {
  if (locked.value) return ''
  const matches = Array.from(template.value.matchAll(/\{\{|}}|\{([A-Z]+)}|[{}]/g))
  if (matches.some(([raw, token]) => token ? !tokens.includes(raw) : raw.length === 1)) {
    return '存在未知占位符或未配对的花括号'
  }
  const segments = matches.map((match) => match[1])
  if (segments.filter((token) => token === 'SEQ').length !== 1) return '请保留一个 {SEQ}'
  const hasYear = segments.some((token) => token === 'YYYY' || token === 'YYYYMM' || token === 'YYYYMMDD')
  const hasMonth = segments.some((token) => token === 'MM' || token === 'YYYYMM' || token === 'YYYYMMDD')
  if (cycle.value === 'YEAR' && !hasYear) return '按年重置须包含四位年份'
  if (cycle.value === 'MONTH' && (!hasYear || !hasMonth)) return '按月重置须包含四位年份和月份'
  return ''
})
const draftRule = computed<NumberRuleVO>(() => locked.value ? form.value : {
  ...form.value, formatTemplate: template.value, resetCycle: cycle.value
})
const nextPeriod = computed(() => {
  const now = new Date()
  return cycle.value === 'YEAR'
    ? new Date(now.getFullYear() + 1, 0, 1)
    : new Date(now.getFullYear(), now.getMonth() + 1, 1)
})

function ruleTemplate(rule: NumberRuleVO) {
  const prefix = (rule.prefix || '').replace(/[{}]/g, (brace) => brace + brace)
  return rule.formatTemplate || `${prefix}${rule.yearlyReset ? '{YYYY}' : ''}{SEQ}`
}

function preview(rule: NumberRuleVO, offset = 0, date = new Date()) {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const reset = rule.resetCycle || (rule.yearlyReset ? 'YEAR' : 'NONE')
  const newPeriod = (reset === 'YEAR' && year !== rule.lastYear) ||
    (reset === 'MONTH' && year * 100 + month !== rule.lastPeriod)
  const start = Number(rule.startNo)
  const next = (newPeriod ? start : Math.max(start, Number(rule.lastNo || 0) + 1)) + offset
  if (!Number.isSafeInteger(next) || next < 1) return '—'
  if (String(next).length > rule.digits) return '流水已超出位数'
  const dates = {
    YYYY: String(year), YY: String(year).slice(-2), MM: String(month).padStart(2, '0'),
    DD: String(date.getDate()).padStart(2, '0')
  }
  const segments: Record<string, string> = {
    ...dates, YYYYMM: dates.YYYY + dates.MM, YYYYMMDD: dates.YYYY + dates.MM + dates.DD,
    SEQ: String(next).padStart(rule.digits, '0')
  }
  return ruleTemplate(rule).replace(/\{\{|}}|\{([A-Z]+)}/g, (match, token: string | undefined) => {
    return token ? segments[token] ?? match : match[0]
  })
}
function open(rule?: NumberRuleVO) {
  form.value = rule ? { ...rule } : empty()
  template.value = ruleTemplate(form.value)
  cycle.value = form.value.resetCycle || (form.value.yearlyReset ? 'YEAR' : 'NONE')
  visible.value = true
}
async function load() {
  loading.value = true
  rules.value = []
  try {
    rules.value = await getNumberRules(selectedTenantId.value || undefined)
  } finally { loading.value = false }
}
async function save() {
  if (!form.value.code || !form.value.name) return message.warning('请填写规则编码和名称')
  if (formatError.value) return message.warning(formatError.value)
  saving.value = true
  try {
    const draft = draftRule.value
    await saveNumberRule({ ...draft, status: draft.builtIn ? 0 : draft.status }, canSelectTenant ? draft.tenantId : undefined)
    visible.value = false
    message.success('保存成功')
    await load()
  } finally { saving.value = false }
}
onMounted(load)
onMounted(async () => {
  if (canSelectTenant) tenants.value = await getSimpleTenantList()
})
</script>
