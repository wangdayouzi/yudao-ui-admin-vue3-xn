<script setup lang="ts">
import type { Row } from '@/api/quality'
import ReportDownload from './ReportDownload.vue'
import dayjs from 'dayjs'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useUserStore } from '@/store/modules/user'
import { checkPermi } from '@/utils/permission'
import { getReview, writeReview, types, period } from '@/api/quality'
import ReportDrawer from './ReportDrawer.vue'
import ArchiveDialog from './ArchiveDialog.vue'
import OpeningDialog from './OpeningDialog.vue'
import TemplateDialog from './TemplateDialog.vue'
import ChangeTable from './ChangeTable.vue'
import ReplyProgress from '../ReplyProgress.vue'
import QualityFilters from '../QualityFilters.vue'
import { useQualityPlatforms } from '../useQualityPlatforms'
import { provideQualityUsers } from '../useQualityUsers'
import { onQualityList, provideQualityTenant } from '../useQualityTenant'
defineOptions({ name: 'QualityReview' })
const { tenantActive, isCurrent } = provideQualityTenant()
provideQualityUsers(isCurrent)
const platforms = useQualityPlatforms(isCurrent)
const user = useUserStore()
const drawer = ref<InstanceType<typeof ReportDrawer>>()
const archive = ref<InstanceType<typeof ArchiveDialog>>()
const opening = ref<InstanceType<typeof OpeningDialog>>()
const templateDialog = ref<InstanceType<typeof TemplateDialog>>()
const canManageTemplate = computed(
  () => checkPermi(['quality:review:query']) && checkPermi(['quality:review:manage'])
)
const canArchive = computed(
  () => checkPermi(['quality:review:archive']) && checkPermi(['quality:review:download'])
)
const canSetNumber = computed(
  () => checkPermi(['quality:review:opening']) && checkPermi(['quality:review:manage'])
)
const table = ref<{ clearSelection(): void }>()
const filters = ref<InstanceType<typeof QualityFilters>>()
const selectedIds = ref<number[]>([])
const applied = shallowRef<Row>()
function openArchive() {
  if (!applied.value || loading.value) return
  if (!filters.value?.matches(applied.value)) {
    return ElMessage.warning('筛选条件已更改，请先查询后再归档')
  }
  archive.value?.open(applied.value, selectedIds.value)
}
function clearSelection() {
  selectedIds.value = []
  table.value?.clearSelection()
}
function selectReports(reports: Row[]) {
  selectedIds.value = reports.map((row) => row.reviewId)
}
function selectable(row: Row) {
  return row.status === 'CONFIRMED' && can(row, 'download')
}
const sentDateAsc = ref(false)
const params = ref<Row>({ ...period(), pageNo: 1, pageSize: 20 }),
  rows = ref<Row[]>([]),
  total = ref(0),
  loading = ref(false)
const historyVisible = ref(false),
  historyLoading = ref(false),
  events = ref<Row[]>([]),
  active = ref<Row>({}),
  more = ref(false)
