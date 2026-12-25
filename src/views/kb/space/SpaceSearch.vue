<script setup lang="ts">
import type { AttributeDefinition, ReviewResult } from '@/api/kb/metadata'
import type { KbTree } from '@/api/kb/node'
import type { KbSearchQuery, KbSearchResult } from '@/api/kb/search'
import type { KbSpace } from '@/api/kb/space'
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useMessage } from '@/hooks/web/useMessage'
import { search, searchLabels } from '@/api/kb/search'
import { listDefinitions, reviewLabels } from '@/api/kb/metadata'
import UserSelect from '@/views/system/user/components/user-select.vue'
import { kbTime } from './kbTime'
import { multiText } from './kbAttributes'
import KbSearchText from './KbSearchText.vue'
import SpaceDocumentPanel from './SpaceDocumentPanel.vue'
import { getTree } from '@/api/kb/node'
import { checkPermi } from '@/utils/permission'

const props = defineProps<{
  spaces: KbSpace[]
  label?: string
  spaceId?: number
  lockLabelScope?: boolean
  fixedSpace?: boolean
  initialKeyword?: string
  externalKeyword?: boolean
  folderId?: number
  emptyText?: string
  documentLocation?: (id: number) => string
}>()
const fullTextEnabled = computed(() => props.spaces[0]?.fullTextEnabled !== false)
const emit = defineEmits<{ openDocument: [spaceId: number, nodeId: number, keyword?: string] }>()

const message = useMessage()
const loading = ref(false)
const route = useRoute()
const query = reactive<KbSearchQuery>({ pageNo: 1, pageSize: 10 })
const canSelectFolder = computed(
  () => !props.lockLabelScope && !props.fixedSpace && checkPermi(['kb:space:query'])
)
const folderOptions = ref<Array<{ id: number; label: string }>>([])
const folderLoading = ref(false)

watch(
  () => (canSelectFolder.value ? query.spaceId : undefined),
  async (spaceId, _, onCleanup) => {
    query.folderId = undefined
    folderOptions.value = []
    folderLoading.value = Boolean(spaceId)
    if (!spaceId) return

    let current = true
    onCleanup(() => {
      current = false
    })
    try {
      const { nodes } = await getTree(spaceId)
      if (!current) return
      const byId = new Map(nodes.map((node) => [node.id, node]))
      folderOptions.value = nodes
        .filter((node) => node.type === 'FOLDER')
        .map((node) => {
          const titles = [node.title]
          const visited = new Set([node.id])
          let parent = node.parentId == null ? undefined : byId.get(node.parentId)
          while (parent && !visited.has(parent.id)) {
            titles.unshift(parent.title)
            visited.add(parent.id)
            parent = parent.parentId == null ? undefined : byId.get(parent.parentId)
          }
          return { id: node.id, label: titles.join(' / ') }
        })
    } catch {
      // 目录请求失败时，知识库仍可按整库搜索。
    } finally {
      if (current) folderLoading.value = false
    }
  },
  { immediate: true }
)

const labelLoading = ref(false)
const labelOptions = ref<string[]>([])
let labelRequest = 0
async function loadLabels(visible: boolean) {
  if (!visible) return
  const request = ++labelRequest
  labelLoading.value = true
  try {
    const labels = await searchLabels(query.spaceId)
    if (request === labelRequest) labelOptions.value = labels
  } finally {
    if (request === labelRequest) labelLoading.value = false
  }
}
watch(
  () => query.spaceId,
  () => {
    query.label = undefined
    labelOptions.value = []
    labelRequest++
    labelLoading.value = false
  }
)
const creatableSpaces = computed(() =>
  props.spaces.filter((space) => space.actions.includes('UPLOAD'))
)
const canCreate = computed(
  () => !props.fixedSpace && checkPermi(['kb:document:update']) && creatableSpaces.value.length > 0
)
const createSpaceVisible = ref(false)
const createSpaceId = ref<number>()
const createLoading = ref(false)
const createTarget = ref<{ id: number; tree: KbTree }>()
const documentPanel = ref<InstanceType<typeof SpaceDocumentPanel>>()

function startCreate() {
  createSpaceId.value = undefined
  createSpaceVisible.value = true
}

async function openCreate() {
  const id = createSpaceId.value
  if (!id || createLoading.value) return
  createLoading.value = true
  try {
    const tree = await getTree(id)
    if (!tree.rootActions.includes('UPLOAD')) {
      message.warning('没有在该知识库新增内容的权限')
      return
    }
    createTarget.value = { id, tree }
    createSpaceVisible.value = false
    await nextTick()
    documentPanel.value?.openCreate(null, tree.rootActions)
  } finally {
    createLoading.value = false
  }
}
const results = ref<KbSearchResult[]>([])
const resultKeyword = ref('')

