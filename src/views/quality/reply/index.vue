<script setup lang="ts">
import type { Row, ReportForm } from '@/api/quality'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getReview, writeReview, types } from '@/api/quality'
import { checkPermi } from '@/utils/permission'
import { UserSelect } from '@/views/system/user/components'
defineOptions({ name: 'QualityReply' })
const canSubmit = computed(() => checkPermi(['quality:reply:submit']))
const defaults = (): Row => ({})
const filters = ref(defaults())
const applied = ref(defaults())
const pageNo = ref(1),
  pageSize = ref(20),
  total = ref(0)
const rows = ref<Row[]>([])
const loading = ref(false),
  saving = ref(false),
  visible = ref(false)
const active = ref<Row>()
const replies = ref<Record<string, string>>({})
const form = computed<ReportForm | undefined>(() => active.value?.version.snapshot.form)
const lines = computed(() => form.value?.findings || [])
const hasChanges = computed(() =>
  lines.value.some((row) => (row.reply || '') !== replies.value[row.findingKey])
)
const filledCount = computed(
  () => lines.value.filter((row) => replies.value[row.findingKey]?.trim()).length
)
const prefilled = computed(() => lines.value.some((row) => row.reply?.trim()))
let request = 0
async function load() {
  const seq = ++request
  loading.value = true
  try {
    const data = await getReview('reply-page', {
      ...applied.value,
      pageNo: pageNo.value,
      pageSize: pageSize.value
    })
    if (seq !== request) return
    total.value = data.total
    rows.value = data.list
    if (!rows.value.length && pageNo.value > 1) {
      pageNo.value--
      await load()
    }
  } finally {
    if (seq === request) loading.value = false
  }
}
function search() {
  applied.value = {
    ...filters.value,
    replyStatus: filters.value.replyStatus || undefined,
    overdue: filters.value.overdue || undefined
  }
  pageNo.value = 1
  load()
}
function reset() {
  filters.value = defaults()
  search()
}
async function open(row: Row) {
  if (loading.value) return
  loading.value = true
  try {
    active.value = await getReview('reply-detail', { reviewId: row.reviewId })
    replies.value = Object.fromEntries(lines.value.map((row) => [row.findingKey, row.reply || '']))
    visible.value = true
  } finally {
    loading.value = false
  }
}
async function close() {
  if (saving.value) return
  if (
    hasChanges.value &&
    !(await ElMessageBox.confirm('放弃尚未提交的回复？', '提示').then(
      () => true,
      () => false
    ))
  )
    return
  visible.value = false
}
async function submit() {
  if (!active.value || saving.value) return
  if (!filledCount.value) return ElMessage.warning('请至少填写一条发现项回复')
  const review = active.value.review
  saving.value = true
  try {
    const omitted = lines.value.length - filledCount.value
    if (
      omitted &&
      !(await ElMessageBox.confirm(
        '还有 ' + omitted + ' 条发现项未填写回复，提交后整份报告将标记为已回复。',
        '确认提交',
        { confirmButtonText: '继续提交', cancelButtonText: '返回填写' }
      ).then(
        () => true,
        () => false
      ))
    )
      return
    await writeReview('answer', {
      reviewId: review.id,
      lockVersion: review.lockVersion,
      replies: lines.value.map((item) => ({
        findingKey: item.findingKey,
        reply: replies.value[item.findingKey]
      }))
    })
    visible.value = false
    ElMessage.success('回复已生效')
    await load()
  } finally {
    saving.value = false
  }
}
onMounted(load)
</script>
<template>
  <ContentWrap>
    <el-form inline class="search" @submit.prevent="search">
      <el-form-item label="项目号"
        ><el-input
          v-model.trim="filters.baseId"
          clearable
          placeholder="输入项目号"
          style="width: 165px"
      /></el-form-item>
      <el-form-item label="报告编号"
        ><el-input
          v-model.trim="filters.reportNo"
          clearable
          placeholder="输入报告编号"
          style="width: 200px"
      /></el-form-item>
      <el-form-item label="QC"
        ><UserSelect v-model="filters.qcUserId" style="width: 160px"
      /></el-form-item>
      <el-form-item label="回复状态"
        ><el-select
          v-model="filters.replyStatus"
          @change="
            (value) => {
              if (value !== '待回复') filters.overdue = false
            }
          "
          placeholder="全部"
          style="width: 125px"
          ><el-option label="全部" value="" /><el-option value="待回复" /><el-option
            value="已回复" /></el-select
      ></el-form-item>
      <el-form-item
        ><el-checkbox
          v-model="filters.overdue"
          @change="
            (value) => {
              if (value) filters.replyStatus = '待回复'
            }
          "
          >仅逾期</el-checkbox
        ></el-form-item
      >
      <el-form-item
        ><el-button native-type="submit" type="primary"
          ><Icon icon="ep:search" class="mr-5px" />查询</el-button
        ><el-button @click="reset">重置</el-button></el-form-item
      >
    </el-form>
  </ContentWrap>
  <ContentWrap>
    <el-table
      :data="rows"
      v-loading="loading"
      stripe
      row-key="reviewId"
      empty-text="暂无符合条件的回复任务"
    >
      <el-table-column label="项目号" prop="baseId" min-width="130" />
      <el-table-column label="报告编号" prop="reportNo" min-width="205" />
      <el-table-column label="平台" prop="platformName" width="90" />
      <el-table-column label="SD" prop="sdName" min-width="92" />
      <el-table-column label="QC" prop="qcName" min-width="92" />
      <el-table-column label="发送日期" prop="sentDate" width="112" />
      <el-table-column label="回复截止日期" width="155"
        ><template #default="{ row }"
          ><span :class="{ late: row.overdue }">{{ row.dueDate }}</span>
          <el-tag type="danger" size="small" v-if="row.overdue">逾期</el-tag></template
        ></el-table-column
      >
      <el-table-column label="发现项" prop="findingCount" width="75" />
      <el-table-column label="指定回复人" prop="replyNames" min-width="140" show-overflow-tooltip />
      <el-table-column label="回复状态" width="100"
        ><template #default="{ row }"
          ><el-tag :type="row.replyStatus === '已回复' ? 'success' : 'warning'">{{
            row.replyStatus
          }}</el-tag></template
        ></el-table-column
      >
      <el-table-column label="实际回复人" prop="replyAuthor" min-width="108" />
      <el-table-column label="回复时间" prop="answeredAt" min-width="174" />
      <el-table-column label="操作" fixed="right" width="105"
        ><template #default="{ row }"
          ><el-button type="primary" link @click="open(row)">{{
            !canSubmit ? '查看' : row.replyStatus === '待回复' ? '回复' : '修改'
          }}</el-button></template
        ></el-table-column
      >
    </el-table>
    <Pagination v-model:page="pageNo" v-model:limit="pageSize" :total="total" @pagination="load" />
  </ContentWrap>
  <el-drawer
    v-model="visible"
    title="发现项回复"
    size="min(760px, 95vw)"
    :before-close="close"
    destroy-on-close
  >
    <template v-if="active && form?.response">
      <el-descriptions :column="2" border>
        <el-descriptions-item label="报告编号" :span="2">{{
          active.review.reportNo
        }}</el-descriptions-item>
        <el-descriptions-item label="专题负责人">{{
          active.version.snapshot.sdName
        }}</el-descriptions-item>
        <el-descriptions-item label="QC 审查员">{{
          active.version.snapshot.qcName
        }}</el-descriptions-item>
        <el-descriptions-item label="指定回复人">{{ form.response.names }}</el-descriptions-item>
        <el-descriptions-item label="截止日期">{{ form.dueDate }}</el-descriptions-item>
      </el-descriptions>
      <p v-if="form.response.author"
        >上次回复　{{ form.response.author }}　{{ form.response.answeredAt }}</p
      >
      <p v-else-if="prefilled">以下包含 QC 预填的回复，请核对后提交。</p>
      <p v-if="form.response.text">历史整份回复　{{ form.response.text }}</p>
      <h3>发现项（{{ lines.length }}）</h3>
      <div class="issue" v-for="(item, i) in lines" :key="item.findingKey">
        <b
          >{{ i + 1 }}．{{ types[item.findingType || ''] }} ·
          {{ form.items.find((x) => x.itemKey === item.itemKey)?.content }}</b
        >
        <p>{{ item.description }}</p>
        <el-input
          v-model="replies[item.findingKey]"
          type="textarea"
          :autosize="{ minRows: 3 }"
          maxlength="32767"
          :readonly="!canSubmit || saving"
          :aria-label="'发现项 ' + (i + 1) + ' 回复'"
          placeholder="填写本条发现项的回复"
        />
      </div>
    </template>
    <template #footer>
      <el-button @click="close">关闭</el-button>
      <el-button
        v-if="canSubmit"
        type="primary"
        :loading="saving"
        :disabled="!filledCount || (form?.response?.submitted && !hasChanges)"
        @click="submit"
        >{{ form?.response?.submitted ? '保存修改' : '提交回复' }}</el-button
      ></template
    >
  </el-drawer>
</template>
<style scoped>
.search :deep(.el-form-item) {
  margin: 0 16px 12px 0;
}
.late {
  color: var(--el-color-danger);
}
.issue {
  background: var(--el-fill-color-light);
  padding: 12px 16px;
  margin: 10px 0;
  border-radius: 6px;
  overflow-wrap: anywhere;
}
.issue p {
  white-space: pre-wrap;
  margin: 8px 0;
}
h3 {
  font-size: 16px;
  margin: 22px 0 12px;
}
</style>
