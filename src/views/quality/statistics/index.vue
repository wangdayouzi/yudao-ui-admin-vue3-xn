<script setup lang="ts">
import type { Row } from '@/api/quality'
import type { ReplyScope } from '../replyScope'
import { ElMessage } from 'element-plus'
import dayjs from 'dayjs'

import { checkPermi } from '@/utils/permission'
import QualityFilters from '../QualityFilters.vue'
import ReplyProgress from '../ReplyProgress.vue'
import ReplyScopeFilter from '../ReplyScopeFilter.vue'
import { incompatibleProgress, replyMetrics, scopeMetrics } from '../replyScope'
import { useQualityPlatforms } from '../useQualityPlatforms'
import { provideQualityUsers } from '../useQualityUsers'
import { onQualityList, provideQualityTenant, recordSubmitDays } from '../useQualityTenant'
import ReportDrawer from '../review/ReportDrawer.vue'
import { stats, excel, types, period, overdueTypes } from '@/api/quality'
defineOptions({ name: 'QualityStatistics' })
const { tenantActive, isCurrent } = provideQualityTenant()
const users = provideQualityUsers(isCurrent)
const platforms = useQualityPlatforms(isCurrent)
const reportChecks = [
  { key: 'submittedOnTime', label: `记录 ${recordSubmitDays()} 个工作日内提交` },
  { key: 'reviewedOnTime', label: 'QC 15 个工作日内审核' },
  { key: 'pagesMatch', label: '打印页数匹配' }
]
const checkAnswers: Record<string, string> = { YES: '是', NO: '否', EMPTY: '未填写' }
function setCheck(form: Row, key: string, value?: string) {
  if (value) form[key] = value
  else delete form[key]
}
const cards = [
  { key: 'findingCount', label: '发现项总数', unit: '条', kind: 'FINDING' },
  { key: 'reportCount', label: '审核报告', unit: '份', kind: 'REPORT' },
  { key: 'withFindingCount', label: '有发现报告', unit: '份', kind: 'WITH_FINDING' },
  { key: 'projectCount', label: '涉及项目', unit: '个', kind: 'PROJECT' }
]
const categories = [
  { key: 'dtsCount', label: 'DTS', type: 'DTS' },
  { key: 'reportFindingCount', label: '报告类', type: 'REPORT' },
  { key: 'otherCount', label: '其他', type: 'OTHER' }
]
const columns = [
  { key: 'reportCount', label: '报告总数', kind: 'REPORT', type: '' },
  { key: 'withFindingCount', label: '有发现', kind: 'WITH_FINDING', type: '' },
  ...categories.map((c) => ({ ...c, label: c.label, kind: 'FINDING' })),
  { key: 'findingCount', label: '发现合计', kind: 'FINDING', type: '' }
]
const findingSections = [
  { label: '审核报告（份）', columns: columns.slice(0, 2) },
  { label: '发现项（条）', columns: columns.slice(2) }
]
const byReply = ref(false)
const replySections = [
  {
    label: '回复进度（份）',
    columns: replyMetrics.map(({ key, label }) => ({ key, label, kind: label, type: '' }))
  },
  {
    label: '跟进范围（份）',
    columns: scopeMetrics.map(({ key, label, scope }) => ({
      key,
      label: scope === 'DEFERRED' ? overdueTypes.DEFERRED : label,
      kind: scope,
      type: ''
    }))
  }
]
const sections = computed(() => (byReply.value ? replySections : findingSections))
const groups: Record<string, string> = {
  PLATFORM_PROJECT: '平台 / 项目',
  PROJECT: '项目',
  SD: 'SD',
  QC: 'QC',
  MONTH: '月份'
}
const kinds: Record<string, string> = {
  PROJECT: '涉及项目',
  REPORT: '审核报告',
  WITH_FINDING: '有发现报告',
  FINDING: '发现项明细'
}
const drawer = ref<InstanceType<typeof ReportDrawer>>()
const filter = ref<Row>(period()),
  summary = ref<Row>({}),
  tab = ref('details'),
  fromSummary = ref(false),
  groupBy = ref('PLATFORM_PROJECT')
