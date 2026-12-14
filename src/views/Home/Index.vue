<template>
  <div class="space-y-8px">
    <el-card shadow="never" class="home-section">
      <template #header>
        <div class="flex items-center justify-between">
          <span class="font-600">最近使用的模块</span>
          <span class="text-12px text-[var(--el-text-color-secondary)]">最近访问的 8 个模块</span>
        </div>
      </template>
      <div v-if="!recentModules.length" class="home-empty">访问模块后，这里会显示最近使用记录</div>
      <div v-else class="grid grid-cols-2 gap-8px md:grid-cols-3 xl:grid-cols-6">
        <div
          v-for="item in recentModules"
          :key="item.path"
          class="home-entry flex min-w-0 items-center gap-12px"
        >
          <button
            class="flex min-w-0 flex-1 items-center gap-8px text-left"
            type="button"
            @click="openModule(item.path)"
          >
            <Icon :icon="item.icon" :size="20" class="shrink-0 text-[var(--el-color-primary)]" />
            <span class="truncate text-14px" :title="item.title">{{ item.title }}</span>
          </button>
          <el-button
            link
            :title="isFavorite(item.path) ? '取消常用' : '加入常用'"
            @click="toggleFavorite(item.path)"
          >
            <Icon
              :icon="isFavorite(item.path) ? 'ep:star-filled' : 'ep:star'"
              :size="18"
              :style="{ color: isFavorite(item.path) ? '#f5b301' : undefined }"
            />
          </el-button>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="home-section">
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <span class="font-600">我的常用模块</span>
          <el-select v-model="moduleToAdd" class="!w-220px" filterable clearable placeholder="添加常用模块" @change="addFavorite">
            <el-option v-for="item in availableModules" :key="item.path" :label="item.title" :value="item.path" />
          </el-select>
        </div>
      </template>
      <div v-if="!favoriteModules.length" class="home-empty">点击模块旁的星标，添加常用模块</div>
      <div v-else class="grid grid-cols-2 gap-8px md:grid-cols-3 xl:grid-cols-6">
        <div
          v-for="item in favoriteModules"
          :key="item.path"
          class="home-entry flex min-w-0 items-center gap-12px"
        >
          <button
            class="flex min-w-0 flex-1 items-center gap-8px text-left"
            type="button"
            @click="openModule(item.path)"
          >
            <Icon :icon="item.icon" :size="20" class="shrink-0 text-[var(--el-color-primary)]" />
            <span class="truncate text-14px" :title="item.title">{{ item.title }}</span>
          </button>
          <el-button link title="取消常用" @click="toggleFavorite(item.path)"
            ><Icon icon="ep:star-filled" :size="18" style="color: #f5b301"
          /></el-button>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="home-section" v-loading="navLoading">
      <template #header><span class="font-600">系统导航</span></template>
      <div v-if="navFailed" class="home-empty">
        系统导航加载失败
        <el-button link type="primary" @click="loadNavLinks">重试</el-button>
      </div>
      <div v-else-if="!navLoading && !navLinks.length" class="home-empty">暂无首页入口</div>
      <div v-else class="grid grid-cols-2 gap-8px md:grid-cols-3 xl:grid-cols-6">
        <a
          v-for="item in navLinks"
          :key="item.id"
          :href="item.url"
          target="_blank"
          rel="noopener noreferrer"
          class="home-entry flex min-w-0 items-center gap-12px text-left"
        >
          <span class="inline-flex shrink-0">
            <NavigationIcon :url="item.iconUrl" :name="item.icon" :size="20" :color="item.color" />
          </span>
          <span class="truncate text-14px" :title="item.name">{{ item.name }}</span>
        </a>
      </div>
    </el-card>

    <!-- ==================== IT 工具箱 ==================== -->
    <el-card v-if="toolboxTools.length > 0" shadow="never" class="home-section mt-8px">
      <template #header>
        <div class="h-3 flex justify-between">
          <span>IT 工具箱</span>
        </div>
      </template>
      <el-row :gutter="8" class="gap-y-8px">
        <el-col
          v-for="(item, index) in toolboxTools"
          :key="`toolbox-${index}`"
          :xl="6"
          :lg="6"
          :md="8"
          :sm="12"
          :xs="12"
          class="!flex"
        >
          <el-card shadow="never" class="home-tool flex-1" body-class="!p-12px">
            <!-- 第一行：图标 + 名称 + 说明按钮 -->
            <div class="flex items-center gap-x-6px">
              <el-image
                v-if="isToolIconUrl(item.icon)"
                :src="item.icon"
                class="h-18px w-18px flex-none"
                fit="contain"
              />
              <Icon
                v-else-if="item.icon"
                :icon="item.icon"
                :size="18"
                class="flex-none"
                :style="{ color: '#409EFF' }"
              />
              <span class="min-w-0 flex-1 truncate text-13px" :title="item.name">{{
                item.name
              }}</span>
              <el-popover :width="260" trigger="click">
                <template #reference>
                  <el-button link type="primary" class="!p-0 !text-12px">
                    <Icon icon="ep:info-filled" class="mr-2px" /> 说明
                  </el-button>
                </template>
                <div class="text-13px">
                  <div class="mb-8px text-14px font-bold">{{ item.name }}</div>
                  <div class="text-gray-500" style="white-space: pre-line">
                    {{ item.description || '暂无说明' }}
                  </div>
                </div>
              </el-popover>
            </div>
            <!-- 第二行：分类/版本 + 下载（下载在版本后面） -->
            <div
              v-if="item.category || item.version"
              class="mt-6px flex items-center justify-between gap-x-6px"
            >
              <div class="flex min-w-0 items-center">
                <el-tag v-if="item.category" size="small">{{ item.category }}</el-tag>
                <el-tag v-if="item.version" size="small" type="info" class="ml-6px">
                  {{ item.version }}
                </el-tag>
              </div>
              <el-button size="small" type="primary" @click="handleToolDownload(item)">
                <Icon icon="ep:download" class="mr-5px" /> 下载
              </el-button>
            </div>
          </el-card>
        </el-col>
      </el-row>
    </el-card>
  </div>
