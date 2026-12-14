<template>
  <div>
    <div class="it-workspace management">
      <aside class="it-category-rail">
        <div class="sticky-categories">
          <div class="it-category-heading">
            <strong>系统分类</strong>
            <el-button
              v-hasPermi="['infra:it-navigation:category']"
              link
              type="primary"
              @click="editCategory()"
              >新增</el-button
            >
          </div>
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
            :expand-on-click-node="false"
            highlight-current
            @node-click="selectCategory($event.id)"
          >
            <template #default="{ data }">
              <div class="tree-node">
                <span>{{ data.name }}</span>
                <el-button
                  v-hasPermi="['infra:it-navigation:category']"
                  link
                  :aria-label="`编辑分类 ${data.name}`"
                  title="编辑分类"
                  @click.stop="editCategory(data)"
                  ><Icon icon="ep:edit"
                /></el-button>
              </div>
            </template>
          </el-tree>
        </div>
      </aside>

      <main v-loading="loading" class="it-workspace-main">
        <header class="it-workspace-toolbar management-toolbar">
          <div class="table-context">
            <h2>{{ categoriesById.get(selected)?.name ?? '全部系统' }}</h2>
            <span>{{ systems.length }} 个系统</span>
          </div>
          <div class="toolbar">
            <el-input
              v-model="query"
              clearable
              placeholder="搜索系统、简介或入口"
              aria-label="搜索系统"
            >
              <template #prefix><Icon icon="ep:search" /></template>
            </el-input>
            <el-select v-model="status" aria-label="系统状态">
              <el-option label="全部状态" value="all" />
              <el-option label="启用" value="enabled" />
              <el-option label="停用" value="disabled" />
            </el-select>
            <el-button
              v-hasPermi="['infra:it-navigation:create']"
              type="primary"
              @click="editSystem()"
              >新增</el-button
            >
            <span
              v-if="canMove"
              :title="categorySystems.length < 2 ? '请选择至少有两个直属系统的分类' : undefined"
            >
              <el-button :disabled="categorySystems.length < 2" @click="openOrder"
                >调整顺序</el-button
              >
            </span>
            <el-button v-hasPermi="['infra:it-navigation:import']" @click="openImport"
              >导入</el-button
            >
            <el-button
              v-hasPermi="['infra:it-navigation:export']"
              :loading="exporting"
              @click="exportWorkbook(false)"
              >导出</el-button
            >
            <el-button title="刷新" aria-label="刷新" @click="load"
              ><Icon icon="ep:refresh"
            /></el-button>
            <el-button
              v-if="router.hasRoute('InfraItNavigation')"
              v-hasPermi="['infra:it-navigation:browse']"
              link
              type="primary"
              @click="router.push({ name: 'InfraItNavigation' })"
              >查看系统入口</el-button
            >
          </div>
        </header>
        <el-table
          :data="systems"
          row-key="id"
          class="systems-table"
          :empty-text="loadFailed ? '加载失败，可刷新重试' : '暂无系统'"
        >
          <el-table-column type="expand" width="44">
            <template #default="{ row }">
              <div class="expanded-entries">
                <el-table :data="row.entries" row-key="id" size="small" empty-text="暂无入口">
                  <el-table-column label="入口名称" min-width="150">
                    <template #default="{ row: entry }">
                      <strong>{{ entry.name }}</strong>
                      <el-tag
                        v-if="defaultEntry(row.entries)?.id === entry.id"
                        class="entry-default-tag"
                        size="small"
                        effect="plain"
                        >默认</el-tag
                      >
                    </template>
                  </el-table-column>
                  <el-table-column
                    label="入口地址"
                    prop="url"
                    min-width="240"
                    show-overflow-tooltip
                  />
                  <el-table-column label="环境" width="88">
                    <template #default="{ row: entry }">{{ entry.environment || '—' }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="76">
                    <template #default="{ row: entry }">
                      <el-tag
                        :type="entry.enabled ? 'success' : 'info'"
                        size="small"
                        effect="plain"
                      >
                        {{ entry.enabled ? '启用' : '停用' }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="备注" min-width="145" show-overflow-tooltip>
                    <template #default="{ row: entry }">{{ entry.remark || '—' }}</template>
                  </el-table-column>
                  <el-table-column v-if="canMove" label="操作" width="70">
                    <template #default="{ row: entry }">
                      <el-button link type="primary" @click="editSystem(row, entry.id)"
                        >编辑</el-button
                      >
                    </template>
                  </el-table-column>
                </el-table>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="系统名称" min-width="190" show-overflow-tooltip>
            <template #default="{ row }">
              <div class="system-cell">
                <span class="table-system-icon" :style="{ color: row.color || undefined }">
                  <NavigationIcon
                    :url="row.iconUrl"
                    :use-logo="row.useLogo"
                    :name="row.icon"
                    :color="row.color"
                    :size="16"
                  />
                </span>
                <strong>{{ row.name }}</strong>
                <small v-if="row.alias" class="system-description" :title="row.alias">{{
                  row.alias
                }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="分类" width="128">
            <template #default="{ row }">{{ categoriesById.get(row.categoryId)?.name }}</template>
          </el-table-column>
          <el-table-column label="默认入口" min-width="130">
            <template #default="{ row }">{{
              row.enabled ? (defaultEntry(row.entries)?.name ?? '—') : '—'
            }}</template>
          </el-table-column>
          <el-table-column label="启用入口" width="95">
            <template #default="{ row }"
              >{{ row.entries.filter((entry: Entry) => entry.enabled).length }} /
              {{ row.entries.length }}</template
            >
          </el-table-column>
          <el-table-column label="首页展示" width="116">
            <template #default="{ row }">
              <el-tag v-if="homeEntryCount(row)" type="success" effect="plain">
                {{ homeEntryCount(row) > 1 ? `展示 ${homeEntryCount(row)} 条` : '展示中' }}
              </el-tag>
              <span v-else class="muted">未展示</span>
            </template>
          </el-table-column>
          <el-table-column label="备注" min-width="170" show-overflow-tooltip>
            <template #default="{ row }">{{ row.remark || '—' }}</template>
          </el-table-column>
          <el-table-column label="状态" width="82">
            <template #default="{ row }"
              ><el-tag :type="row.enabled ? 'success' : 'info'">{{
                row.enabled ? '启用' : '停用'
              }}</el-tag></template
            >
          </el-table-column>
          <el-table-column label="操作" width="182">
            <template #default="{ row }">
              <el-button
                v-hasPermi="['infra:it-navigation:update']"
                link
                type="primary"
                @click="editSystem(row)"
                >编辑</el-button
              >
              <el-button v-if="canMove" link type="primary" @click="openMove(row)">
                移动分类
              </el-button>
              <el-button
                v-hasPermi="['infra:it-navigation:delete']"
                link
                type="danger"
                :loading="deletingId === row.id"
                @click="removeSystem(row)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </main>
    </div>

    <el-dialog
      v-model="importVisible"
      title="导入 IT 系统入口"
      width="min(92vw, 510px)"
      :close-on-click-modal="!importing"
      :show-close="!importing"
    >
      <p class="muted"
        >一个子入口占一行。同一系统的各行使用相同分类路径和系统名称。导入将新增系统，同分类同名的现有系统会跳过。</p
      >
      <el-upload
        v-model:file-list="importFiles"
        :auto-upload="false"
        :limit="1"
        accept=".xlsx"
        :disabled="importing"
      >
        <el-button :disabled="importing">选择 Excel</el-button>
      </el-upload>
      <template #footer>
        <el-button link :disabled="importing" :loading="exporting" @click="exportWorkbook(true)"
          >下载模板</el-button
        >
        <el-button :disabled="importing" @click="importVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="importing"
          :disabled="!importFiles.length"
          @click="submitImport"
          >导入</el-button
        >
      </template>
    </el-dialog>
    <el-dialog
      v-model="moveVisible"
      title="移动分类"
      width="min(92vw, 440px)"
      :close-on-click-modal="!moving"
      :show-close="!moving"
    >
      <div class="move-context">
        <strong>{{ moveDraft?.name }}</strong>
        <span>当前分类 {{ categoriesById.get(moveDraft?.categoryId)?.name ?? '—' }}</span>
      </div>
      <el-tree-select
        v-model="moveTarget"
        :data="treeData"
        node-key="id"
        :props="{ label: 'name' }"
        check-strictly
        filterable
        style="width: 100%"
        aria-label="目标分类"
        placeholder="请选择目标分类"
      />
      <template #footer>
        <el-button :disabled="moving" @click="moveVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!moveTarget || moveTarget === moveDraft?.categoryId"
          :loading="moving"
          @click="submitMove"
          >移动</el-button
        >
      </template>
    </el-dialog>

    <el-dialog
      v-model="orderVisible"
      title="调整顺序"
      width="min(92vw, 540px)"
      :close-on-click-modal="false"
      :close-on-press-escape="!savingOrder"
      :show-close="!savingOrder"
      @closed="clearOrderDrag"
    >
      <div class="order-context">
        <strong>{{ categoriesById.get(orderCategory)?.name }}</strong>
        <span>{{ orderDraft.length }} 个系统，包含停用项</span>
      </div>
      <ol class="order-list">
        <li
          v-for="(system, index) in orderDraft"
          :key="system.id"
          class="order-row"
          :class="
            orderDrop?.id === system.id ? (orderDrop?.before ? 'drop-before' : 'drop-after') : ''
          "
          @dragover="overOrderRow($event, system)"
          @drop="dropOrderRow($event, system)"
        >
          <span
            class="order-grip"
            :draggable="!savingOrder"
            title="拖动调整顺序"
            @dragstart="startOrderDrag($event, system)"
            @dragend="clearOrderDrag"
          >
            <Icon icon="ep:rank" :size="16" />
          </span>
          <span class="order-name" :title="system.name">{{ system.name }}</span>
          <el-tag v-if="!system.enabled" size="small" type="info" effect="plain">停用</el-tag>
          <el-button
            link
            :disabled="savingOrder || index === 0"
            :aria-label="`上移 ${system.name}`"
            @click="shiftOrder(index, -1)"
          >
            <Icon icon="ep:arrow-up" />
          </el-button>
          <el-button
            link
            :disabled="savingOrder || index === orderDraft.length - 1"
            :aria-label="`下移 ${system.name}`"
            @click="shiftOrder(index, 1)"
          >
            <Icon icon="ep:arrow-down" />
          </el-button>
        </li>
      </ol>
      <template #footer>
        <el-button :disabled="savingOrder" @click="orderVisible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="savingOrder"
          :disabled="!orderChanged"
          @click="submitOrder"
        >
          保存顺序
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="categoryVisible"
      :title="categoryDraft.id ? '编辑分类' : '新增分类'"
      width="min(92vw, 480px)"
    >
      <el-form :model="categoryDraft" label-position="top" @submit.prevent="submitCategory">
        <el-form-item label="分类名称" required>
          <el-input v-model="categoryDraft.name" maxlength="100" />
        </el-form-item>
        <el-form-item label="上级分类">
          <el-tree-select
            v-model="categoryDraft.parentId"
            :data="parentOptions"
            node-key="id"
            :props="{ label: 'name' }"
            placeholder="无（一级分类）"
            check-strictly
            clearable
          />
        </el-form-item>
        <el-form-item label="排序" required
          ><el-input-number v-model="categoryDraft.sort" :min="0" :max="2147483647" :precision="0"
        /></el-form-item>
      </el-form>
      <template #footer>
        <template v-if="categoryDraft.id">
          <el-button :disabled="savingCategory || !adjacentCategory(-1)" @click="shiftCategory(-1)"
            >上移分类</el-button
          >
          <el-button :disabled="savingCategory || !adjacentCategory(1)" @click="shiftCategory(1)"
            >下移分类</el-button
          >
        </template>
        <el-button :disabled="savingCategory" @click="categoryVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingCategory" @click="submitCategory">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer
      v-model="systemVisible"
      :title="systemDraft.id ? '编辑系统' : '新增系统'"
      size="min(100vw, 740px)"
      :close-on-click-modal="false"
      :close-on-press-escape="!savingSystem"
      :show-close="!savingSystem"
      class="system-editor"
      @opened="focusActiveEntry"
    >
      <el-form :model="systemDraft" label-position="top" @submit.prevent>
        <el-tabs v-model="editorTab" class="editor-tabs">
          <el-tab-pane label="系统信息" name="system">
            <div class="fields">
              <el-form-item label="系统名称" required
                ><el-input v-model="systemDraft.name" maxlength="100"
              /></el-form-item>
              <el-form-item label="分类" required>
                <el-tree-select
                  v-model="systemDraft.categoryId"
                  :data="treeData"
                  node-key="id"
                  :props="{ label: 'name' }"
                  check-strictly
                />
              </el-form-item>
              <el-form-item label="简介"
                ><el-input v-model="systemDraft.alias" maxlength="100"
              /></el-form-item>
              <el-form-item label="备注" class="wide">
                <el-input
                  v-model="systemDraft.remark"
                  type="textarea"
                  :rows="2"
                  maxlength="500"
                  show-word-limit
                />
              </el-form-item>
              <el-form-item label="排序" required
                ><el-input-number
                  v-model="systemDraft.sort"
                  :min="0"
                  :max="2147483647"
                  :precision="0"
              /></el-form-item>
              <el-form-item label="系统状态">
                <el-switch v-model="systemDraft.enabled" active-text="系统启用" />
              </el-form-item>
              <el-form-item label="图标显示方式" class="wide">
                <div class="icon-editor">
                  <div class="icon-preview">
                    <NavigationIcon
                      :url="systemDraft.iconUrl"
                      :use-logo="systemDraft.useLogo"
                      :name="systemDraft.icon"
                      :color="systemDraft.color"
                      :size="26"
                    />
                  </div>
                  <el-radio-group v-model="systemDraft.useLogo" aria-label="图标显示方式">
                    <el-radio-button :value="true">使用 Logo</el-radio-button>
                    <el-radio-button :value="false">使用自定义图标</el-radio-button>
                  </el-radio-group>
                </div>
              </el-form-item>
              <template v-if="!systemDraft.useLogo">
                <el-form-item label="选择图标">
                  <IconSelect v-model="systemDraft.icon" clearable />
                </el-form-item>
                <el-form-item label="图标颜色">
                  <el-color-picker v-model="systemDraft.color" aria-label="图标颜色" />
                </el-form-item>
              </template>
              <el-form-item v-else label="Logo 图片" class="wide">
                <div class="icon-editor">
                  <el-select
                    v-if="iconSources.length > 1"
                    v-model="iconSource"
                    clearable
                    aria-label="图标来源地址"
                    placeholder="默认入口"
                    class="icon-source"
                  >
                    <el-option
                      v-for="source in iconSources"
                      :key="source.url"
                      :label="source.label"
                      :value="source.url"
                    />
                  </el-select>
                  <el-button :loading="fetchingIcon" :disabled="uploadingIcon" @click="fetchIcon"
                    >获取网站图标</el-button
                  >
                  <el-upload
                    :http-request="uploadIcon"
                    :before-upload="validateIconFile"
                    :show-file-list="false"
                    :disabled="uploadingIcon || fetchingIcon"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                  >
                    <el-button :loading="uploadingIcon">上传图片</el-button>
                  </el-upload>
                  <el-button v-if="systemDraft.iconUrl" link @click="systemDraft.iconUrl = ''"
                    >清除图片</el-button
                  >
                </div>
              </el-form-item>
            </div>
          </el-tab-pane>
          <el-tab-pane :label="`入口（${systemDraft.entries.length}）`" name="entries">
            <div class="section-heading">
              <span class="effective-default">
                <span>生效的默认入口</span>
                <strong>{{
                  systemDraft.enabled ? effectiveDefault?.name || '暂无启用入口' : '系统停用'
                }}</strong>
              </span>
              <el-button :disabled="systemDraft.entries.length >= 100" @click="addEntry">
                <Icon icon="ep:plus" class="mr-4px" /> 新增入口
              </el-button>
            </div>
            <section
              v-for="(entry, index) in systemDraft.entries"
              :key="entry.id ?? `new-${index}`"
              class="entry-fields"
              :class="{ 'entry-fields-active': activeEntry === entry }"
            >
              <button
                type="button"
                class="entry-summary"
                :aria-expanded="activeEntry === entry"
                @click="activeEntry = activeEntry === entry ? undefined : entry"
              >
                <Icon
                  :icon="activeEntry === entry ? 'ep:arrow-down' : 'ep:arrow-right'"
                  :size="14"
                />
                <span class="entry-summary-main">
                  <strong :title="entry.name">{{ entry.name || `入口 ${index + 1}` }}</strong>
                  <small v-if="entry.url" :title="entry.url">{{ entry.url }}</small>
                </span>
                <span class="entry-summary-tags">
                  <el-tag v-if="effectiveDefault === entry" size="small" effect="plain"
                    >默认</el-tag
                  >
                  <el-tag v-if="!entry.enabled" size="small" type="info" effect="plain"
                    >停用</el-tag
                  >
                  <el-tag v-if="entry.showOnHome" size="small" type="info" effect="plain"
                    >首页</el-tag
                  >
                </span>
              </button>
              <div
                v-if="activeEntry === entry"
                id="it-navigation-active-entry"
                class="entry-detail-form"
              >
                <div class="fields">
                  <el-form-item label="入口名称" required
                    ><el-input v-model="entry.name" maxlength="100"
                  /></el-form-item>
                  <el-form-item label="环境">
                    <el-select v-model="entry.environment" clearable filterable allow-create>
                      <el-option v-for="value in ['正式', '测试']" :key="value" :value="value" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="入口地址" required class="wide">
                    <el-input v-model="entry.url" maxlength="2048" placeholder="https://" />
                  </el-form-item>
                  <el-form-item label="入口备注" class="wide">
                    <el-input
                      v-model="entry.remark"
                      type="textarea"
                      :rows="2"
                      maxlength="500"
                      show-word-limit
                    />
                  </el-form-item>
                  <el-form-item label="入口排序" required
                    ><el-input-number
                      v-model="entry.sort"
                      :min="0"
                      :max="2147483647"
                      :precision="0"
                  /></el-form-item>
                  <el-form-item label="入口状态">
                    <el-switch v-model="entry.enabled" active-text="入口启用" />
                  </el-form-item>
                  <el-form-item label="在首页显示">
                    <el-switch
                      v-model="entry.showOnHome"
                      :aria-label="`在首页显示 ${entry.name || index + 1}`"
                    />
                    <span
                      v-if="entry.showOnHome && (!entry.enabled || !systemDraft.enabled)"
                      class="muted ml-8px"
                      >启用后显示</span
                    >
                  </el-form-item>
                  <el-form-item v-if="entry.showOnHome" label="首页排序" required>
                    <el-input-number
                      v-model="entry.homeSort"
                      :min="0"
                      :max="2147483647"
                      :precision="0"
                    />
                  </el-form-item>
                </div>
                <div class="entry-actions">
                  <el-button link :disabled="index === 0" @click="reorderEntry(index, -1)"
                    >上移</el-button
                  >
                  <el-button
                    link
                    :disabled="index === systemDraft.entries.length - 1"
                    @click="reorderEntry(index, 1)"
                    >下移</el-button
                  >
                  <el-button
                    link
                    :type="entry.defaultEntry ? 'primary' : 'info'"
                    @click="setDefault(entry)"
                  >
                    {{ entry.defaultEntry ? '取消指定默认入口' : '设为默认入口' }}
                  </el-button>
                  <el-button
                    v-if="!entry.id && systemDraft.entries.length > 1"
                    link
                    type="danger"
                    @click="removeDraftEntry(index)"
                    >移除</el-button
                  >
                </div>
              </div>
            </section>
          </el-tab-pane>
        </el-tabs>
      </el-form>
      <template #footer>
        <el-alert
          v-if="validationError"
          class="editor-error"
          :title="validationError"
          type="error"
          :closable="false"
          show-icon
        />
        <el-button :disabled="savingSystem" @click="systemVisible = false">取消</el-button>
        <el-button
          v-if="!systemDraft.id && editorTab === 'system'"
          type="primary"
          :disabled="uploadingIcon || fetchingIcon"
          @click="advanceToEntries"
          >下一步：配置入口</el-button
        >
        <el-button
          v-else
          type="primary"
          :loading="savingSystem"
          :disabled="uploadingIcon || fetchingIcon"
          @click="submitSystem"
          >保存</el-button
        >
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { UploadProps, UploadUserFile } from 'element-plus'
import download from '@/utils/download'
import { checkPermi } from '@/utils/permission'
import { useUpload } from '@/components/UploadFile/src/useUpload'
import { IconSelect } from '@/components/Icon'
import NavigationIcon from './NavigationIcon.vue'
import { getWebsiteIcon } from './websiteIcon'
import {
  getCatalog,
  saveCategory,
  saveSystem,
  deleteSystem,
  moveSystem,
  reorderCategory,
  reorderSystems,
  downloadCatalog,
  importCatalog,
  type Catalog,
  type Category,
  type Entry,
  type NavigationSystem
} from '@/api/infra/itNavigation'
import { categoryTree, defaultEntry, descendantIds } from './catalog'

