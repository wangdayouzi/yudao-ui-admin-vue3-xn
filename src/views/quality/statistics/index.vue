<script setup lang="ts">
import type { Row } from '@/api/quality'
import { ElMessage } from 'element-plus'
import dayjs from 'dayjs'

import { checkPermi } from '@/utils/permission'
import QualityFilters from '../QualityFilters.vue'
import ReportDrawer from '../review/ReportDrawer.vue'
import { stats, excel, types, period } from '@/api/quality'
defineOptions({ name: 'QualityStatistics' })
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
const sections = [
  { label: '审核报告（份）', columns: columns.slice(0, 2) },
  { label: '发现项（条）', columns: columns.slice(2) }
]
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
  scope = ref<Row>({}),
  keyword = ref(''),
  findingType = ref(''),
  appliedKeyword = ref(''),
  appliedType = ref('')
const selectedKeys = ref<string[]>([])
const selectedOnly = ref(false)
const detailKey = ref(0)
function rowKey(row: Row) {
  return kind.value === 'FINDING'
    ? row.versionId + ':' + row.findingNo
    : String(row.reviewId ?? row.projectId)
}
function selectionChanged(list: Row[]) {
  selectedKeys.value = list.map(rowKey)
}
function clearSelection() {
  selectedKeys.value = []
  detailKey.value++
}
function resetFilters() {
  scope.value = {}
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
        { key: 'summary', label: '质量指标汇总 · ' + groups[groupBy.value] },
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
  const current = filtersRef.value?.currentFilters()
  const changed =
    current &&
    [...Object.keys(current), ...Object.keys(filter.value)].some(
      (k) => current[k] !== filter.value[k]
    )
  const findingChanged =
    tab.value === 'details' &&
    kind.value === 'FINDING' &&
    ((keyword.value?.trim() || '') !== appliedKeyword.value ||
      (findingType.value || '') !== appliedType.value)
  if (changed || findingChanged) return ElMessage.warning('筛选条件已更改，请先查询后再导出')

  selectedOnly.value = tab.value === 'details' && selectedKeys.value.length > 0
  selectedSheets.value = [sheets.value[0].key]
  exportVisible.value = true
}
let seq = 0
async function load() {
  const s = ++seq
  loading.value = true
  try {
    const data = await stats('summary', {
      ...filter.value,
      groupBy: groupBy.value,
      includeTrend: false
    })
    if (s !== seq) return
    summary.value = data
  } finally {
    if (s === seq) loading.value = false
  }
}
function search(f: Row) {
  if (tab.value === 'details') {
    const where = scope.value
    if (Object.keys(where).some((k) => k !== 'label' && f[k] !== filter.value[k])) scope.value = {}
    filter.value = f
    find()
  } else {
    filter.value = f
    load()
  }
}
function params() {
  const { label, ...where } = scope.value
  return {
    ...filter.value,
    ...where,
    groupBy: groupBy.value,
    kind: kind.value,
    findingType: appliedType.value,
    keyword: appliedKeyword.value
  }
}
async function details() {
  const s = ++seq
  loading.value = true
  try {
    const data = await stats('details', {
      ...params(),
      pageNo: pageNo.value,
      pageSize: pageSize.value
    })
    if (s !== seq) return
    rows.value = data.list
    total.value = data.total
  } finally {
    if (s === seq) loading.value = false
  }
}
function find() {
  clearSelection()
  rows.value = []
  total.value = 0
  appliedType.value = findingType.value || ''
  pageNo.value = 1
  appliedKeyword.value = keyword.value?.trim() || ''
  details()
}
function resetScope() {
  scope.value = {}
  find()
}
function drill(k: string, row?: Row, type = '') {
  const where: Row = {}
  if (row && row.uid !== 'all') {
    where.label = row.label
    if (row.child) {
      where.projectId = row.groupKey
      where.platformCode = row.platformCode
      const parent = summary.value.groups.find((group: Row) => group.groupKey === row.platformCode)
      where.label = [parent?.label, row.label].filter(Boolean).join(' / ')
    } else if (groupBy.value === 'PROJECT') where.projectId = row.groupKey
    else if (groupBy.value === 'PLATFORM_PROJECT') where.platformCode = row.groupKey
    else if (groupBy.value === 'SD') where.sdUserId = row.groupKey
    else if (groupBy.value === 'QC') where.qcUserId = row.groupKey
    else {
      const dates = period(dayjs(row.groupKey + '-01'))
      where.startDate =
        dates.startDate < filter.value.startDate ? filter.value.startDate : dates.startDate
      where.endDate = dates.endDate > filter.value.endDate ? filter.value.endDate : dates.endDate
    }
  }
  fromSummary.value = true
  scope.value = where
  kind.value = k
  tab.value = 'details'
  keyword.value = ''
  findingType.value = type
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
  exporting.value = true
  try {
    const data =
      tab.value === 'summary'
        ? { ...filter.value, groupBy: groupBy.value, mode: 'FULL' }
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
onMounted(find)
</script>
<template>
  <ContentWrap
    ><QualityFilters ref="filtersRef" @search="search" @reset="resetFilters">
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
      </template> </QualityFilters
  ></ContentWrap>
  <ContentWrap>
    <div class="toolbar"
      ><el-radio-group v-model="tab" @change="switchTab">
        <el-radio-button value="details">{{
          tab === 'details' ? kinds[kind] : '发现项明细'
        }}</el-radio-button>
        <el-radio-button value="summary">汇总分析</el-radio-button>
      </el-radio-group>
      <span class="range">按发送日期统计　　{{ filter.startDate }} — {{ filter.endDate }}</span>
      <el-button
        v-if="tab === 'summary' || kind === 'FINDING'"
        v-hasPermi="['quality:statistics:export']"
        type="primary"
        plain
        :loading="exporting"
        :disabled="loading || (tab === 'details' && !total)"
        @click="chooseExport"
      >
        <Icon icon="ep:download" class="mr-5px" />{{
          tab === 'summary' ? '导出报表' : '导出明细'
        }}</el-button
      >
    </div>
    <div v-show="tab === 'summary'" v-loading="loading">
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
      <div class="coverage"
        ><span>报告回复</span
        ><span
          >无需回复 <b>{{ summary.totals?.exemptCount || 0 }}</b> 份</span
        ><span
          >待回复 <b>{{ summary.totals?.pendingCount || 0 }}</b> 份</span
        ><span
          >已回复 <b>{{ summary.totals?.answeredCount || 0 }}</b> 份</span
        ><span class="text-red-500">其中逾期 {{ summary.totals?.overdueCount || 0 }} 份</span
        ><small>不含未启用回复流程的历史报告</small></div
      >
      <div class="toolbar"
        ><h3>分类汇总 <small>点击数字查看明细</small></h3>
        <el-radio-group v-model="groupBy" size="small" @change="load">
          <el-radio-button v-for="(v, k) in groups" :key="k" :value="k">{{ v }}</el-radio-button>
        </el-radio-group></div
      >
      <el-table
        :data="groupRows"
        row-key="uid"
        default-expand-all
        border
        :key="groupBy"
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
            min-width="90"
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
      <div class="toolbar">
        <el-button v-if="fromSummary" link type="primary" @click="back">← 返回汇总</el-button>
        <b>{{ kinds[kind] }} · {{ total }}</b>
        <el-tag v-if="scope.label" closable @close="resetScope">{{ scope.label }}</el-tag>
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
        <el-table-column label="平台" prop="platformName" min-width="90" />
        <el-table-column label="项目号" prop="baseId" min-width="136" />
        <template v-if="kind !== 'PROJECT'">
          <el-table-column label="报告编号" min-width="195"
            ><template #default="{ row }">
              <el-button
                link
                type="primary"
                v-if="row.canOpen && checkPermi(['quality:review:query'])"
                @click="drawer?.open(row)"
                >{{ row.reportNo }}</el-button
              ><span v-else>{{ row.reportNo }}</span>
            </template></el-table-column
          >
          <el-table-column label="SD" prop="sdName" min-width="90" />
          <el-table-column label="QC" prop="qcName" min-width="90" />
          <el-table-column label="发送日期" prop="sentDate" width="118" />
        </template>
        <el-table-column v-else label="审核份数" prop="reportCount" />
        <template v-if="kind === 'FINDING'">
          <el-table-column label="序号" prop="findingNo" width="68" />
          <el-table-column label="类别" width="85"
            ><template #default="{ row }">{{ types[row.findingType] }}</template></el-table-column
          >
          <el-table-column label="审核对象" prop="content" min-width="160" />
          <el-table-column label="发现描述" min-width="280"
            ><template #default="{ row }"
              ><span style="white-space: pre-wrap">{{ row.description }}</span></template
            ></el-table-column
          >
          <el-table-column label="回复" min-width="240">
            <template #default="{ row }"
              ><span style="white-space: pre-wrap">{{ row.reply || '—' }}</span></template
            >
          </el-table-column>
        </template>
        <el-table-column v-else label="发现条数" prop="findingCount" />
        <template v-if="kind !== 'PROJECT'"
          ><el-table-column prop="replyStatus" label="报告回复状态" width="130" /><el-table-column
            prop="replyAuthor"
            label="实际回复人"
            width="110" /><el-table-column prop="answeredAt" label="回复时间" width="175"
        /></template>
      </el-table>
      <Pagination
        v-model:page="pageNo"
        v-model:limit="pageSize"
        :total="total"
        @pagination="details"
      />
    </div>
  </ContentWrap>
  <ReportDrawer ref="drawer" />
  <el-dialog v-model="exportVisible" title="导出 Excel" width="460px" append-to-body>
    <p
      >{{ scope.startDate && tab === 'details' ? scope.startDate : filter.startDate }} 至
      {{ scope.endDate && tab === 'details' ? scope.endDate : filter.endDate }} ·
      {{ tab === 'details' ? '筛选结果 ' + total + ' 条' : '当前筛选的全部结果' }}</p
    >
    <el-radio-group v-if="tab === 'details'" v-model="selectedOnly">
      <el-radio :value="false">全部筛选结果（{{ total }} 条）</el-radio>
      <el-radio :value="true" :disabled="!selectedKeys.length"
        >仅勾选（{{ selectedKeys.length }} 条）</el-radio
      >
    </el-radio-group>
    <p v-if="tab === 'details' && selectedSheets.includes('monthly')" class="range">
      报告数量只统计命中明细的报告。需要计入无发现报告时，请从汇总分析导出。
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
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.range {
  margin-right: auto;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}
.metrics button {
  background: var(--el-fill-color-light);
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 16px 20px;
  text-align: left;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.metrics button:hover {
  border-color: var(--el-color-primary);
}
.metrics button:first-child {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.metrics span {
  display: block;
  margin-bottom: 8px;
}
.metrics strong {
  font-size: 28px;
  margin-right: 8px;
}
.coverage {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 22px;
  padding: 15px 0;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-regular);
}
.coverage b {
  font-variant-numeric: tabular-nums;
}
:deep(.platform td.el-table__cell) {
  background: var(--el-fill-color-light);
  font-weight: 600;
}
h3 {
  font-size: 16px;
  margin: 8px 0;
}
small {
  font-weight: 400;
  color: var(--el-text-color-secondary);
  margin-left: 10px;
}
:deep(.overall) {
  font-weight: 600;
  --el-table-tr-bg-color: var(--el-fill-color-light);
}
@media (max-width: 900px) {
  .metrics {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