const can = (r: Row, k: string) => r.allowedActions.includes(k)
function canView(row: Row) {
  if (row.status === 'DRAFT') return row.editorId === user.getUser.id
  return row.status !== 'VOID' || can(row, 'history')
}
const canDeleteDraft = (row: Row) => row.status === 'DRAFT' && !!row.draftId && can(row, 'delete')
let sequence = 0
async function load(): Promise<void> {
  if (!isCurrent()) return
  const n = ++sequence
  loading.value = true
  applied.value = undefined
  try {
    const query = { ...params.value }
    const r = await getReview('page', { ...query, sentDateAsc: sentDateAsc.value })
    if (n === sequence && isCurrent()) {
      const lastPage = Math.max(1, Math.ceil(r.total / query.pageSize))
      if (query.pageNo > lastPage) {
        params.value.pageNo = lastPage
        return await load()
      }
      delete query.pageNo
      delete query.pageSize
      applied.value = query
      rows.value = r.list
      total.value = r.total
    }
  } catch (error) {
    if (n === sequence) {
      rows.value = []
      total.value = 0
      clearSelection()
      throw error
    }
  } finally {
    if (n === sequence) loading.value = false
  }
}
function sortBySentDate({ order }: { order: 'ascending' | 'descending' | null }) {
  sentDateAsc.value = order === 'ascending'
  params.value.pageNo = 1
  load()
}
function search(f: Row) {
  clearSelection()
  params.value = { ...f, pageNo: 1, pageSize: params.value.pageSize }
  load()
}
function refresh() {
  clearSelection()
  return load()
}
let historySequence = 0
async function history(r: Row, append = false) {
  if (append && (historyLoading.value || !more.value)) return
  const n = ++historySequence
  if (!append) {
    active.value = r
    events.value = []
    more.value = false
    historyVisible.value = true
  }
  historyLoading.value = true
  try {
    const page = await getReview<Row[]>('history', {
      reviewId: r.reviewId,
      beforeId: append ? events.value.at(-1)?.id : undefined
    })
    if (n !== historySequence || !isCurrent()) return
    // 编号顺延覆盖全部版本。页面可能在调整前打开，历史下载以本次查询的编号为准。
    if (page[0]?.reportNo) active.value = { ...active.value, reportNo: page[0].reportNo }
    events.value.push(...page)
    more.value = page.length === 20
  } finally {
    if (n === historySequence) historyLoading.value = false
  }
}
async function compare(e: Row) {
  e.diff = e.diff
    ? null
    : await getReview('diff', { reviewId: active.value.reviewId, versionId: e.versionId })
}
async function promptReason(title: string) {
  return ElMessageBox.prompt('请填写原因', title, {
    inputPattern: /\S/,
    inputErrorMessage: '原因不能为空'
  }).then(
    (r) => r.value,
    () => null
  )
}
async function deleteDraft(r: Row) {
  if (!isCurrent() || !canDeleteDraft(r)) return
  let reason = ''
  if (r.editorId !== user.getUser.id) {
    reason = (await promptReason('删除草稿')) || ''
    if (!reason) return
  } else if (
    !(await ElMessageBox.confirm('确认删除草稿？', '提示').then(
      () => true,
      () => false
    ))
  )
    return
  if (!isCurrent()) return
  await writeReview('discard-draft', {
    reviewId: r.reviewId,
    draftId: r.draftId,
    lockVersion: r.lockVersion,
    reason
  })
  await refresh()
}
async function cancelReport(r: Row) {
  const reason = await promptReason('作废 ' + r.reportNo + '（不再计入统计）')
  if (!reason || !isCurrent()) return
  await writeReview('void', { reviewId: r.reviewId, lockVersion: r.lockVersion, reason })
  await refresh()
}
const reminding = ref(new Set<number>())
async function remind(row: Row) {
  const { reviewId, versionId, lockVersion, reportNo, replyNames } = row
  if (!can(row, 'remind') || reminding.value.has(reviewId)) return
  reminding.value.add(reviewId)
  try {
    const notifySd = row.replyStatus === '无需回复'
    const pending = row.findingCount - row.repliedCount
    const followUp = [
      row.latePendingCount && row.latePendingCount + ' 条逾期',
      row.deferredPendingCount && row.deferredPendingCount + ' 条延期回复中',
      row.pastExpectedCount && row.pastExpectedCount + ' 条已超预计完成日期'
    ]
      .filter(Boolean)
      .join('，')
    const tasks = [
      pending && pending + ' 条发现项未回复' + (followUp ? '（' + followUp + '）' : ''),
      row.missingDelayCount && row.missingDelayCount + ' 条待补延期信息'
    ]
      .filter(Boolean)
      .join('，')
    const names = replyNames ? `（${replyNames}）` : ''
    const confirmed = await ElMessageBox.confirm(
      notifySd
        ? `确认向 SD（${row.sdName}）补发报告 ${reportNo} 的无发现项通知吗？该报告无需回复。`
        : `报告 ${reportNo} 还有 ${tasks}。确认向本报告的所有指定回复人${names}发送邮件提醒吗？已停用或无回复权限的人员将自动跳过。`,
      notifySd ? '通知 SD' : '邮件提醒',
      { confirmButtonText: notifySd ? '补发通知' : '发送提醒', cancelButtonText: '取消' }
    ).then(
      () => true,
      () => false
    )
    if (!confirmed || !isCurrent()) return
    await writeReview('remind', { reviewId, versionId, lockVersion })
    if (isCurrent()) ElMessage.success(notifySd ? '已提交 SD 通知' : '已提交邮件提醒')
  } finally {
    reminding.value.delete(reviewId)
  }
}
onQualityList(load)
</script>
<template>
  <el-alert
    v-if="!tenantActive"
    type="warning"
    :closable="false"
    title="租户已切换，请刷新页面后继续。"
  />
  <ContentWrap v-else
    ><QualityFilters ref="filters" review :platforms="platforms" @search="search"
  /></ContentWrap>
  <ContentWrap v-if="tenantActive">
    <div class="toolbar">
      <b>QC 项目审核</b>
      <div>
        <template v-if="canArchive && selectedIds.length">
          已勾选 {{ selectedIds.length }} 份
          <el-button link type="primary" @click="clearSelection">清空</el-button>
        </template>
        <el-button v-if="canManageTemplate" @click="templateDialog?.open()">报告模板</el-button>
        <el-button v-if="canSetNumber" @click="opening?.open()">编号设置</el-button>
        <el-button v-if="canArchive" :disabled="!applied || !total || loading" @click="openArchive"
          ><Icon icon="ep:folder-opened" class="mr-5px" />批量归档</el-button
        >
        <el-button type="primary" v-hasPermi="['quality:review:create']" @click="drawer?.open()">
          <Icon icon="ep:plus" /> 新增审核
        </el-button>
      </div>
    </div>
    <el-table
      ref="table"
      v-loading="loading"
      :data="rows"
      row-key="reviewId"
      stripe
      :default-sort="{ prop: 'sentDate', order: 'descending' }"
      @sort-change="sortBySentDate"
      @selection-change="selectReports"
    >
      <el-table-column
        v-if="canArchive"
        type="selection"
        width="44"
        fixed
        reserve-selection
        :selectable="selectable"
      />
      <el-table-column label="报告编号" min-width="205" fixed>
        <template #default="{ row }">
          <el-button
            v-if="row.reportNo && canView(row)"
            link
            type="primary"
            @click="drawer?.open(row)"
            >{{ row.reportNo }}</el-button
          >
          <span v-else>{{ row.reportNo || row.baseId || '待确认 · #' + row.reviewId }}</span>
          <small v-if="row.status === 'DRAFT' && row.editorId !== user.getUser.id"
            >编辑人 #{{ row.editorId }}</small
          >
          <small v-else>
            {{ row.versionNo ? 'V' + row.versionNo + ' · ' : '' }}{{ row.platformName }}
            {{
              row.itemTypes
                ?.split(',')
                .map((k: string) => types[k])
                .join('、')
            }}
          </small>
        </template>
      </el-table-column>
      <el-table-column label="回复进度" width="226">
        <template #default="{ row }"
          ><ReplyProgress :row="row" :scope="params.replyScope"
        /></template>
      </el-table-column>
      <el-table-column label="指定回复人" prop="replyNames" min-width="126" show-overflow-tooltip />
      <el-table-column label="SD" prop="sdName" min-width="92" show-overflow-tooltip />
      <el-table-column label="QC" prop="qcName" min-width="92" show-overflow-tooltip />
      <el-table-column
        label="发送给 SD 日期"
        prop="sentDate"
        width="150"
        sortable="custom"
        :sort-orders="['descending', 'ascending']"
      />
      <el-table-column label="操作" fixed="right" width="264"
        ><template #default="{ row }">
          <div class="review-actions">
            <el-button v-if="canView(row)" link type="primary" @click="drawer?.open(row)"
              >查看</el-button
            >
            <el-button
              class="action-edit"
              link
              type="primary"
              v-if="
                (row.status === 'DRAFT' && can(row, 'update')) ||
                (row.status === 'CONFIRMED' && can(row, 'revise') && can(row, 'confirm'))
              "
              @click="drawer?.open(row, true)"
              >{{ row.status === 'DRAFT' ? '编辑' : '修改' }}</el-button
            >
            <el-button
              class="action-submit"
              v-if="row.status === 'DRAFT' && row.draftId && can(row, 'confirm')"
              link
              type="primary"
              @click="drawer?.submitDraft(row)"
              >提交</el-button
            >
            <ReportDownload
              v-if="can(row, 'download')"
              link
              :report="row"
              class="action-download"
            />
            <el-button
              class="action-history"
              link
              type="primary"
              v-if="can(row, 'history')"
              @click="history(row)"
              >修改记录</el-button
            >
            <el-dropdown
              v-if="can(row, 'remind') || canDeleteDraft(row) || can(row, 'void')"
              class="action-more"
              trigger="click"
            >
              <el-button link type="primary">更多<Icon icon="ep:arrow-down" /></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-if="can(row, 'remind')"
                    :disabled="reminding.has(row.reviewId)"
                    @click="remind(row)"
                    >{{ row.replyStatus === '无需回复' ? '通知 SD' : '邮件提醒' }}</el-dropdown-item
                  >
                  <el-dropdown-item v-if="canDeleteDraft(row)" @click="deleteDraft(row)">
                    <span class="text-red-500">删除草稿</span>
                  </el-dropdown-item>
                  <el-dropdown-item v-if="can(row, 'void')" @click="cancelReport(row)">
                    <span class="text-red-500">作废</span>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </template></el-table-column
      >
    </el-table>
    <Pagination
      v-model:page="params.pageNo"
      v-model:limit="params.pageSize"
      :total="total"
      @pagination="load"
    />
  </ContentWrap>
  <el-drawer
    v-if="tenantActive"
    v-model="historyVisible"
    size="min(900px,95vw)"
    :title="'修改记录 · ' + active.reportNo"
    append-to-body
  >
    <el-timeline v-loading="historyLoading && !events.length" class="min-h-80px">
      <el-timeline-item
        v-for="entry in events"
        :key="entry.id"
        :timestamp="dayjs(entry.createdAt).format('YYYY-MM-DD HH:mm:ss')"
        placement="top"
      >
        <b>{{ entry.action }} {{ entry.versionNo ? 'V' + entry.versionNo : '' }}</b
        >　{{ entry.operatorName }}
        <p v-if="entry.reason">{{ entry.reason }}</p>
        <div v-if="entry.versionId">
          <el-button link type="primary" @click="drawer?.open(active, false, entry.versionId)"
            >查看该版</el-button
          >
          <el-button link type="primary" v-if="entry.versionNo > 1" @click="compare(entry)">{{
            entry.diff ? '收起对比' : '与上一版对比'
          }}</el-button>
          <ReportDownload
            v-if="entry.versionNo"
            v-hasPermi="['quality:review:download']"
            link
            :report="active"
            :version-id="entry.versionId"
            :version-no="entry.versionNo"
            class="ml-10px"
          />
          <ChangeTable v-if="entry.diff" :rows="entry.diff" /> </div
      ></el-timeline-item>
    </el-timeline>
    <el-button v-if="more" :loading="historyLoading" @click="history(active, true)"
      >加载更多</el-button
    >
  </el-drawer>
  <ReportDrawer
    v-if="tenantActive"
    ref="drawer"
    :reply-scope="params.replyScope"
    :platforms="platforms"
    @changed="refresh"
  />
  <ArchiveDialog v-if="tenantActive && canArchive" ref="archive" />
  <OpeningDialog v-if="tenantActive && canSetNumber" ref="opening" @changed="refresh" />
  <TemplateDialog v-if="tenantActive && canManageTemplate" ref="templateDialog" />
</template>
<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.review-actions {
  display: grid;
  grid-template-columns: 34px 34px 46px 58px auto;
  column-gap: 4px;
  place-items: center start;
}

.review-actions > .el-button {
  margin-left: 0;
}

.action-edit {
  grid-column: 2;
}

.action-submit,
.action-download {
  grid-column: 3;
}

.action-history {
  grid-column: 4;
}

.action-more {
  grid-column: 5;
}

small {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--el-text-color-secondary);
}
</style>
