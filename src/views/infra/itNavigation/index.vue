<template>
  <section v-loading="loading" class="it-workspace directory">
    <aside class="it-category-rail category-panel">
      <h2 class="it-category-heading">系统分类</h2>
      <button
        type="button"
        class="it-category-all"
        :aria-pressed="selected === 0"
        @click="selectCategory(0)"
      >
        <Icon icon="ep:grid" /> 全部系统
      </button>
      <el-tree
        ref="tree"
        :data="treeData"
        node-key="id"
        :props="{ label: 'name' }"
        highlight-current
        :expand-on-click-node="false"
        :current-node-key="selected"
        @node-click="selectCategory($event.id)"
      />
    </aside>
    <main class="it-workspace-main">
      <header class="it-workspace-toolbar results-header">
        <div class="results-context">
          <h2>{{ keywords.length ? '搜索结果' : categoryName }}</h2>
          <span class="secondary">{{ cards.length }} 个系统</span>
        </div>
        <div class="header-actions">
          <el-input
            v-model="query"
            clearable
            aria-label="搜索系统或入口"
            placeholder="搜索系统、入口、域名或 IP"
            @input="closeMenu()"
          >
            <template #prefix><Icon icon="ep:search" /></template>
          </el-input>
          <el-button
            v-if="router.hasRoute('InfraItNavigationManage')"
            v-hasPermi="['infra:it-navigation:manage']"
            @click="router.push({ name: 'InfraItNavigationManage' })"
            >IT 入口管理</el-button
          >
        </div>
      </header>
      <el-tree-select
        v-model="selected"
        class="mobile-categories"
        :data="[{ id: 0, name: '全部系统' }, ...treeData]"
        node-key="id"
        :props="{ label: 'name' }"
        check-strictly
        aria-label="系统分类"
        @change="selectCategory"
      />
      <el-empty
        v-if="!loading && cards.length === 0"
        :description="loadFailed ? '加载失败' : keywords.length ? '未找到匹配入口' : '暂无系统'"
      >
        <el-button v-if="loadFailed" @click="load">重试</el-button>
        <el-button v-else-if="keywords.length" @click="query = ''">清空搜索</el-button>
      </el-empty>
      <div v-else class="card-grid">
        <article
          v-for="{ system, primary } in cards"
          :key="system.id"
          class="system-card"
          :class="{ expanded: opened === system.id }"
        >
          <div class="card-row">
            <a
              :href="primary.url"
              target="_blank"
              rel="noopener noreferrer"
              class="card-link"
              :aria-label="`打开 ${system.name} ${primary.name}`"
              :title="primary.url"
            >
              <span class="system-icon" :style="{ color: system.color || undefined }">
                <NavigationIcon
                  :url="system.iconUrl"
                  :use-logo="system.useLogo"
                  :name="system.icon"
                  :color="system.color"
                  :size="24"
                />
              </span>
              <span class="card-label">
                <strong :title="system.name">{{ system.name }}</strong>
                <small v-if="system.alias?.trim()" :title="system.alias">{{ system.alias }}</small>
              </span>
            </a>
            <el-popover
              v-if="system.entries.length > 1"
              :visible="opened === system.id"
              :width="310"
              :popper-style="{ maxWidth: 'calc(100vw - 28px)', padding: '5px' }"
              placement="bottom-end"
              :show-arrow="false"
              :persistent="false"
              :teleported="false"
            >
              <template #reference>
                <button
                  type="button"
                  class="icon-action"
                  data-entry-toggle
                  :aria-label="`${system.name}的入口列表`"
                  :aria-expanded="opened === system.id"
                  :aria-controls="
                    opened === system.id ? `navigation-entries-${system.id}` : undefined
                  "
                  title="全部入口"
                  @click="toggleMenu(system.id, $event)"
                >
                  <Icon :icon="opened === system.id ? 'ep:arrow-up' : 'ep:arrow-down'" :size="16" />
                </button>
              </template>
              <div :id="`navigation-entries-${system.id}`" class="entry-list" data-entry-list>
                <div v-for="entry in system.entries" :key="entry.id" class="entry-row">
                  <a
                    :href="entry.url"
                    :title="entry.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="entry-detail"
                  >
                    <span class="entry-title">
                      <strong>{{ entry.name }}</strong>
                      <span
                        v-if="defaultEntry(system.entries)?.id === entry.id"
                        class="entry-default"
                        >默认</span
                      >
                    </span>
                    <small v-if="entrySummary(entry.name, entry)" class="secondary">
                      {{ entrySummary(entry.name, entry) }}
                    </small>
                    <span class="entry-url secondary">{{ entry.url }}</span>
                  </a>
                  <button
                    type="button"
                    class="icon-action"
                    :aria-label="`复制${entry.name}地址`"
                    title="复制地址"
                    @click="copyUrl(entry.url)"
                  >
                    <Icon icon="ep:copy-document" :size="16" />
                  </button>
                </div>
              </div>
            </el-popover>
            <button
              v-else
              type="button"
              class="icon-action"
              aria-label="复制地址"
              title="复制地址"
              @click="copyUrl(primary.url)"
            >
              <Icon icon="ep:copy-document" :size="16" />
            </button>
          </div>
        </article>
      </div>
    </main>
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import NavigationIcon from './NavigationIcon.vue'
import { getCatalog, type Catalog, type Entry } from '@/api/infra/itNavigation'
import { useClipboard } from '@/hooks/web/useClipboard'
import { categoryTree, defaultEntry, descendantIds } from './catalog'

defineOptions({ name: 'InfraItNavigation' })