defineOptions({ name: 'InfraItNavigationManage' })

const router = useRouter()
const message = useMessage()
const { httpRequest: uploadFile } = useUpload('it-navigation', { waitForFileRecord: true })
const importVisible = ref(false)
const importFiles = ref<UploadUserFile[]>([])
const importing = ref(false)
const exporting = ref(false)
const moving = ref(false)
const moveVisible = ref(false)
const moveTarget = ref<number>()
const moveDraft = ref<NavigationSystem>()
const orderVisible = ref(false)
const savingOrder = ref(false)
const orderCategory = ref<number>()
const orderDraft = ref<NavigationSystem[]>([])
const initialOrder = ref<(number | undefined)[]>([])
const orderDragging = ref<number>()
const orderDrop = ref<{ id?: number; before: boolean }>()
const editorTab = ref<'system' | 'entries'>('system')
const activeEntry = ref<Entry>()
const canMove = computed(() => checkPermi(['infra:it-navigation:update']))

const iconSource = ref('')
const fetchingIcon = ref(false)
const uploadingIcon = ref(false)
const catalog = ref<Catalog>({ categories: [], systems: [] })
const tree = ref()
const selected = ref(0)
const query = ref('')
const status = ref('all')
const loading = ref(false)
const loadFailed = ref(false)
const categoryVisible = ref(false)
const savingCategory = ref(false)
const categoryDraft = ref<Category>({ name: '', sort: 0 })
const systemVisible = ref(false)
const savingSystem = ref(false)
const deletingId = ref<number>()
const validationError = ref('')

