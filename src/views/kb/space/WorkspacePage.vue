<template>
  <ContentWrap>
    <KbPageHeader :title="title" />
    <SpaceSearch v-if="kind === 'search'" :spaces="spaces" @open-document="(_, id) => open(id)" />
    <template v-else>
      <el-form v-if="kind === 'review'" inline>
        <el-form-item label="知识库">
          <el-select v-model="spaceId" clearable class="!w-200px" @change="reload">
            <el-option
              v-for="space in spaces"
              :key="space.id"
              :label="space.name"
              :value="space.id"
            />
          </el-select>
        </el-form-item>
        <el-checkbox v-model="onlyDue" @change="reload">只看已到期和临期</el-checkbox>
        <el-button class="ml-12px" @click="reload">刷新</el-button>
      </el-form>
      <el-tabs v-if="kind !== 'review'" v-model="personalType" @tab-change="filterPersonal">
        <el-tab-pane label="全部" name="" />
        <el-tab-pane label="知识库" name="SPACE" />
        <el-tab-pane label="文件夹" name="FOLDER" />
        <el-tab-pane label="文档" name="DOCUMENT" />
      </el-tabs>
      <el-table v-loading="loading" :data="kind === 'review' ? reviews : nodes">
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
          <el-table-column prop="number" label="文档编号" />
          <el-table-column prop="dueDate" label="应审日期" />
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
        v-if="kind !== 'review'"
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
    :has-next="Boolean(nextReview)"
    @submitted="reload"
    @next="openNext"
  />
</template>
<script setup lang="ts">
import KbPageHeader from './KbPageHeader.vue'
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
import { kbTime } from './kbTime'

const route = useRoute()
const router = useRouter()
const kind = computed(() => String(route.meta.kbPage ?? route.path.split('/').at(-1)))
const titles: Record<string, string> = {
  search: '知识库搜索',
  favorite: '我的收藏',
  recent: '最近浏览',
  review: '审阅工作台'
}
const title = computed(() => titles[kind.value])
const spaces = ref<KbSpace[]>([])
const names = computed(() =>
  Object.fromEntries(spaces.value.map((space) => [space.id, space.name]))
)
const nodes = ref<PersonalItem[]>([])
const personalType = ref<PersonalType | ''>('')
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
  if ('nodeId' in row) return open(row.nodeId)
  if (row.type === 'SPACE') return router.push('/kb/space/' + row.spaceId)
  if (row.type === 'FOLDER') return router.push(`/kb/space/${row.spaceId}/folder/${row.id}`)
  return open(row.id)
}
const reviews = ref<ReviewSummary[]>([])
const spaceId = ref<number>()
const onlyDue = ref(true)
const loading = ref(false)
let generation = 0
let reviewAttempt = 0
const reviewDialog = ref<InstanceType<typeof ReviewDialog>>()
const activeReview = ref<number>()
const nextReview = computed(() => {
  const current = reviews.value.findIndex((item) => item.nodeId === activeReview.value)
  return current >= 0 ? reviews.value[current + 1] : reviews.value[0]
})

async function openReview(id: number) {
  const attempt = ++reviewAttempt
  const document = await getDocument(id)
  if (attempt !== reviewAttempt || kind.value !== 'review') return
  activeReview.value = id
  await reviewDialog.value?.open(id, document.node.actions.includes('EDIT'))
}

function openNext() {
  if (nextReview.value) return openReview(nextReview.value.nodeId)
}

function open(id: number) {
  return router.push('/kb/node/' + id)
}
async function reload() {
  const attempt = ++generation
  const page = kind.value
  loading.value = true
  try {
    if (page === 'review') {
      const rows = await listReviewWorkbench(spaceId.value, onlyDue.value)
      if (attempt === generation) reviews.value = rows
    } else if (page === 'favorite' || page === 'recent') {
      const result = await pagePersonal({
        kind: page === 'favorite' ? 'FAVORITE' : 'RECENT',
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