const kind = ref('FINDING'),
  reportScope = ref<ReplyScope>(''),
  reportProgress = ref(''),
  overdueType = ref(''),
  appliedOverdueType = ref(''),
  scope = ref<{ label: string; where: Row }[]>([]),
  keyword = ref(''),
  findingType = ref(''),
  appliedKeyword = ref(''),
  appliedType = ref('')
const effectiveFilter = computed(() => {
  const query = { ...filter.value }
  if (tab.value === 'details') {
    for (const item of scope.value) Object.assign(query, item.where)
  }
  return query
})
const exportLabels = computed(() => {
  const f = effectiveFilter.value
  const labels: string[] = []
  if (f.baseId) labels.push('项目 ' + f.baseId)
  if (f.platformCode) {
    const name = platforms.value.find((p) => p.value === f.platformCode)?.label
    labels.push('平台 ' + (name || f.platformCode))
  }
  for (const role of ['SD', 'QC']) {
    const id = f[role.toLowerCase() + 'UserId']
    if (id != null) {
      const name = users.options.value.find((u) => String(u.value) === String(id))?.label
      labels.push(role + ' ' + (name || id))
    }
  }
  for (const { key, label } of reportChecks) {
    if (f[key]) labels.push(label + ' ' + checkAnswers[f[key]])
  }
  if (tab.value === 'details') {
    if (f.replyStatus) labels.push('报告进度 ' + f.replyStatus)
    if (appliedType.value) labels.push('类别 ' + types[appliedType.value])
    if (appliedOverdueType.value) labels.push(overdueTypes[appliedOverdueType.value])
    if (appliedKeyword.value) labels.push('发现描述含“' + appliedKeyword.value + '”')
  }
  return labels
})
const selectedKeys = ref<string[]>([])
const selectedOnly = ref(false)
const detailKey = ref(0)
function rowKey(row: Row) {
  return kind.value === 'FINDING'
    ? row.versionId + ':' + row.findingNo
    : String(row.reviewId ?? row.baseId)
}
function selectionChanged(list: Row[]) {
  selectedKeys.value = list.map(rowKey)
}
function clearSelection() {
  selectedKeys.value = []
  detailKey.value++
}
function resetFilters() {
  scope.value = []
  reportScope.value = ''
  reportProgress.value = ''
  overdueType.value = ''
  appliedOverdueType.value = ''
  keyword.value = ''
  findingType.value = ''
}

const pageNo = ref(1),
  pageSize = ref(20),
  rows = ref<Row[]>([]),
  total = ref(0),
  loading = ref(false),
  exporting = ref(false)