function openResult(row: KbSearchResult) {
  emit('openDocument', row.spaceId, row.id, resultKeyword.value || undefined)
}
const total = ref(0)
const fields = ref<AttributeDefinition[]>([])
const attributeLoadFailed = ref(false)
const attributeLoading = ref(false)
const attributeReload = ref(0)
/** 跨库搜索时按 spaceId 缓存属性定义，用于把属性 code 还原成名称、识别多选类型。 */
const definitionsBySpace = ref<Record<number, AttributeDefinition[]>>({})
const definitionRequests = new Map<number, Promise<void>>()
const textFilters = ref<Record<string, string>>({})
const selectFilters = ref<Record<string, string>>({})
const multiFilters = ref<Record<string, string[]>>({})
const dateFilters = ref<Record<string, string>>({})
const userFilters = ref<Record<string, number | undefined>>({})
const updated = ref<[Date, Date]>()
const spaceNames = computed(() =>
  Object.fromEntries(props.spaces.map((space) => [space.id, space.name]))
)
let generation = 0

function clearAttributeFilters() {
  textFilters.value = {}
  selectFilters.value = {}
  multiFilters.value = {}
  dateFilters.value = {}
  userFilters.value = {}
}

/** 按需加载某个库的属性定义，失败时缓存空数组避免反复重试。 */
function loadDefinitionsFor(spaceId: number): Promise<void> {
  if (definitionsBySpace.value[spaceId]) return Promise.resolve()
  const pending = definitionRequests.get(spaceId)
  if (pending) return pending
  const request = listDefinitions(spaceId)
    .then((definitions) => {
      definitionsBySpace.value = { ...definitionsBySpace.value, [spaceId]: definitions }
    })
    .catch(() => {
      definitionsBySpace.value = { ...definitionsBySpace.value, [spaceId]: [] }
    })
    .finally(() => {
      definitionRequests.delete(spaceId)
    })
  definitionRequests.set(spaceId, request)
  return request
}

/** 搜索结果可能跨库，补齐每行所属库的属性定义后才能正确展示属性名。 */
function ensureDefinitions(spaceIds: number[]) {
  return Promise.all([...new Set(spaceIds)].map((spaceId) => loadDefinitionsFor(spaceId)))
}

watch(
  () => [query.spaceId, attributeReload.value] as const,
  async ([spaceId], _, cleanup) => {
    let current = true
    cleanup(() => (current = false))
    fields.value = []
    clearAttributeFilters()
    attributeLoadFailed.value = false
    attributeLoading.value = Boolean(spaceId)
    if (!spaceId) return
    try {
      const definitions = await listDefinitions(spaceId)
      if (!current) return
      definitionsBySpace.value = { ...definitionsBySpace.value, [spaceId]: definitions }
      fields.value = definitions.filter((field) => field.enabled !== false)
    } catch {
      if (current) attributeLoadFailed.value = true
    } finally {
      if (current) attributeLoading.value = false
    }
  },
  { flush: 'sync' }
)

/** 按属性类型收集筛选值；多选值转成 JSON 数组字符串与后端存储格式一致。 */
function collectAttributeFilters(): Record<string, string> {
  const filters: Record<string, string> = {}
  for (const field of fields.value) {
    const value =
      field.type === 'MULTISELECT'
        ? multiFilters.value[field.code]?.length
          ? JSON.stringify(multiFilters.value[field.code])
          : undefined
        : field.type === 'SELECT'
          ? selectFilters.value[field.code]
          : field.type === 'DATE'
            ? dateFilters.value[field.code]
            : field.type === 'USER'
              ? userFilters.value[field.code]?.toString()
              : textFilters.value[field.code]
    const text = value?.trim()
    if (text) filters[field.code] = text
  }
  return filters
}

async function run() {
  const attempt = ++generation
  loading.value = true
  try {
    const filters = collectAttributeFilters()
    const keyword = query.keyword?.trim()
    const page = await search({
      ...query,
      keyword,
      folderId: props.fixedSpace ? props.folderId : query.spaceId ? query.folderId : undefined,
      updatedFrom: updated.value?.[0]?.toISOString(),
      updatedTo: updated.value?.[1]?.toISOString(),
      attributeFilters: Object.keys(filters).length ? JSON.stringify(filters) : undefined
    })
    if (attempt !== generation) return
    resultKeyword.value = keyword ?? ''
    results.value = page.list
    total.value = page.total
    // 不等属性定义加载完再渲染，先出结果，名称回填后自动更新。
    void ensureDefinitions(page.list.map((row) => row.spaceId))
  } finally {
    if (attempt === generation) loading.value = false
  }
}
function runFirst() {
  query.pageNo = 1
  return run()
}

