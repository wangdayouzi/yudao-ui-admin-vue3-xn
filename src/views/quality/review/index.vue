<script setup lang="ts">
import type { Row } from '@/api/quality'
import ReportDownload from './ReportDownload.vue'
import dayjs from 'dayjs'
import { ElMessageBox } from 'element-plus'
import { useUserStore } from '@/store/modules/user'
import { getReview, writeReview, types, period } from '@/api/quality'
import ReportDrawer from './ReportDrawer.vue'
import ChangeTable from './ChangeTable.vue'
import QualityFilters from '../QualityFilters.vue'
defineOptions({ name: 'QualityReview' })
const user = useUserStore()
const drawer = ref<InstanceType<typeof ReportDrawer>>()
const params = ref<Row>({ ...period(), pageNo: 1, pageSize: 20 }),
  rows = ref<Row[]>([]),
  total = ref(0),
  loading = ref(false)
const historyVisible = ref(false),
  events = ref<Row[]>([]),
  active = ref<Row>({}),
  more = ref(false)
const can = (r: Row, k: string) => r.allowedActions.includes(k)
let sequence = 0
async function load() {
  const n = ++sequence
  loading.value = true
  try {
    const r = await getReview('page', params.value)
    if (n === sequence) {
      rows.value = r.list
      total.value = r.total
    }
  } finally {
    if (n === sequence) loading.value = false
  }
}
function search(f: Row) {
  params.value = { ...f, pageNo: 1, pageSize: params.value.pageSize }
  load()
}
async function history(r: Row, append = false) {
  active.value = r
  if (!append) events.value = []
  const page = await getReview<Row[]>('history', {
    reviewId: r.reviewId,
    pageNo: events.value.length / 20 + 1
  })
  events.value.push(...page)
  more.value = page.length === 20
  historyVisible.value = true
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
async function discard(r: Row) {
  const title = '删除草稿'
  let reason = ''
  if (r.editorId !== user.getUser.id) {
    reason = (await promptReason(title)) || ''
    if (!reason) return
  } else if (
    !(await ElMessageBox.confirm('确认' + title + '？', '提示').then(
      () => true,
      () => false
    ))
  )
    return
  await writeReview('discard-draft', {
    reviewId: r.reviewId,
    draftId: r.draftId,
    lockVersion: r.lockVersion,
    reason
  })
  await load()
}
async function cancelReport(r: Row) {
  const reason = await promptReason('作废 ' + r.reportNo + '（不再计入统计）')
  if (!reason) return
  await writeReview('void', { reviewId: r.reviewId, lockVersion: r.lockVersion, reason })
  await load()
}
onMounted(load)
</script>
<template>
  <ContentWrap><QualityFilters review @search="search" /></ContentWrap>
  <ContentWrap>
    <div class="toolbar"
      ><b>QC 项目审核</b
      ><el-button type="primary" v-hasPermi="['quality:review:create']" @click="drawer?.open()"
        ><Icon icon="ep:plus" /> 新增审核</el-button
      ></div
    >
    <el-table v-loading="loading" :data="rows" row-key="reviewId" stripe>
      <el-table-column label="报告编号" min-width="205" fixed>
        <template #default="{ row }"
          ><el-button
            v-if="row.reportNo && (row.status !== 'VOID' || can(row, 'history'))"
            link
            type="primary"
            @click="drawer?.open(row)"
            >{{ row.reportNo }}</el-button
          ><span v-else>{{ row.reportNo || '待确认 · #' + row.reviewId }}</span></template
        >
      </el-table-column>
      <el-table-column label="项目号" prop="baseId" min-width="134" />
      <el-table-column label="平台" prop="platformName" min-width="88" />
      <el-table-column label="SD" prop="sdName" min-width="95" />
      <el-table-column label="QC" prop="qcName" min-width="95" />
      <el-table-column label="审核类别" min-width="145"
        ><template #default="{ row }">{{
          row.itemTypes
            ?.split(',')
            .map((k: string) => types[k])
            .join('、')
        }}</template></el-table-column
      >
      <el-table-column label="审核日期" prop="reviewDate" width="114" />
      <el-table-column label="提交时间" prop="sentDate" width="114">
        <template #header>
          <span title="取自报告中填写的「发送给 SD 的日期」，精确到天">提交时间</span>
        </template>
      </el-table-column>
      <el-table-column label="发现项" prop="findingCount" align="center" width="78" />
      <el-table-column label="回复状态" width="140"
        ><template #default="{ row }"
          >{{ row.replyStatus || '—' }}
          <el-tag type="danger" size="small" v-if="row.overdue">逾期</el-tag></template
        ></el-table-column
      >
      <el-table-column label="指定回复人" prop="replyNames" min-width="125" show-overflow-tooltip />
      <el-table-column label="回复截止日期" prop="dueDate" width="120" />
      <el-table-column label="实际回复人" prop="replyAuthor" min-width="102" />
      <el-table-column label="状态" width="140"
        ><template #default="{ row }">
          <el-tag
            :type="row.status === 'VOID' ? 'info' : row.status === 'DRAFT' ? 'warning' : 'success'"
            >{{ row.status === 'VOID' ? '已作废' : row.status === 'DRAFT' ? '草稿' : '已确认' }}
            {{ row.versionNo ? 'V' + row.versionNo : '' }}</el-tag
          >
          <small v-if="row.draftId && row.editorId !== user.getUser.id"
            >编辑人 #{{ row.editorId }}</small
          >
        </template></el-table-column
      >
      <el-table-column label="操作" fixed="right" width="270"
        ><template #default="{ row }">
          <div class="review-actions">
            <el-button
              link
              type="primary"
              v-if="can(row, 'update') || (can(row, 'revise') && can(row, 'confirm'))"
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
            <el-button
              class="action-danger"
              link
              type="danger"
              v-if="can(row, 'delete')"
              @click="discard(row)"
              >删除</el-button
            >
            <el-button
              class="action-danger"
              link
              type="danger"
              v-if="can(row, 'void')"
              @click="cancelReport(row)"
              >作废</el-button
            >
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
    v-model="historyVisible"
    size="min(900px,95vw)"
    :title="'修改记录 · ' + active.reportNo"
    append-to-body
  >
    <el-timeline>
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
    <el-button v-if="more" @click="history(active, true)">加载更多</el-button>
  </el-drawer>
  <ReportDrawer ref="drawer" @changed="load" />
</template>
<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
.review-actions {
  display: grid;
  grid-template-columns: 40px 60px 76px auto;
  column-gap: 8px;
  align-items: center;
  justify-items: start;
}
.review-actions > .el-button {
  margin-left: 0;
}
.action-submit,
.action-download {
  grid-column: 2;
}
.action-history {
  grid-column: 3;
}
.action-danger {
  grid-column: 4;
}
small {
  display: block;
  color: var(--el-text-color-secondary);
}
</style>