const newEntry = (): Entry => ({
  name: '',
  url: '',
  environment: '',
  remark: '',
  sort: 0,
  enabled: true,
  defaultEntry: false,
  showOnHome: false,
  homeSort: 0
})

const newSystem = (): NavigationSystem => ({
  categoryId: selected.value || undefined,
  name: '',
  alias: '',
  remark: '',
  icon: '',
  iconUrl: '',
  useLogo: false,
  color: '',
  sort: 0,
  enabled: true,
  entries: [newEntry()]
})
const systemDraft = ref(newSystem())
const effectiveDefault = computed(() => defaultEntry(systemDraft.value.entries))

const iconSources = computed(() =>
  Array.from(
    new Map(
      systemDraft.value.entries
        .filter((entry) => entry.url.trim())
        .map((entry) => [
          entry.url.trim(),
          { label: entry.name.trim() || entry.url.trim(), url: entry.url.trim() }
        ])
    ).values()
  )
)

async function fetchIcon() {
  const draft = systemDraft.value
  const source =
    iconSources.value.find(({ url }) => url === iconSource.value)?.url ||
    effectiveDefault.value?.url.trim() ||
    iconSources.value[0]?.url
  if (!source) {
    message.warning('请先填写入口地址')
    return
  }
  const previous = draft.iconUrl
  fetchingIcon.value = true
  try {
    const url = await getWebsiteIcon(source)
    if (draft !== systemDraft.value || !systemVisible.value || draft.iconUrl !== previous) return
    if (url) {
      draft.iconUrl = url
      message.success('已获取图标，保存后生效')
    } else {
      message.warning('未能获取网站图标，可以手动上传图片')
    }
  } finally {
    fetchingIcon.value = false
  }
}

const logoTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const validateIconFile: UploadProps['beforeUpload'] = (file) => {
  if (!logoTypes.includes(file.type) || file.size > 2 * 1024 * 1024) {
    message.warning('请上传 2 MB 以内的 PNG、JPG、WebP 或 GIF 图片')
    return false
  }
  return true
}

const uploadIcon: UploadProps['httpRequest'] = async (options) => {
  const draft = systemDraft.value
  uploadingIcon.value = true
  try {
    const response = await uploadFile(options)
    if (
      !response ||
      typeof response !== 'object' ||
      !('data' in response) ||
      typeof response.data !== 'string'
    ) {
      throw new Error('Missing image URL')
    }
    if (draft === systemDraft.value && systemVisible.value) {
      draft.iconUrl = response.data
      message.success('图片已上传，保存后生效')
    }
    return response
  } catch (error) {
    message.error('图片上传失败')
    throw error
  } finally {
    uploadingIcon.value = false
  }
}

const treeData = computed(() => categoryTree(catalog.value.categories))
const categoriesById = computed(
  () => new Map(catalog.value.categories.map((category) => [category.id, category]))
)
const parentOptions = computed(() => {
  const id = categoryDraft.value.id
  if (id == null) return treeData.value
  const excluded = descendantIds(catalog.value.categories, id)
  return categoryTree(catalog.value.categories.filter((category) => !excluded.has(category.id!)))
})
const categorySystems = computed(() =>
  catalog.value.systems.filter((system) => system.categoryId === selected.value)
)
const orderChanged = computed(() =>
  orderDraft.value.some((system, index) => system.id !== initialOrder.value[index])
)
const systems = computed(() => {
  const categories = descendantIds(catalog.value.categories, selected.value)
  const word = query.value.trim().toLowerCase()
  return catalog.value.systems.filter((system) => {
    if (selected.value && !categories.has(system.categoryId!)) return false
    if (status.value !== 'all' && system.enabled !== (status.value === 'enabled')) return false
    const fields = [
      system.name,
      system.alias,
      system.remark || '',
      ...system.entries.flatMap((entry) => [entry.name, entry.url, entry.remark || ''])
    ]
    return fields.some((field) => field.toLowerCase().includes(word))
  })
})