interface AttributeEntry {
  name: string
  text: string
}

function fieldDefinition(spaceId: number, code: string) {
  return definitionsBySpace.value[spaceId]?.find((field) => field.code === code)
}

function fieldName(spaceId: number, code: string) {
  return fieldDefinition(spaceId, code)?.name ?? code
}

/** 多选值是 JSON 数组字符串；定义未加载时用值本身是否以 [ 开头兜底识别。 */
function attributeText(spaceId: number, code: string, value: string) {
  const field = fieldDefinition(spaceId, code)
  if (field?.type === 'MULTISELECT' || (!field && value.trim().startsWith('['))) {
    return multiText(value, value)
  }
  return value
}

function attributeEntries(row: KbSearchResult): AttributeEntry[] {
  return Object.entries(row.attributes ?? {})
    .filter(([, value]) => value != null && value !== '')
    .map(([code, value]) => ({
      name: fieldName(row.spaceId, code),
      text: attributeText(row.spaceId, code, value as string)
    }))
}

function shownAttributes(row: KbSearchResult) {
  return attributeEntries(row).slice(0, 3)
}
function hiddenAttributeCount(row: KbSearchResult) {
  return Math.max(0, attributeEntries(row).length - 3)
}

function reviewText(row: KbSearchResult) {
  if (!row.reviewStatus) return '未审阅'
  return reviewLabels[row.reviewStatus as ReviewResult] ?? row.reviewStatus
}

// 首屏与知识库列表并行请求。只有一个可见库时，补选该库即可，搜索范围没有变化。
watch(
  () => props.spaces.length,
  (count, previous) => {
    if (previous === 0 && count === 1 && query.spaceId == null && !query.label) {
      query.spaceId = props.spaces[0].id
    }
  }
)

watch(
  [
    () => props.label ?? (props.fixedSpace ? undefined : route.query.label),
    () => props.spaceId ?? route.query.spaceId,
    () => props.initialKeyword ?? route.query.keyword,
    () => props.folderId
  ],
  ([label, id, keyword]) => {
    query.label = typeof label === 'string' ? label : undefined
    query.keyword = typeof keyword === 'string' ? keyword : undefined
    const selected = Number(id)
    query.spaceId =
      Number.isSafeInteger(selected) && selected > 0
        ? selected
        : props.spaces.length === 1
          ? props.spaces[0].id
          : undefined
    void runFirst()
  },
  { immediate: true }
)
function reset() {
  clearAttributeFilters()
  updated.value = undefined
  Object.assign(query, {
    keyword: props.externalKeyword ? props.initialKeyword : undefined,
    folderId: undefined,
    documentCode: undefined,
    creatorUserId: undefined,
    spaceId: props.lockLabelScope || props.fixedSpace ? props.spaceId : undefined,
    label: props.lockLabelScope ? props.label : undefined,
    attributeCode: undefined,
    attributeValue: undefined,
    reviewStatuses: []
  })
  return runFirst()
}
</script>