const groupRows = computed(() => [
  ...(summary.value.groups || []).map((x: Row) => ({
    ...x,
    uid: 'g' + x.groupKey,
    children: x.children?.map((c: Row) => ({
      ...c,
      uid: 'p:' + x.groupKey + ':' + c.groupKey,
      child: true
    }))
  })),
  { ...summary.value.totals, label: '全部（去重）', uid: 'all' }
])
const coverage = computed(() =>
  ['dtsReports', 'reportReports', 'folderReports', 'otherOnlyReports'].map((k, i) => ({
    label: ['DTS', '报告', '研究记录本', '其他'][i],
    value: summary.value.totals?.[k] || 0
  }))
)
const exportVisible = ref(false)
const selectedSheets = ref<string[]>([])
const sheets = computed(() =>
  tab.value === 'summary'
    ? [
        { key: 'monthly', label: '统计（原 Excel 模板）' },
        { key: 'summary', label: '质量指标汇总 · ' + groups[groupBy.value] + '（含回复跟进）' },
        { key: 'findings', label: '发现项明细（含回复）' },
        { key: 'reports', label: '审核清单（含无发现报告）' }
      ]
    : [
        { key: 'monthly', label: '统计（按筛选结果）' },
        { key: 'findings', label: '发现项明细（含回复）' }
      ]
)
const filtersRef = ref<InstanceType<typeof QualityFilters>>()
function chooseExport() {
  const changed = !filtersRef.value?.matches(filter.value)
  const findingChanged =
    tab.value === 'details' &&
    kind.value === 'FINDING' &&
    ((keyword.value?.trim() || '') !== appliedKeyword.value ||
      (findingType.value || '') !== appliedType.value ||
      overdueType.value !== appliedOverdueType.value)
  if (changed || findingChanged) return ElMessage.warning('筛选条件已更改，请先查询后再导出')

  selectedOnly.value = tab.value === 'details' && selectedKeys.value.length > 0
  selectedSheets.value = [sheets.value[0].key]
  exportVisible.value = true
}
let seq = 0
async function load() {
  if (!isCurrent()) return
  const s = ++seq
  loading.value = true
  try {
    const data = await stats('summary', {
      ...filter.value,
      groupBy: groupBy.value,
      includeTrend: false
    })
    if (s !== seq || !isCurrent()) return
    summary.value = data
  } catch (error) {
    if (s === seq) {
      summary.value = {}
      throw error
    }
  } finally {
    if (s === seq) loading.value = false
  }
}
function unchanged(field: string, next: Row) {
  return String(next[field] ?? '') === String(filter.value[field] ?? '')
}
function search(f: Row) {
  if (tab.value === 'details') {
    // 只替换用户改动的维度。月份的起止日期始终一起移除。
    scope.value = scope.value.filter((item) =>
      Object.keys(item.where).every((k) => unchanged(k, f))
    )
    filter.value = f
    find()
  } else {
    filter.value = f
    load()
  }
}
function params() {
  return {
    ...effectiveFilter.value,
    groupBy: groupBy.value,
    kind: kind.value,
    replyScope: reportScope.value || undefined,
    replyStatus: reportProgress.value || effectiveFilter.value.replyStatus,
    overdueType: kind.value === 'FINDING' ? appliedOverdueType.value || undefined : undefined,
    findingType: appliedType.value,
    keyword: appliedKeyword.value
  }
}
async function details() {
  if (!isCurrent()) return
  const s = ++seq
  loading.value = true
  try {
    const data = await stats('details', {
      ...params(),
      pageNo: pageNo.value,
      pageSize: pageSize.value
    })
    if (s !== seq || !isCurrent()) return
    rows.value = data.list
    total.value = data.total
  } catch (error) {
    if (s === seq) {
      rows.value = []
      total.value = 0
      clearSelection()
      throw error
    }
  } finally {
    if (s === seq) loading.value = false
  }
}
function find() {
  clearSelection()
  rows.value = []
  total.value = 0
  appliedType.value = findingType.value || ''
  appliedOverdueType.value = overdueType.value
  pageNo.value = 1
  appliedKeyword.value = keyword.value?.trim() || ''
  details()
}
function removeScope(index: number) {
  scope.value.splice(index, 1)
  filtersRef.value?.submit()
}
function drill(k: string, row?: Row, type = '') {
  if (loading.value || !summary.value.totals) return
  scope.value = []
  const add = (label: string, where: Row) => {
    if (!Object.keys(where).every((key) => unchanged(key, where)))
      scope.value.push({ label, where })
  }
  if (row && row.uid !== 'all') {
    if (row.child) {
      const parent = summary.value.groups?.find((group: Row) => group.groupKey === row.platformCode)
      add('平台 ' + (parent?.label || row.platformCode), { platformCode: row.platformCode })
      add('项目 ' + row.groupKey, { baseId: row.groupKey })
    } else if (groupBy.value === 'PROJECT') add('项目 ' + row.groupKey, { baseId: row.groupKey })
    else if (groupBy.value === 'PLATFORM_PROJECT')
      add('平台 ' + row.label, { platformCode: row.groupKey })
    else if (groupBy.value === 'SD') add('SD ' + row.label, { sdUserId: row.groupKey })
    else if (groupBy.value === 'QC') add('QC ' + row.label, { qcUserId: row.groupKey })
    else {
      const dates = period(dayjs(row.groupKey + '-01'))
      add('月份 ' + row.label, {
        startDate:
          dates.startDate < filter.value.startDate ? filter.value.startDate : dates.startDate,
        endDate: dates.endDate > filter.value.endDate ? filter.value.endDate : dates.endDate
      })
    }
  }
  fromSummary.value = true
  reportScope.value = scopeMetrics.find((item) => item.scope === k)?.scope || ''
  reportProgress.value = replyMetrics.find((item) => item.label === k)?.label || ''
  overdueType.value = ''
  kind.value = reportScope.value || reportProgress.value ? 'REPORT' : k
  tab.value = 'details'
  keyword.value = ''
  findingType.value = type
  find()
}
function changeReportScope(value: ReplyScope) {
  reportScope.value = value
  if (incompatibleProgress(value, reportProgress.value)) reportProgress.value = ''
  filtersRef.value?.submit()
}
function matchingFindings() {
  if (loading.value || reportProgress.value === '无需回复') return
  if (!filtersRef.value?.matches(filter.value)) return ElMessage.warning('筛选条件已更改，请先查询')
  if (reportProgress.value) {
    scope.value.push({
      label: '报告进度 ' + reportProgress.value,
      where: { replyStatus: reportProgress.value }
    })
  }
  // 仅展开符合跟进范围的发现项，避免把同一报告的其他行带入导出。
  overdueType.value = reportScope.value
  reportScope.value = ''
  reportProgress.value = ''
  kind.value = 'FINDING'
  find()
}
function back() {
  clearSelection()
  resetFilters()
  tab.value = 'summary'
  load()
}
function switchTab() {
  if (tab.value === 'summary') return back()
  fromSummary.value = false
  kind.value = 'FINDING'
  resetFilters()
  find()
}
async function exportFile() {
  if (!isCurrent()) return
  if (selectedOnly.value && !selectedKeys.value.length) {
    return ElMessage.warning('勾选已清空，请重新选择导出范围')
  }
  exporting.value = true
  try {
    const data =
      tab.value === 'summary'
        ? { ...effectiveFilter.value, groupBy: groupBy.value, mode: 'FULL' }
        : { ...params(), mode: 'FINDINGS' }
    await excel({
      ...data,
      selectedFindings: selectedOnly.value ? selectedKeys.value : undefined,
      sheets: selectedSheets.value.join(',')
    })
    exportVisible.value = false
  } finally {
    exporting.value = false
  }
}
onQualityList(() => {
  if (exportVisible.value || exporting.value) return
  return tab.value === 'summary' ? load() : details()
})
</script>
<template>
  <el-alert
    v-if="!tenantActive"
    type="warning"
    :closable="false"
    title="租户已切换，请刷新页面后继续。"
  />
  <ContentWrap v-else
    ><QualityFilters
      ref="filtersRef"
      v-slot="{ form }"
      :platforms="platforms"
      @search="search"
      @reset="resetFilters"
    >
      <div class="report-checks">
        <el-form-item v-for="item in reportChecks" :key="item.key" :label="item.label">
          <el-select
            :model-value="form[item.key] || ''"
            placeholder="不限"
            clearable
            style="width: 100px"
            @update:model-value="setCheck(form, item.key, $event)"
          >
            <el-option label="不限" value="" />
            <el-option
              v-for="(label, key) in checkAnswers"
              :key="key"
              :label="label"
              :value="key"
            />
          </el-select>
        </el-form-item>
      </div>
      <template v-if="tab === 'details' && kind === 'FINDING'">
        <el-form-item label="类别"
          ><el-select v-model="findingType" clearable placeholder="全部类别" style="width: 130px">
            <el-option
              v-for="k in ['DTS', 'REPORT', 'OTHER']"
              :key="k"
              :value="k"
              :label="types[k]"
            /> </el-select
        ></el-form-item>
        <el-form-item label="发现描述"
          ><el-input v-model="keyword" clearable placeholder="搜索发现描述" style="width: 190px"
        /></el-form-item>
        <el-form-item label="发现项进度">
          <el-select
            v-model="overdueType"
            placeholder="全部"
            style="width: 194px"
            @change="filtersRef?.submit()"
          >
            <el-option value="" label="全部" />
            <el-option
              v-for="(label, key) in overdueTypes"
              :key="key"
              :value="key"
              :disabled="
                (effectiveFilter.replyStatus === '已回复' &&
                  key !== 'ANSWERED' &&
                  key !== 'DEFERRED') ||
                (effectiveFilter.replyStatus === '待回复' && key === 'ANSWERED')
              "
              :label="key === 'DEFERRED' ? '已登记延期（含已回复）' : label"
            />
          </el-select>
        </el-form-item>
      </template>
      <template v-else-if="tab === 'details' && kind !== 'PROJECT'">
        <el-form-item>
          <ReplyScopeFilter
            :with-findings="kind === 'WITH_FINDING'"
            :model-value="reportScope"
            @update:model-value="changeReportScope"
          />
        </el-form-item>
        <el-form-item label="回复进度">
          <el-select
            v-model="reportProgress"
            placeholder="全部"
            style="width: 130px"
            @change="filtersRef?.submit()"
          >
            <el-option value="" label="全部" />
            <el-option
              v-for="{ label } in replyMetrics"
              :key="label"
              :value="label"
              :disabled="
                incompatibleProgress(reportScope, label) ||
                (kind === 'WITH_FINDING' && label === '无需回复')
              "
            />
          </el-select>
        </el-form-item>
      </template> </QualityFilters
  ></ContentWrap>
  <ContentWrap v-if="tenantActive">
    <div class="toolbar"
      ><el-radio-group v-model="tab" @change="switchTab">
        <el-radio-button value="details">{{
          tab === 'details' ? kinds[kind] : '发现项明细'
        }}</el-radio-button>
        <el-radio-button value="summary">汇总分析</el-radio-button>
      </el-radio-group>
      <span class="range"
        >按发送日期统计　　{{ effectiveFilter.startDate }} — {{ effectiveFilter.endDate }}</span
      >
      <el-button
        v-if="tab === 'summary' || kind === 'FINDING'"
        v-hasPermi="['quality:statistics:export']"
        type="primary"
        plain
        :loading="exporting"
        :disabled="loading || (tab === 'details' ? !total : !summary.totals)"
        @click="chooseExport"
      >
        <Icon icon="ep:download" class="mr-5px" />{{
          tab === 'summary' ? '导出报表' : '导出明细'
        }}</el-button
      >
    </div>
    <div v-if="tab === 'summary' && !loading && !summary.totals">
      <el-empty description="汇总加载失败，请重新查询" />
    </div>
    <div v-show="tab === 'summary' && (loading || summary.totals)" v-loading="loading">
      <div class="metrics">
        <button v-for="m in cards" :key="m.key" @click="drill(m.kind)"
          ><span>{{ m.label }}</span
          ><strong>{{ summary.totals?.[m.key] ?? 0 }}</strong
          >{{ m.unit }}</button
        >
      </div>
      <div class="coverage"
        ><span>审核内容涉及报告数</span
        ><span v-for="c in coverage" :key="c.label"
          >{{ c.label }} <b>{{ c.value }}</b> 份</span
        ><small>同一报告可涉及多类内容</small></div
      >
      <div class="coverage reply-summary">
        <span>回复进度</span>
        <el-button
          v-for="metric in replyMetrics"
          :key="metric.key"
          link
          type="primary"
          :disabled="!summary.totals?.[metric.key]"
          @click="drill(metric.label)"
        >
          {{ metric.label }} {{ summary.totals?.[metric.key] || 0 }} 份
        </el-button>
      </div>
      <div class="coverage reply-summary">
        <span>跟进范围</span>
        <el-button
          v-for="metric in scopeMetrics"
          :key="metric.key"
          link
          :type="['PENDING', 'PAST_EXPECTED'].includes(metric.scope) ? 'danger' : 'primary'"
          :disabled="!summary.totals?.[metric.key]"
          @click="drill(metric.scope)"
        >
          {{ metric.label }} {{ summary.totals?.[metric.key] || 0 }} 份
        </el-button>
        <small>同一报告可计入多个范围，份数不能相加</small>
      </div>
      <div class="toolbar"
        ><h3>分类汇总</h3>
        <el-radio-group v-model="byReply" size="small" aria-label="统计内容">
          <el-radio-button :value="false">发现项统计</el-radio-button>
          <el-radio-button :value="true">回复跟进</el-radio-button>
        </el-radio-group>
        <small class="range">点击数字查看明细</small>
        <el-radio-group v-model="groupBy" size="small" @change="load">
          <el-radio-button v-for="(v, k) in groups" :key="k" :value="k">{{ v }}</el-radio-button>
        </el-radio-group></div
      >
      <el-table
        :data="groupRows"
        row-key="uid"
        default-expand-all
        border
        :key="groupBy + byReply"
        :tree-props="{ children: 'children' }"
        :row-class-name="
          ({ row }) => (row.uid === 'all' ? 'overall' : row.children?.length ? 'platform' : '')
        "
      >
        <el-table-column prop="label" fixed :label="groups[groupBy]" min-width="190" />
        <el-table-column
          v-for="section in sections"
          :key="section.label"
          :label="section.label"
          align="center"
        >
          <el-table-column
            v-for="col in section.columns"
            :key="col.key"
            :label="col.label"
            :min-width="Math.max(80, col.label.length * 13 + 20)"
            align="right"
          >
            <template #default="{ row }"
              ><el-button
                v-if="row[col.key]"
                link
                type="primary"
                @click="drill(col.kind, row, col.type)"
                >{{ row[col.key] }}</el-button
              ><span v-else>0</span></template
            >
          </el-table-column></el-table-column
        ></el-table
      >
    </div>
    <div v-if="tab === 'details'">
      <div
        v-if="fromSummary || scope.length || (kind === 'FINDING' && selectedKeys.length)"
        class="toolbar"
      >
        <el-button v-if="fromSummary" link type="primary" @click="back">← 返回汇总</el-button>
        <el-button
          v-if="['REPORT', 'WITH_FINDING'].includes(kind) && reportProgress !== '无需回复'"
          type="primary"
          link
          :disabled="loading || !total"
          @click="matchingFindings"
          >查看匹配的发现项</el-button
        >
        <el-tag
          v-for="(item, index) in scope"
          :key="item.label"
          closable
          @close="removeScope(index)"
        >
          {{ item.label }}
        </el-tag>
        <template v-if="kind === 'FINDING' && selectedKeys.length"
          ><span>已勾选 {{ selectedKeys.length }} 条</span
          ><el-button link type="primary" @click="clearSelection">清空勾选</el-button></template
        >
      </div>
      <el-table
        :key="detailKey"
        :data="rows"
        stripe
        v-loading="loading"
        :row-key="rowKey"
        @selection-change="selectionChanged"
      >
        <el-table-column
          v-if="kind === 'FINDING'"
          type="selection"
          reserve-selection
          width="46"
          fixed
        />
        <template v-if="kind === 'PROJECT'">
          <el-table-column label="平台" prop="platformName" min-width="90" />
          <el-table-column label="项目号" prop="baseId" min-width="136" />
          <el-table-column label="审核份数" prop="reportCount" />
          <el-table-column label="发现条数" prop="findingCount" />
        </template>
        <template v-else>
          <el-table-column label="报告编号" min-width="204">
            <template #default="{ row }">
              <el-button
                v-if="row.canOpen && checkPermi(['quality:review:query'])"
                link
                type="primary"
                @click="drawer?.open(row)"
                >{{ row.reportNo }}</el-button
              >
              <span v-else>{{ row.reportNo }}</span>
              <div v-if="row.sentDate" class="detail-note">{{ row.sentDate }} 发送</div>
            </template>
          </el-table-column>
          <el-table-column label="回复进度" width="226">
            <template #default="{ row }">
              <ReplyProgress v-if="kind === 'FINDING'" :row="row" finding />
              <ReplyProgress v-else :row="row" :scope="reportScope" />
            </template>
          </el-table-column>
          <el-table-column label="指定回复人" min-width="116" show-overflow-tooltip>
            <template #default="{ row }">{{ row.replyNames || '—' }}</template>
          </el-table-column>
          <template v-if="kind === 'FINDING'">
            <el-table-column label="发现描述" min-width="242">
              <template #default="{ row }">
                <div class="detail-text">{{ row.findingNo }}．{{ row.description }}</div>
                <div class="detail-note"
                  >{{ types[row.findingType]
                  }}<template v-if="row.content"> · {{ row.content }}</template></div
                >
              </template>
            </el-table-column>
            <el-table-column label="回复及延期原因" min-width="235">
              <template #default="{ row }">
                <div v-if="row.reply" class="detail-text">{{ row.reply }}</div>
                <div v-if="row.replyAuthor" class="detail-note">
                  {{ row.replyAuthor }}　{{ row.answeredAt }}
                </div>
                <div
                  v-if="row.findingDeferred || row.findingOverdue"
                  class="detail-text"
                  :class="{ 'detail-note': row.reply }"
                  ><div v-if="row.expectedDate">预计完成日期　{{ row.expectedDate }}</div>
                  延期原因　{{ row.overdueReason || '尚未登记' }}</div
                >
                <span v-else-if="!row.reply">—</span>
              </template>
            </el-table-column>
          </template>
          <el-table-column v-else label="最近回复" min-width="160">
            <template #default="{ row }">
              {{ row.replyAuthor || '—' }}
              <div v-if="row.answeredAt" class="detail-note">{{ row.answeredAt }}</div>
            </template>
          </el-table-column>
          <el-table-column label="项目号 / 平台" min-width="138">
            <template #default="{ row }">
              {{ row.baseId }}
              <div class="detail-note">{{ row.platformName }}</div>
            </template>
          </el-table-column>
          <el-table-column label="SD / QC" min-width="112">
            <template #default="{ row }">
              <div>SD　{{ row.sdName || '—' }}</div>
              <div>QC　{{ row.qcName || '—' }}</div>
            </template>
          </el-table-column>
        </template>
      </el-table>
      <Pagination
        v-model:page="pageNo"
        v-model:limit="pageSize"
        :total="total"
        @pagination="details"
      />
    </div>
  </ContentWrap>
  <ReportDrawer
    v-if="tenantActive"
    ref="drawer"
    :reply-scope="reportScope"
    :platforms="platforms"
    @changed="find"
  />
  <el-dialog
    v-if="tenantActive"
    v-model="exportVisible"
    title="导出 Excel"
    width="460px"
    append-to-body
  >
    <p
      >{{ effectiveFilter.startDate }} 至 {{ effectiveFilter.endDate }} ·
      {{ tab === 'details' ? '筛选结果 ' + total + ' 条' : '当前筛选的全部结果' }}</p
    >
    <p v-if="exportLabels.length" class="detail-text">{{ exportLabels.join(' · ') }}</p>
    <el-radio-group v-if="tab === 'details'" v-model="selectedOnly">
      <el-radio :value="false">全部筛选结果（{{ total }} 条）</el-radio>
      <el-radio :value="true" :disabled="!selectedKeys.length"
        >仅勾选（{{ selectedKeys.length }} 条）</el-radio
      >
    </el-radio-group>
    <p v-if="tab === 'details' && selectedSheets.includes('monthly')" class="range">
      涉及报告数量按导出的发现项去重统计。需要计入无发现报告时，请从汇总分析导出。
    </p>
    <el-checkbox-group v-model="selectedSheets">
      <div v-for="item in sheets" :key="item.key"
        ><el-checkbox :value="item.key">{{ item.label }}</el-checkbox></div
      >
    </el-checkbox-group>
    <template #footer
      ><el-button @click="exportVisible = false">取消</el-button
      ><el-button
        type="primary"
        :disabled="!selectedSheets.length"
        :loading="exporting"
        @click="exportFile"
        >导出（{{ selectedSheets.length }}）</el-button
      ></template
    >
  </el-dialog>