</template>
<script lang="ts" setup>
import { getHomeLinks, type HomeLink } from '@/api/infra/itNavigation'
import NavigationIcon from '@/views/infra/itNavigation/NavigationIcon.vue'
import * as ToolboxToolApi from '@/api/infra/toolboxTool'
import { useUserStore } from '@/store/modules/user'
import { usePermissionStore } from '@/store/modules/permission'
import {
  getHomeModules,
  readHomeModulePaths,
  saveHomeModulePaths,
  type HomeModule
} from '@/utils/homeModules'

defineOptions({ name: 'Index' })

const router = useRouter()
const userStore = useUserStore()
const permissionStore = usePermissionStore()
const moduleCatalog = computed(() => getHomeModules(permissionStore.getRouters))
const recentPaths = ref<string[]>([])
const favoritePaths = ref<string[]>([])
const moduleToAdd = ref('')
const availableModules = computed(() =>
  moduleCatalog.value.filter((item) => !favoritePaths.value.includes(item.path))
)
const recentModules = computed(() =>
  recentPaths.value
    .map((path) => moduleCatalog.value.find((item) => item.path === path))
    .filter((item): item is HomeModule => !!item)
)
const favoriteModules = computed(() =>
  favoritePaths.value
    .map((path) => moduleCatalog.value.find((item) => item.path === path))
    .filter((item): item is HomeModule => !!item)
)
function loadModulePreferences() {
  const userId = userStore.getUser.id
  recentPaths.value = readHomeModulePaths('recent', userId)
  favoritePaths.value = readHomeModulePaths('favorite', userId)
}
function isFavorite(path: string) {
  return favoritePaths.value.includes(path)
}
function toggleFavorite(path: string) {
  favoritePaths.value = isFavorite(path)
    ? favoritePaths.value.filter((item) => item !== path)
    : [...favoritePaths.value, path]
  saveHomeModulePaths('favorite', userStore.getUser.id, favoritePaths.value)
}
function addFavorite(path: string) {
  if (path && !isFavorite(path)) toggleFavorite(path)
  moduleToAdd.value = ''
}
function openModule(path: string) {
  router.push(path)
}
onActivated(loadModulePreferences)
onMounted(loadModulePreferences)

const navLinks = ref<HomeLink[]>([])
const navLoading = ref(false)
const navFailed = ref(false)

const loadNavLinks = async () => {
  if (navLoading.value) return
  navLoading.value = true
  navFailed.value = false
  try {
    navLinks.value = await getHomeLinks()
  } catch {
    navFailed.value = true
  } finally {
    navLoading.value = false
  }
}

onMounted(loadNavLinks)
onActivated(loadNavLinks)

// ==================== IT 工具箱 ====================
const toolboxTools = ref<ToolboxToolApi.ToolboxToolVO[]>([])

const isToolIconUrl = (icon: string) => {
  return (
    !!icon && (icon.startsWith('http://') || icon.startsWith('https://') || icon.startsWith('/'))
  )
}

const getToolboxTools = async () => {
  const data = await ToolboxToolApi.getEnabledToolboxToolList()
  toolboxTools.value = data ?? []
}

const handleToolDownload = async (item: ToolboxToolApi.ToolboxToolVO) => {
  if (item.fileUrl) {
    window.open(item.fileUrl, '_blank')
    // 异步记录下载次数，不阻塞下载
    if (item.id) {
      ToolboxToolApi.recordToolboxToolDownload(item.id).catch(() => {})
    }
  }
}

onMounted(getToolboxTools)
</script>

<style scoped>
.home-section { border: 1px solid var(--el-border-color-lighter); border-radius: 14px; box-shadow: 0 4px 20px rgb(30 55 90 / 4%); }
.home-section > :deep(.el-card__header) { padding: 10px 16px; }
.home-section > :deep(.el-card__body) { padding: 10px 16px 12px; }
.home-empty { padding: 5px 0; color: var(--el-text-color-secondary); font-size: 13px; }
.home-entry { width: 100%; min-height: 40px; padding: 7px 10px; border: 1px solid transparent; border-radius: 10px; background: var(--el-fill-color-light); transition: background .2s, border-color .2s, transform .2s; }
a.home-entry, a.home-entry:hover, a.home-entry:focus { color: var(--el-text-color-primary); text-decoration: none; }
.home-entry:hover { background: var(--el-color-primary-light-9); border-color: var(--el-color-primary-light-7); transform: translateY(-2px); }
.home-entry button { border: 0; background: transparent; cursor: pointer; }
button.home-section > :deep(.el-card__header) { padding: 10px 16px; }
.home-section > :deep(.el-card__body) { padding: 10px 16px 12px; }
.home-empty { padding: 5px 0; color: var(--el-text-color-secondary); font-size: 13px; }
.home-entry { cursor: pointer; }
.home-tool { border: 1px solid var(--el-border-color-lighter); border-radius: 10px; background: var(--el-fill-color-light); transition: border-color .2s, transform .2s; }
.home-tool:hover { border-color: var(--el-color-primary-light-7); transform: translateY(-2px); }
</style>