<template>
  <section class="space-y-3">
    <el-form :inline="true" @submit.prevent="runFirst">
      <div class="kb-search-filters">
        <el-form-item v-if="!externalKeyword"
          ><el-input
            v-model="query.keyword"
            :placeholder="fullTextEnabled ? '标题、文件名、正文或编号' : '标题、文件名或编号'"
            class="!w-220px"
            clearable
        /></el-form-item>
        <el-form-item v-if="!lockLabelScope && !fixedSpace"
          ><el-select
            v-model="query.spaceId"
            class="!w-130px"
            placeholder="知识库"
            aria-label="知识库"
            clearable
            filterable
          >
            <el-option
              v-for="space in spaces"
              :key="space.id"
              :label="space.name"
              :value="space.id"
            /> </el-select
        ></el-form-item>
        <el-form-item v-if="canSelectFolder">
          <el-select
            v-model="query.folderId"
            class="!w-190px"
            aria-label="搜索目录"
            :placeholder="query.spaceId ? '整个知识库' : '请先选择知识库'"
            :disabled="!query.spaceId"
            :loading="folderLoading"
            clearable
            filterable
          >
            <el-option
              v-for="folder in folderOptions"
              :key="folder.id"
              :label="folder.label"
              :value="folder.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!lockLabelScope">
          <el-select
            v-model="query.label"
            class="!w-110px"
            placeholder="标签"
            clearable
            filterable
            :loading="labelLoading"
            @visible-change="loadLabels"
          >
            <el-option v-for="name in labelOptions" :key="name" :label="name" :value="name" />
          </el-select>
        </el-form-item>
        <el-form-item
          ><el-input
            v-model="query.documentCode"
            placeholder="文档编号"
            aria-label="文档编号"
            class="!w-112px"
            clearable
        /></el-form-item>
        <el-form-item
          ><UserSelect
            v-model="query.creatorUserId"
            placeholder="创建人"
            aria-label="创建人"
            class="!w-120px"
        /></el-form-item>
        <el-form-item>
          <el-date-picker
            v-model="updated"
            class="!w-264px"
            type="datetimerange"
            start-placeholder="更新起始时间"
            end-placeholder="更新结束时间"
          />
        </el-form-item>
        <el-form-item
          ><el-select
            v-model="query.reviewStatuses"
            class="!w-190px"
            placeholder="审阅状态"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
          >
            <el-option label="未审阅" value="UNREVIEWED" />
            <el-option
              v-for="(reviewLabel, value) in reviewLabels"
              :key="value"
              :label="reviewLabel"
              :value="value"
            /> </el-select
        ></el-form-item>
        <el-form-item>
          <el-button type="primary" native-type="submit" :loading="loading">
            {{ externalKeyword ? '应用筛选' : '搜索' }}
          </el-button>
          <el-button @click="reset">重置</el-button>
          <el-button v-if="canCreate" type="primary" plain @click="startCreate">
            <Icon icon="ep:plus" class="mr-1" />新增
          </el-button>
        </el-form-item>
      </div>
      <div class="kb-search-filters mt-8px" aria-label="自定义属性筛选">
        <span class="text-13px text-[var(--el-text-color-secondary)]">自定义属性</span>
        <span v-if="!query.spaceId" class="text-13px text-[var(--el-text-color-secondary)]">
          选择知识库后可按该库的属性筛选
        </span>
        <span
          v-else-if="!fields.length && !attributeLoadFailed"
          class="text-13px text-[var(--el-text-color-secondary)]"
        >
          {{ attributeLoading ? '正在加载…' : '该知识库暂无可筛选属性' }}
        </span>
        <el-button v-if="attributeLoadFailed" link type="primary" @click="attributeReload++"
          >重试加载属性</el-button
        >
        <el-form-item v-for="field in fields" :key="field.code" :label="field.name">
          <el-select
            v-if="field.type === 'SELECT'"
            v-model="selectFilters[field.code]"
            class="!w-160px"
            clearable
            placeholder="全部"
          >
            <el-option
              v-for="option in field.options"
              :key="option"
              :label="option"
              :value="option"
            />
          </el-select>
          <el-select
            v-else-if="field.type === 'MULTISELECT'"
            v-model="multiFilters[field.code]"
            class="!w-220px"
            multiple
            collapse-tags
            clearable
            placeholder="全部"
          >
            <el-option
              v-for="option in field.options"
              :key="option"
              :label="option"
              :value="option"
            />
          </el-select>
          <el-date-picker
            v-else-if="field.type === 'DATE'"
            v-model="dateFilters[field.code]"
            class="!w-160px"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选择日期"
            clearable
          />
          <UserSelect
            v-else-if="field.type === 'USER'"
            v-model="userFilters[field.code]"
            class="!w-160px"
          />
          <el-input
            v-else
            v-model="textFilters[field.code]"
            class="!w-160px"
            maxlength="500"
            clearable
          />
        </el-form-item>
      </div>
    </el-form>
    <el-table v-loading="loading" :data="results" :empty-text="emptyText || '没有可访问的匹配内容'">
      <template v-if="$slots.empty" #empty>
        <slot v-if="!loading" name="empty"></slot>
      </template>
      <el-table-column :label="fullTextEnabled ? '标题与正文摘要' : '标题'" min-width="290"
        ><template #default="{ row }">
          <el-button link type="primary" @click="openResult(row)">
            <KbSearchText :text="row.title" :keyword="resultKeyword" :words="row.highlightWords" />
          </el-button>
          <span
            v-if="documentLocation && row.number"
            class="ml-8px text-12px text-[var(--el-text-color-secondary)]"
          >
            {{ row.number }}
          </span>
          <div
            v-if="row.summary"
            class="line-clamp-2 break-words text-12px leading-18px text-[var(--el-text-color-secondary)]"
            :title="row.summary"
          >
            <KbSearchText
              :text="row.summary"
              :keyword="resultKeyword"
              :words="row.highlightWords"
            />
          </div> </template
      ></el-table-column>
      <el-table-column v-if="!documentLocation" prop="number" label="编号" width="140" />
      <el-table-column v-if="documentLocation" label="所属目录" min-width="140">
        <template #default="{ row }">{{ documentLocation(row.id) }}</template>
      </el-table-column>
      <el-table-column v-else label="知识库" min-width="140"
        ><template #default="{ row }">{{
          spaceNames[row.spaceId] ?? '#' + row.spaceId
        }}</template></el-table-column
      >
      <el-table-column label="类型" width="85"
        ><template #default="{ row }">{{
          row.type === 'FILE' ? '文件' : '文档'
        }}</template></el-table-column
      >
      <el-table-column label="有效性" width="105"
        ><template #default="{ row }">{{ reviewText(row) }}</template></el-table-column
      >
      <el-table-column label="标签" min-width="120">
        <template #default="{ row }">
          <div v-if="row.labels?.length" class="flex flex-wrap gap-4px">
            <el-tag v-for="tag in row.labels" :key="tag" size="small" effect="plain">
              <KbSearchText :text="tag" :keyword="resultKeyword" :words="row.highlightWords" />
            </el-tag>
          </div>
          <span v-else class="text-12px text-[var(--el-text-color-secondary)]">—</span>
        </template>
      </el-table-column>
      <el-table-column label="自定义属性" min-width="200">
        <template #default="{ row }">
          <div
            v-if="attributeEntries(row).length"
            class="flex flex-wrap items-center gap-x-8px gap-y-2px text-12px"
          >
            <span
              v-for="entry in shownAttributes(row)"
              :key="entry.name"
              class="max-w-180px truncate"
              :title="entry.name + '：' + entry.text"
            >
              <span class="text-[var(--el-text-color-secondary)]">{{ entry.name }}:</span>
              <KbSearchText
                :text="entry.text"
                :keyword="resultKeyword"
                :words="row.highlightWords"
              />
            </span>
            <el-tooltip v-if="hiddenAttributeCount(row)" placement="top">
              <template #content>
                <div v-for="entry in attributeEntries(row)" :key="entry.name">
                  {{ entry.name }}：<KbSearchText
                    :text="entry.text"
                    :keyword="resultKeyword"
                    :words="row.highlightWords"
                  />
                </div>
              </template>
              <el-tag size="small" effect="plain">+{{ hiddenAttributeCount(row) }}</el-tag>
            </el-tooltip>
          </div>
          <span v-else class="text-12px text-[var(--el-text-color-secondary)]">—</span>
        </template>
      </el-table-column>
      <el-table-column label="创建人" min-width="105">
        <template #default="{ row }">{{ row.creatorName || '—' }}</template>
      </el-table-column>
      <el-table-column label="更新时间" width="180"
        ><template #default="{ row }">{{ kbTime(row.updatedAt, '') }}</template></el-table-column
      >
    </el-table>
    <el-pagination
      v-model:current-page="query.pageNo"
      :page-size="query.pageSize"
      :total="total"
      class="mt-12px"
      layout="total, prev, pager, next"
      @current-change="run"
    />
    <Dialog v-model="createSpaceVisible" title="选择知识库" width="420px">
      <el-select
        v-model="createSpaceId"
        filterable
        class="w-full"
        placeholder="选择新增内容所在的知识库"
      >
        <el-option
          v-for="space in creatableSpaces"
          :key="space.id"
          :label="space.name"
          :value="space.id"
        />
      </el-select>
      <template #footer>
        <el-button @click="createSpaceVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!createSpaceId"
          :loading="createLoading"
          @click="openCreate"
          >继续</el-button
        >
      </template>
    </Dialog>
    <SpaceDocumentPanel
      v-if="createTarget"
      ref="documentPanel"
      :space-id="createTarget.id"
      :nodes="createTarget.tree.nodes"
      :organizations="[]"
      @changed="runFirst"
    />
  </section>
</template>

<style scoped>
.kb-search-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.kb-search-filters :deep(.el-form-item) {
  flex: 0 0 auto;
  max-width: 100%;
  margin: 0;
}

.kb-search-filters :deep(.el-form-item__label) {
  padding-right: 6px;
}
</style>
