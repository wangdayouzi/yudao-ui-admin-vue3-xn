<template>
  <ContentWrap>
    <SpaceSearch v-if="kind === 'search'" :spaces="spaces" @open-document="(_, id, keyword) => open(id, keyword)" />
    <template v-else>
      <el-form v-if="kind === 'review'" inline @submit.prevent="reload">
        <el-form-item label="知识库">
          <el-select v-model="spaceId" filterable clearable placeholder="全部知识库" class="!w-200px" @change="changeReviewSpace">
            <el-option
              v-for="space in spaces"
              :key="space.id"
              :label="space.name"
              :value="space.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="文档">
          <el-input v-model="reviewKeyword" clearable placeholder="名称或编号" />
        </el-form-item>
        <el-form-item label="待审状态">
          <el-select
            v-model="reviewStage"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            placeholder="全部状态"
            class="!w-190px"
          >
            <el-option v-for="(stage, value) in reviewStages" :key="value" :label="stage.label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="最近结论">
          <el-select
            v-model="reviewStatus"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            placeholder="全部状态"
            class="!w-190px"
          >
            <el-option label="未审阅" value="UNREVIEWED" />
            <el-option v-for="(label, value) in reviewLabels" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item><el-button native-type="submit">刷新</el-button></el-form-item>
      </el-form>
      <el-form v-if="kind !== 'review'" inline @submit.prevent="filterPersonal">
        <el-form-item label="知识库">
          <el-select v-model="personalSpaceId" clearable filterable class="!w-220px" @change="filterPersonal">
            <el-option v-for="space in spaces" :key="space.id" :value="space.id" :label="space.name" />
          </el-select>
        </el-form-item>
        <el-form-item label="名称"><el-input v-model="personalKeyword" clearable @clear="filterPersonal" /></el-form-item>
        <el-button native-type="submit">搜索</el-button>
      </el-form>
      <el-tabs v-if="kind !== 'review'" v-model="personalType" @tab-change="filterPersonal">
        <el-tab-pane label="全部" name="" />
        <el-tab-pane label="知识库" name="SPACE" />
        <el-tab-pane label="文件夹" name="FOLDER" />
        <el-tab-pane label="文档" name="DOCUMENT" />
      </el-tabs>
      <el-table v-loading="loading" :data="tableRows">
        <el-table-column label="名称" min-width="220">
          <template #default="{ row }">
            <el-button link type="primary" @click="showRow(row)">{{ row.title }}</el-button>
          </template>
        </el-table-column>
        <el-table-column v-if="kind !== 'review'" label="类型" width="100">
          <template #default="{ row }">{{ typeNames[row.type as PersonalType] }}</template>
        </el-table-column>
        <el-table-column v-if="kind !== 'review'" label="所属知识库">
          <template #default="{ row }">{{ names[row.spaceId] }}</template>
        </el-table-column>
        <template v-if="kind === 'review'">
          <el-table-column prop="number" label="文档编号" min-width="120" />
          <el-table-column label="所属知识库" min-width="130">
            <template #default="{ row }">{{ names[row.spaceId ?? spaceId ?? 0] ?? '—' }}</template>
          </el-table-column>
          <el-table-column label="待审状态" width="130">
            <template #default="{ row }">
              <el-tag size="small" :type="reviewStages[stageOf(row)].type">
                {{ reviewStages[stageOf(row)].label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="应审日期" width="120">
            <template #default="{ row }">{{ kbDate(row.dueDate) }}</template>
          </el-table-column>
          <el-table-column label="最近结论">
            <template #default="{ row }">{{
              row.status ? reviewLabels[row.status as ReviewResult] : '未审阅'
            }}</template>
          </el-table-column>
          <el-table-column label="操作"
            ><template #default="{ row }"
              ><el-button link @click="openReview(row.nodeId)">审阅</el-button></template
            ></el-table-column
          >
        </template>
        <el-table-column
          v-if="kind !== 'review'"
          :label="kind === 'favorite' ? '收藏时间' : '浏览时间'"
          width="180"
        >
          <template #default="{ row }">{{ kbTime(row.time) }}</template>
        </el-table-column>
        <el-table-column v-if="kind === 'favorite'" label="是否收藏">
          <template #default="{ row }"
            ><el-switch :model-value="true" aria-label="取消收藏" @change="unfavorite(row)"
          /></template>
        </el-table-column>
      </el-table>
      <Pagination
        v-if="kind === 'review'"
        v-model:page="pageNo"
        v-model:limit="pageSize"
        :total="filteredReviews.length"
      />
      <Pagination
        v-else
        v-model:page="pageNo"
        v-model:limit="pageSize"
        :total="total"
        @pagination="reload"
      />
    </template>
  </ContentWrap>
  <ReviewDialog
    ref="reviewDialog"
    title="文档审阅"
    workbench
    :has-next="Boolean(nextReview)"
    @submitted="reload"
    @next="openNext"
    @open-document="open"
  />
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  pagePersonal,
  markPersonal,
  type PersonalItem,
  type PersonalType
} from '@/api/kb/workspace'
import { listSpaces, type KbSpace } from '@/api/kb/space'
import {
  listReviewWorkbench,
  reviewLabels,
  type ReviewResult,
  type ReviewSummary
} from '@/api/kb/metadata'
import { getDocument } from '@/api/kb/document'
import ReviewDialog from './ReviewDialog.vue'
import SpaceSearch from './SpaceSearch.vue'
import { kbDate, kbTime } from './kbTime'

