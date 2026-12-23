<script setup lang="ts">
import type { Row } from '@/api/quality'
import ReportDownload from './ReportDownload.vue'
import dayjs from 'dayjs'
import { ElMessageBox, ElMessage } from 'element-plus'
import { useUserStore } from '@/store/modules/user'
import { getReview, writeReview, types, period, platforms } from '@/api/quality'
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
const correctVisible = ref(false),
  impact = ref<Row>({}),
  newPlatform = ref(''),
  reason = ref('')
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
async function correct(r: Row) {
  active.value = r
  impact.value = await getReview('platform-impact', { projectId: r.projectId })
  newPlatform.value = ''
  reason.value = ''
  correctVisible.value = true
}
async function submitCorrection() {
  if (!reason.value.trim() || !newPlatform.value) return ElMessage.warning('请选择新平台并填写原因')
  await writeReview('correct-platform', {
    projectId: active.value.projectId,
    platformCode: newPlatform.value,
    reason: reason.value,
    lockVersion: impact.value.lockVersion
  })
  correctVisible.value = false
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
          ><el-button v-if="row.reportNo" link type="primary" @click="drawer?.open(row)">{{
            row.reportNo
          }}</el-button
          ><span v-else>待确认 · #{{ row.reviewId }}</span></template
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
      <el-table-column label="发送日期" prop="sentDate" width="114" />
      <el-table-column label="发现项" prop="findingCount" align="center" width="78" />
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
      <el-table-column label="操作" fixed="right" width="366"
        ><template #default="{ row }">
          <el-button
            link
            type="primary"
            v-if="can(row, 'update') || (can(row, 'revise') && can(row, 'confirm'))"
            @click="drawer?.open(row, true)"
            >{{ row.status === 'DRAFT' ? '编辑' : '修改' }}</el-button
          >
          <el-button
            v-if="row.status === 'DRAFT' && row.draftId && can(row, 'confirm')"
            link
            type="primary"
            @click="drawer?.submitDraft(row)"
            >提交</el-button
          >
          <el-button
            v-if="can(row, 'revise') && can(row, 'confirm') && row.findingCount > 0"
            link
            type="primary"
            @click="drawer?.open({ ...row, replyMode: true, findingNo: 1 }, true)"
            >编辑回复</el-button
          >
          <ReportDownload v-if="can(row, 'download')" link :report="row" class="mx-10px" />
          <el-button link type="primary" v-if="can(row, 'history')" @click="history(row)"
            >修改记录</el-button
          >
          <el-button link type="danger" v-if="can(row, 'delete')" @click="discard(row)"
            >删除</el-button
          >
          <el-dropdown
            v-if="can(row, 'void') || can(row, 'correct-platform')"
            class="ml-8px"
            trigger="click"
          >
            <el-button link>更多<Icon icon="ep:arrow-down" /></el-button>
            <template #dropdown
              ><el-dropdown-menu>
                <el-dropdown-item v-if="can(row, 'correct-platform')" @click="correct(row)"
                  >更正平台</el-dropdown-item
                >
                <el-dropdown-item v-if="can(row, 'void')" @click="cancelReport(row)"
                  >作废报告</el-dropdown-item
                >
              </el-dropdown-menu></template
            ></el-dropdown
          >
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
  <el-dialog v-model="correctVisible" title="更正整个项目的平台" width="470px">
    <p>{{ active.baseId }} · 当前平台 {{ impact.platformName }}</p>
    <p
      >影响 {{ impact.total }} 份报告（{{ impact.first }} 至
      {{ impact.last }}），历史月份按新平台汇总。</p
    >
    <el-select v-model="newPlatform" placeholder="选择正确的平台"
      ><el-option v-for="p in platforms()" :key="p.value" :value="p.value" :label="p.label"
    /></el-select>
    <el-input type="textarea" v-model="reason" placeholder="填写更正原因" class="mt-15px" />
    <template #footer
      ><el-button @click="correctVisible = false">取消</el-button
      ><el-button type="primary" @click="submitCorrection">确认更正</el-button></template
    >
  </el-dialog>
</template>
<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
small {
  display: block;
  color: var(--el-text-color-secondary);
}
</style>