function homeEntryCount(system: NavigationSystem) {
  return system.enabled
    ? system.entries.filter((entry) => entry.enabled && entry.showOnHome).length
    : 0
}

function selectCategory(id: number) {
  selected.value = id
  tree.value?.setCurrentKey(id || null)
}

async function load() {
  loading.value = true
  loadFailed.value = false
  try {
    catalog.value = await getCatalog(true)
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

function editCategory(category?: Category) {
  categoryDraft.value = category
    ? { id: category.id, name: category.name, parentId: category.parentId, sort: category.sort }
    : { name: '', sort: 0, parentId: selected.value || null }
  categoryVisible.value = true
}

const validSort = (value: number) => Number.isInteger(value) && value >= 0 && value <= 2147483647

function adjacentCategory(step: number) {
  const current = categoriesById.value.get(categoryDraft.value.id)
  if (!current) return
  const siblings = catalog.value.categories.filter(
    (category) => category.parentId === current.parentId
  )
  const index = siblings.findIndex((category) => category.id === current.id)
  return siblings[index + step]?.id
}

async function shiftCategory(step: number) {
  const id = categoryDraft.value.id
  const target = adjacentCategory(step)
  if (!id || !target || savingCategory.value) return
  savingCategory.value = true
  try {
    await reorderCategory(id, target, step < 0)
    message.success('分类顺序已更新')
    await load()
    const saved = categoriesById.value.get(id)
    if (saved) categoryDraft.value.sort = saved.sort
  } finally {
    savingCategory.value = false
  }
}

async function submitCategory() {
  if (savingCategory.value) return
  const draft = categoryDraft.value
  if (!draft.name.trim() || !validSort(draft.sort)) {
    message.warning('请填写分类名称和有效的排序')
    return
  }
  savingCategory.value = true
  try {
    await saveCategory({ ...draft, name: draft.name.trim(), parentId: draft.parentId || null })
    categoryVisible.value = false
    message.success('分类已保存')
    await load()
  } catch {
    // 请求拦截器显示错误，保留编辑内容。
  } finally {
    savingCategory.value = false
  }
}

function openImport() {
  importFiles.value = []
  importVisible.value = true
}

async function exportWorkbook(template: boolean) {
  exporting.value = true
  try {
    const data = await downloadCatalog(template)
    download.excel(data, template ? 'IT 系统入口导入模板.xlsx' : 'IT 系统入口.xlsx')
  } finally {
    exporting.value = false
  }
}

async function submitImport() {
  const file = importFiles.value[0]?.raw
  if (!file || !file.name.toLowerCase().endsWith('.xlsx') || file.size > 5 * 1024 * 1024) {
    message.warning('请选择 5 MB 以内的 .xlsx 文件')
    return
  }
  importing.value = true
  try {
    const { data: result } = await importCatalog(file)
    message.success(
      `新增 ${result.createdSystems} 个系统、${result.createdEntries} 条入口，跳过 ${result.skippedSystems} 个同名系统`
    )
    importVisible.value = false
    await load()
  } finally {
    importing.value = false
  }
}

function openMove(system: NavigationSystem) {
  moveDraft.value = system
  moveTarget.value = system.categoryId
  moveVisible.value = true
}

async function submitMove() {
  const system = moveDraft.value
  const categoryId = moveTarget.value
  if (moving.value || !system?.id || system.version == null || !categoryId) return
  moving.value = true
  try {
    await moveSystem(system.id, { version: system.version, categoryId })
    message.success('已移动到目标分类')
    moveVisible.value = false
    await load()
  } finally {
    moving.value = false
  }
}

function openOrder() {
  if (!selected.value || categorySystems.value.length < 2) return
  orderCategory.value = selected.value
  orderDraft.value = [...categorySystems.value]
  initialOrder.value = orderDraft.value.map((system) => system.id)
  orderVisible.value = true
}

function shiftOrder(from: number, step: number) {
  const to = from + step
  if (savingOrder.value || from < 0 || to < 0 || to >= orderDraft.value.length || from === to)
    return
  const [system] = orderDraft.value.splice(from, 1)
  orderDraft.value.splice(to, 0, system)
}

function startOrderDrag(event: DragEvent, system: NavigationSystem) {
  if (savingOrder.value || system.id == null || !event.dataTransfer) {
    event.preventDefault()
    return
  }
  orderDragging.value = system.id
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', String(system.id))
}

function clearOrderDrag() {
  orderDragging.value = undefined
  orderDrop.value = undefined
}

function overOrderRow(event: DragEvent, system: NavigationSystem) {
  if (orderDragging.value == null || orderDragging.value === system.id) {
    orderDrop.value = undefined
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  orderDrop.value = { id: system.id, before: event.clientY < rect.top + rect.height / 2 }
}

function dropOrderRow(event: DragEvent, system: NavigationSystem) {
  if (orderDragging.value == null || orderDragging.value === system.id) return
  event.preventDefault()
  const from = orderDraft.value.findIndex((item) => item.id === orderDragging.value)
  const anchor = orderDraft.value.findIndex((item) => item.id === system.id)
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const before = event.clientY < rect.top + rect.height / 2
  const target = anchor + (before ? 0 : 1) - (from < anchor ? 1 : 0)
  clearOrderDrag()
  if (anchor >= 0) shiftOrder(from, target - from)
}

async function submitOrder() {
  const categoryId = orderCategory.value
  if (!categoryId || !orderChanged.value || savingOrder.value) return
  const records = orderDraft.value.flatMap(({ id, version }) =>
    id == null || version == null ? [] : [{ id, version }]
  )
  if (records.length !== orderDraft.value.length) {
    message.warning('系统列表有变化，请刷新后重试')
    return
  }
  savingOrder.value = true
  try {
    await reorderSystems(categoryId, records)
    message.success('顺序已保存')
    orderVisible.value = false
    await load()
  } finally {
    savingOrder.value = false
  }
}

function reorderEntry(index: number, step: number) {
  const entries = systemDraft.value.entries
  const target = index + step
  if (target < 0 || target >= entries.length) return
  const [entry] = entries.splice(index, 1)
  entries.splice(target, 0, entry)
  entries.forEach((item, position) => {
    item.sort = (position + 1) * 10
  })
}

function focusActiveEntry() {
  if (editorTab.value !== 'entries' || !activeEntry.value) return
  const field = document.getElementById('it-navigation-active-entry')
  field?.scrollIntoView({ block: 'start' })
  field?.querySelector('input')?.focus({ preventScroll: true })
}

function editSystem(system?: NavigationSystem, entryId?: number) {
  systemDraft.value = system
    ? {
        ...system,
        remark: system.remark ?? '',
        useLogo: system.useLogo ?? Boolean(system.iconUrl),
        entries: system.entries.map((entry) => ({ ...entry, remark: entry.remark ?? '' }))
      }
    : newSystem()
  const entry = systemDraft.value.entries.find((item) => entryId != null && item.id === entryId)
  editorTab.value = entry ? 'entries' : 'system'
  activeEntry.value = entry ?? effectiveDefault.value ?? systemDraft.value.entries[0]
  validationError.value = ''
  iconSource.value = ''
  systemVisible.value = true
}

async function removeSystem(system: NavigationSystem) {
  const { id, version, name } = system
  if (id == null || version == null || deletingId.value != null) return
  try {
    await message.delConfirm(`删除「${name}」后，系统及其所有入口将从目录和首页移除。确定删除吗？`)
  } catch {
    return
  }
  deletingId.value = id
  try {
    await deleteSystem(id, version)
    message.success('系统已删除')
    await load()
  } finally {
    deletingId.value = undefined
  }
}

function setDefault(entry: Entry) {
  const selected = !entry.defaultEntry
  systemDraft.value.entries.forEach((item) => {
    item.defaultEntry = item === entry && selected
  })
}

function validateSystemFields(draft: NavigationSystem, requireLogo = true) {
  if (!draft.name.trim() || !draft.categoryId || !validSort(draft.sort)) {
    return '请填写系统名称、分类和有效的排序'
  }
  if (requireLogo && draft.useLogo && !draft.iconUrl) return '请先获取或上传 Logo'
  if (draft.icon && !/^[a-z0-9:-]{1,80}$/.test(draft.icon)) return '请输入有效的图标名称'
  return ''
}

function advanceToEntries() {
  validationError.value = validateSystemFields(systemDraft.value, false)
  if (validationError.value) return
  editorTab.value = 'entries'
  void nextTick(focusActiveEntry)
}

function addEntry() {
  const entries = systemDraft.value.entries
  const entry = newEntry()
  const lastSort = entries.reduce((largest, item) => Math.max(largest, item.sort || 0), 0)
  entry.sort = Math.min(lastSort + 10, 2147483647)
  entries.push(entry)
  activeEntry.value = entries[entries.length - 1]
  void nextTick(focusActiveEntry)
}

function removeDraftEntry(index: number) {
  const entries = systemDraft.value.entries
  entries.splice(index, 1)
  activeEntry.value = entries[Math.min(index, entries.length - 1)]
}

function validateEntries(draft: NavigationSystem): { message: string; entry: Entry } | undefined {
  const names = new Set<string>()
  const urls = new Set<string>()
  for (const [index, entry] of draft.entries.entries()) {
    if (
      !entry.name.trim() ||
      !validSort(entry.sort) ||
      (entry.showOnHome && !validSort(entry.homeSort))
    ) {
      return { message: `请填写第 ${index + 1} 条入口的名称和有效的排序`, entry }
    }
    let url: URL
    try {
      url = new URL(entry.url.trim())
      if (
        !/^https?:\/\//i.test(entry.url.trim()) ||
        url.username ||
        url.password ||
        url.port === '0'
      )
        throw new Error()
    } catch {
      return {
        message: `请填写第 ${index + 1} 条入口的有效 HTTP 或 HTTPS 地址，地址中不能带账号或密码`,
        entry
      }
    }
    const name = entry.name.trim().toLowerCase()
    if (names.has(name)) return { message: `入口名称重复：${entry.name}`, entry }
    if (urls.has(url.href)) return { message: `入口地址重复：${entry.name}`, entry }
    names.add(name)
    urls.add(url.href)
  }
}

async function submitSystem() {
  if (savingSystem.value) return
  const draft = systemDraft.value
  validationError.value = validateSystemFields(draft)
  if (validationError.value) {
    editorTab.value = 'system'
    return
  }
  const entryError = validateEntries(draft)
  if (entryError) {
    validationError.value = entryError.message
    editorTab.value = 'entries'
    activeEntry.value = entryError.entry
    await nextTick(focusActiveEntry)
    return
  }
  savingSystem.value = true
  try {
    await saveSystem({
      ...draft,
      icon: draft.icon || '',
      color: draft.color || '',
      entries: draft.entries.map((entry) => ({
        ...entry,
        environment: entry.environment || '',
        homeSort: entry.showOnHome ? entry.homeSort : entry.homeSort || 0
      }))
    })
    systemVisible.value = false
    message.success('系统及入口已保存')
    await load()
  } catch {
    // 请求拦截器显示错误，保留编辑内容。
  } finally {
    savingSystem.value = false
  }
}

onMounted(load)
</script>

<style scoped src="./workspace.css"></style>

<style scoped>
.table-context {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.table-context h2 {
  margin: 0;
  color: var(--el-text-color-primary);
  font-size: 15px;
}
.table-context span,
.system-cell small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.table-context span {
  white-space: nowrap;
}
.toolbar,
.section-heading,
.entry-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
}
.toolbar {
  justify-content: flex-start;
  flex-wrap: wrap;
}
.system-cell {
  display: flex;
  align-items: center;
  gap: 7px;
}
.system-description {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.system-cell strong {
  color: var(--el-text-color-primary);
  font-weight: 600;
}
.icon-editor {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.icon-editor .el-button {
  margin-left: 0;
}
.icon-preview {
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.icon-editor .icon-source {
  width: 148px;
}
.management-toolbar {
  position: sticky;
  top: 0;
  z-index: 3;
  background: var(--el-bg-color);
}
.sticky-categories {
  position: sticky;
  top: 8px;
  max-height: calc(100dvh - 125px);
  overflow: auto;
}
.move-context,
.order-context {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-bottom: 12px;
}
.move-context span,
.order-context span {
  color: var(--el-text-color-secondary);
}
.order-list {
  max-height: 55vh;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.order-row {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 7px;
  padding: 2px 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.order-row:last-child {
  border-bottom: 0;
}
.order-row .el-button {
  margin: 0;
}
.order-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.order-grip {
  display: inline-flex;
  padding: 4px;
  color: var(--el-text-color-secondary);
  cursor: grab;
}
.drop-before {
  box-shadow: inset 0 2px var(--el-color-primary);
}
.drop-after {
  box-shadow: inset 0 -2px var(--el-color-primary);
}
.expanded-entries {
  padding: 7px 12px 9px 44px;
  background: var(--el-fill-color-extra-light);
}
.expanded-entries .el-table {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
.entry-default-tag {
  margin-inline-start: 6px;
}
.table-system-icon {
  display: grid;
  width: 26px;
  height: 26px;
  flex: none;
  place-items: center;
  border-radius: 5px;
  color: var(--el-color-primary);
  background: color-mix(in srgb, currentColor 9%, var(--el-bg-color));
}
.systems-table {
  --el-table-header-bg-color: var(--el-fill-color-extra-light);
  border-radius: 0 0 8px 0;
}
.systems-table :deep(th.el-table__cell),
.systems-table :deep(td.el-table__cell) {
  padding-block: 5px;
}
.systems-table :deep(td.el-table__expanded-cell) {
  padding: 0;
}
.editor-error {
  margin-bottom: 8px;
  text-align: start;
}
.toolbar .el-input {
  width: 235px;
}
.toolbar .el-select {
  width: 112px;
}
.toolbar .el-button,
.entry-actions .el-button {
  margin-left: 0;
}
.tree-node {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  flex: 1;
  min-width: 0;
  padding-right: 6px;
}
.tree-node span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 14px;
}
.fields .wide {
  grid-column: 1 / -1;
}
.fields .el-tree-select,
.fields .el-select {
  width: 100%;
}
.system-editor :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.system-editor :deep(.el-drawer__body) {
  padding-top: 8px;
}
.editor-tabs :deep(.el-tabs__header) {
  margin-bottom: 14px;
}
.section-heading {
  margin-bottom: 10px;
}
.effective-default,
.muted {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.effective-default {
  display: flex;
  flex-wrap: wrap;
  gap: 3px 8px;
}
.effective-default strong {
  color: var(--el-text-color-primary);
}
.entry-fields {
  min-width: 0;
  margin-bottom: 7px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 6px;
}
.entry-fields-active {
  border-color: var(--el-color-primary-light-5);
}
.entry-summary {
  display: flex;
  width: 100%;
  min-height: 42px;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 0;
  border-radius: inherit;
  background: var(--el-fill-color-extra-light);
  color: var(--el-text-color-primary);
  text-align: left;
  cursor: pointer;
}
.entry-summary:hover,
.entry-summary:focus-visible {
  background: var(--el-color-primary-light-9);
}
.entry-summary-main {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 3px;
}
.entry-summary-main strong,
.entry-summary-main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.entry-summary-main small {
  color: var(--el-text-color-secondary);
}
.entry-summary-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
}
.entry-detail-form {
  scroll-margin-top: 8px;
  padding: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.entry-actions {
  justify-content: flex-start;
}
@media (max-width: 760px) {
  .sticky-categories {
    position: static;
    max-height: none;
  }
}
@media (max-width: 520px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