const route = useRoute()
const router = useRouter()
const kind = computed(() => String(route.meta.kbPage ?? route.path.split('/').at(-1)))
const spaces = ref<KbSpace[]>([])
const names = computed(() =>
  Object.fromEntries(spaces.value.map((space) => [space.id, space.name]))
)
const nodes = ref<PersonalItem[]>([])
const personalType = ref<PersonalType | ''>('')
const personalSpaceId = ref<number>()
const personalKeyword = ref('')
const pageNo = ref(1)
const pageSize = ref(10)
const total = ref(0)
const typeNames: Record<PersonalType, string> = {
  SPACE: '知识库',
  FOLDER: '文件夹',
  DOCUMENT: '文档'
}
function filterPersonal() {
  pageNo.value = 1
  return reload()
}
function showRow(row: PersonalItem | ReviewSummary) {
  if ('nodeId' in row) return openReview(row.nodeId)
  if (row.type === 'SPACE') return router.push('/kb/space/' + row.spaceId)
  if (row.type === 'FOLDER') return router.push(`/kb/space/${row.spaceId}/folder/${row.id}`)
  return open(row.id)
}
const reviews = ref<ReviewSummary[]>([])
const reviewKeyword = ref('')
const reviewStatus = ref<(ReviewResult | 'UNREVIEWED')[]>([])
const reviewStages = {
  OVERDUE: { label: '逾期待审', type: 'danger' },
  UPCOMING: { label: '临期待审', type: 'warning' },
  NORMAL: { label: '未到提醒期', type: 'success' },
  NO_RULE: { label: '未配置周期', type: 'info' },
  CLOSED: { label: '已替代或作废', type: 'info' }
} as const
type ReviewStage = keyof typeof reviewStages
const reviewStage = ref<ReviewStage[]>([])

function stageOf(row: ReviewSummary): ReviewStage {
  if (row.status === 'REPLACED' || row.status === 'ABOLISHED') return 'CLOSED'
  if (!row.dueDate) return 'NO_RULE'
  if (row.overdue) return 'OVERDUE'
  if (row.reminding) return 'UPCOMING'
  return 'NORMAL'
}

const filteredReviews = computed(() => {
  const keyword = reviewKeyword.value.trim().toLowerCase()
  return reviews.value.filter((row) =>
    (!reviewStage.value.length || reviewStage.value.includes(stageOf(row))) &&
    (!reviewStatus.value.length || reviewStatus.value.includes(row.status || 'UNREVIEWED')) &&
    (!keyword || row.title.toLowerCase().includes(keyword) || row.number?.toLowerCase().includes(keyword))
  )
})
const tableRows = computed<(ReviewSummary | PersonalItem)[]>(() =>
  kind.value === 'review' ? pageReviews.value : nodes.value
)
const pageReviews = computed(() =>
  filteredReviews.value.slice((pageNo.value - 1) * pageSize.value, pageNo.value * pageSize.value)
)
watch([reviewKeyword, reviewStage, reviewStatus], () => {
  if (kind.value === 'review') pageNo.value = 1
})
watch(filteredReviews, (rows) => {
  if (kind.value === 'review') {
    pageNo.value = Math.min(pageNo.value, Math.max(1, Math.ceil(rows.length / pageSize.value)))
  }
})
const spaceId = ref<number>()
const loading = ref(false)
let generation = 0
let reviewAttempt = 0
const reviewDialog = ref<InstanceType<typeof ReviewDialog>>()
const activeReview = ref<number>()
const nextReview = computed(() => {
  const current = filteredReviews.value.findIndex((item) => item.nodeId === activeReview.value)
  return current >= 0 ? filteredReviews.value[current + 1] : filteredReviews.value[0]
})

async function openReview(id: number) {
  const attempt = ++reviewAttempt
  const document = await getDocument(id)
  if (attempt !== reviewAttempt || kind.value !== 'review') return
  activeReview.value = id
  await reviewDialog.value?.open(id, document.node.actions.includes('EDIT'), document)
}

function openNext() {
  if (nextReview.value) return openReview(nextReview.value.nodeId)
}

function open(id: number, keyword?: string) {
  return router.push({ path: '/kb/node/' + id, query: { match: keyword } })
}
function changeReviewSpace() {
  pageNo.value = 1
  return reload()
}

async function reload() {
  const attempt = ++generation
  const page = kind.value
  loading.value = true
  try {
    if (page === 'review') {
      const rows = await listReviewWorkbench(spaceId.value, false)
      if (attempt === generation) reviews.value = rows
    } else if (page === 'favorite' || page === 'recent') {
      const result = await pagePersonal({
        kind: page === 'favorite' ? 'FAVORITE' : 'RECENT',
        spaceId: personalSpaceId.value,
        keyword: personalKeyword.value.trim() || undefined,
        type: personalType.value || undefined,
        pageNo: pageNo.value,
        pageSize: pageSize.value
      })
      if (attempt === generation) {
        nodes.value = result.list
        total.value = result.total
      }
    }
  } finally {
    if (attempt === generation) loading.value = false
  }
}
async function unfavorite(item: PersonalItem) {
  await markPersonal(item.type === 'SPACE' ? 'SPACE' : 'NODE', item.id, 'FAVORITE', false)
  if (nodes.value.length === 1 && pageNo.value > 1) pageNo.value--
  await reload()
}
watch(
  kind,
  () => {
    nodes.value = []
    reviews.value = []
    personalType.value = ''
    pageNo.value = 1
    void reload()
  },
  { immediate: true }
)
void listSpaces().then((items) => {
  spaces.value = items
})
</script>