const router = useRouter()
const { copy } = useClipboard()
const message = useMessage()
const loading = ref(false)
const loadFailed = ref(false)
const catalog = ref<Catalog>({ categories: [], systems: [] })
const selected = ref(0)
const query = ref('')
const opened = ref<number>()
const tree = ref()
let menuTrigger: HTMLButtonElement | undefined

const treeData = computed(() => categoryTree(catalog.value.categories))
const categoryName = computed(
  () => catalog.value.categories.find(({ id }) => id === selected.value)?.name ?? '全部系统'
)
const keywords = computed(() => query.value.trim().toLowerCase().split(/\s+/).filter(Boolean))
const cards = computed(() => {
  const allowed = descendantIds(catalog.value.categories, selected.value)
  return catalog.value.systems.flatMap((system) => {
    const primary = defaultEntry(system.entries)
    if (!primary) return []
    if (!keywords.value.length) {
      return !selected.value || allowed.has(system.categoryId!) ? [{ system, primary }] : []
    }
    const systemText = `${system.name} ${system.alias}`.toLowerCase()
    if (keywords.value.every((word) => systemText.includes(word))) {
      return [{ system, primary }]
    }
    const match = system.entries.find((entry) => {
      const text = `${systemText} ${entry.name} ${entry.environment} ${entry.url}`.toLowerCase()
      return keywords.value.every((word) => text.includes(word))
    })
    return match ? [{ system, primary: match }] : []
  })
})

const entrySummary = (systemName: string, entry: Entry) =>
  [
    entry.name === systemName ? '' : entry.name,
    entry.name.includes(entry.environment) ? '' : entry.environment
  ]
    .filter(Boolean)
    .join(' · ')

function selectCategory(id: number) {
  selected.value = id
  query.value = ''
  tree.value?.setCurrentKey(id || null)
  closeMenu()
}

function closeMenu(restoreFocus = false) {
  opened.value = undefined
  if (restoreFocus) menuTrigger?.focus()
  menuTrigger = undefined
}

function toggleMenu(id: number | undefined, event: MouseEvent) {
  if (opened.value === id) {
    closeMenu()
    return
  }
  opened.value = id
  menuTrigger = event.currentTarget as HTMLButtonElement
}

function closeOutside(event: PointerEvent) {
  const target = event.target as Element
  if (!target.closest('[data-entry-toggle], [data-entry-list]')) closeMenu()
}

function handleEscape(event: KeyboardEvent) {
  if (event.key === 'Escape' && opened.value !== undefined) closeMenu(true)
}

async function copyUrl(url: string) {
  if (await copy(url)) message.success('已复制地址')
  else message.error('复制失败')
}

async function load() {
  loading.value = true
  loadFailed.value = false
  try {
    catalog.value = await getCatalog()
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  document.addEventListener('pointerdown', closeOutside)
  document.addEventListener('keydown', handleEscape, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOutside)
  document.removeEventListener('keydown', handleEscape, true)
})
</script>

<style scoped src="./workspace.css"></style>

<style scoped>
.results-context {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}
.results-context h2 {
  margin: 0;
  font-size: 15px;
  color: var(--el-text-color-primary);
}
.results-context .secondary {
  white-space: nowrap;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(100%, 450px);
}
.header-actions .el-input {
  flex: 1;
  min-width: 0;
}
.secondary,
.card-label small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.mobile-categories {
  display: none;
}
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 228px), 1fr));
  align-items: start;
  gap: 6px;
  padding: 9px 10px 10px;
}
.system-card {
  min-width: 0;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  background: var(--el-bg-color);
}
.system-card:hover,
.system-card.expanded {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.card-link,
.entry-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.card-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 28px;
  align-items: center;
  padding-inline-end: 4px;
}
.card-row > .icon-action {
  width: 28px;
}
.card-link {
  gap: 6px;
  padding: 3px 1px 3px 7px;
  height: 76px;
  box-sizing: border-box;
  color: var(--el-text-color-primary);
}
.card-link,
.card-link:hover,
.card-link:focus,
.entry-detail,
.entry-detail:hover,
.entry-detail:focus {
  text-decoration: none;
}
.card-link:hover,
.entry-detail:hover {
  color: var(--el-color-primary);
}
.system-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  flex: none;
  color: var(--el-color-primary);
  background: color-mix(in srgb, currentColor 9%, var(--el-bg-color));
}
.card-label {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-width: 0;
  gap: 2px;
}
.card-label strong {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 18px;
  font-size: 14px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.card-label small {
  display: -webkit-box;
  min-block-size: 32px;
  overflow: hidden;
  overflow-wrap: anywhere;
  white-space: normal;
  line-height: 16px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.icon-action {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
}
.icon-action:hover,
.icon-action:focus-visible {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.entry-list {
  max-height: min(330px, 52vh);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.entry-row {
  padding-right: 4px;
  gap: 2px;
  border-radius: 6px;
}
.entry-row + .entry-row {
  margin-top: 2px;
}
.entry-row:hover,
.entry-row:focus-within {
  background: var(--el-fill-color-light);
}
.entry-detail {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 2px;
  padding: 7px 8px;
  color: var(--el-text-color-primary);
}
.entry-title {
  display: flex;
  align-items: baseline;
  gap: 6px;
  overflow-wrap: anywhere;
}
.entry-default {
  border-radius: 4px;
  padding: 0 4px;
  font-size: 11px;
  white-space: nowrap;
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.entry-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 760px) {
  .category-panel {
    display: none;
  }
  .mobile-categories {
    display: block;
    width: calc(100% - 20px);
    margin: 8px 10px 0;
  }
}
@media (max-width: 520px) {
  .results-header {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