</template>
<style scoped>
.report-checks {
  display: inline-flex;
  max-width: 100%;
  flex-wrap: wrap;
  vertical-align: top;
}

.detail-note {
  margin-top: 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}

.detail-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.range {
  margin-right: auto;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}

.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.metrics button {
  padding: 16px 20px;
  color: var(--el-text-color-regular);
  text-align: left;
  cursor: pointer;
  background: var(--el-fill-color-light);
  border: 1px solid transparent;
  border-radius: 8px;
}

.metrics button:hover {
  border-color: var(--el-color-primary);
}

.metrics button:first-child {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.metrics span {
  display: block;
  margin-bottom: 8px;
}

.metrics strong {
  margin-right: 8px;
  font-size: 28px;
}

.coverage {
  display: flex;
  padding: 15px 0;
  margin-bottom: 16px;
  color: var(--el-text-color-regular);
  border-bottom: 1px solid var(--el-border-color-lighter);
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 22px;
}

.coverage.reply-summary {
  padding: 10px 0;
  margin: 0;
}
.reply-summary .el-button {
  margin-left: 0;
}
.coverage b {
  font-variant-numeric: tabular-nums;
}

:deep(.platform td.el-table__cell) {
  font-weight: 600;
  background: var(--el-fill-color-light);
}

h3 {
  margin: 8px 0;
  font-size: 16px;
}

small {
  margin-left: 10px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

:deep(.overall) {
  --el-table-tr-bg-color: var(--el-fill-color-light);

  font-weight: 600;
}

@media (width <= 900px) {
  .metrics {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
