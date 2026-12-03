<template>
  <ContentWrap v-if="!route.params.spaceId">
    <el-form inline class="-mb-15px" @submit.prevent="searchSpaces">
      <el-form-item label="知识库名称">
        <el-input v-model="keyword" class="!w-240px" clearable placeholder="请输入知识库名称" />
      </el-form-item>
      <el-form-item>
        <el-button native-type="submit"><Icon icon="ep:search" />搜索</el-button>
        <el-button @click="resetSearch"><Icon icon="ep:refresh" />重置</el-button>
        <el-tooltip :disabled="!creationBlockedReason" :content="creationBlockedReason">
          <span>
            <el-button type="primary" :disabled="Boolean(creationBlockedReason)" @click="openCreate">
              新建知识库
            </el-button>
          </span>
        </el-tooltip>
        <el-button v-if="canMaintainDeletedSpaces" @click="openDeletedSpaces">
          已删除的知识库
        </el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>
  <ContentWrap v-if="!route.params.spaceId">
    <SpacePersonal :spaces="spaces" :favorites="favoriteSpaceIds" @filter="groupSpaceIds = $event" />
    <el-table v-loading="loading" :data="pageSpaces" class="mt-8px" empty-text="没有可访问的知识库">
      <el-table-column label="知识库" min-width="260">
        <template #default="{ row }">
          <div class="flex items-center gap-12px">
            <div
              class="h-44px w-64px flex shrink-0 items-center justify-center rounded text-white"
              :style="{ backgroundColor: coverColors[row.cover as KbCover] }"
            >
              <Icon icon="ep:notebook" />
            </div>
            <div class="min-w-0">
              <el-link type="primary" @click="openDetails(row)">{{ row.name }}</el-link>
              <div class="truncate text-12px text-[var(--el-text-color-secondary)]">{{
                row.description || '暂无简介'
              }}</div>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="可见范围" width="130" align="center">
        <template #default="{ row }">
          <el-tag size="small" effect="plain">{{
            visibilityLabels[row.visibility as KbVisibility]
          }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="维护组织" width="120" align="center">
        <template #default="{ row }">{{ organizationName(row.orgId) }}</template>
      </el-table-column>
      <el-table-column label="文档/文件" width="110" align="center">
        <template #default="{ row }">{{ row.documents }} / {{ row.files }}</template>
      </el-table-column>
      <el-table-column label="成员" width="80" align="center">
        <template #default="{ row }">{{ row.members }}</template>
      </el-table-column>
      <el-table-column label="创建时间" width="170" align="center">
        <template #default="{ row }">{{ kbTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="是否关注" width="110" align="center">
        <template #default="{ row }">
          <PersonalActions
            v-if="row.actions.includes('VIEW') && checkPermi(['kb:document:query'])"
            target="SPACE"
            :id="row.id"
            follow
            skip-recent
            :known-favorite="favoriteSpaceIds?.includes(row.id)"
            @favorite-change="updateFavoriteSpace"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" align="center" fixed="right">
        <template #default="{ row }">
          <div class="flex flex-wrap items-center justify-center gap-8px [&_.el-button]:!ml-0">
            <el-button
              v-if="row.canManage && checkPermi(['kb:space:update'])"
              link
              type="primary"
              @click="openEdit(row)"
              >编辑</el-button
            >
            <el-dropdown v-if="row.canManage" trigger="click" @command="(c) => manage(row, c)">
              <el-button link type="primary"
                >更多<Icon icon="ep:arrow-down" class="ml-2px"
              /></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="checkPermi(['kb:space:grant'])" command="grant"
                    >权限设置</el-dropdown-item
                  >
                  <el-dropdown-item v-if="checkPermi(['kb:space:admin'])" command="admin"
                    >管理员</el-dropdown-item
                  >
                  <el-dropdown-item v-if="templateOrganizationIds.has(row.orgId)" command="template"
                    >保存为模板</el-dropdown-item
                  >
                  <el-dropdown-item v-if="canMaintainDeletedSpaces" command="delete" divided>
                    <span class="text-[var(--el-color-danger)]">删除知识库</span>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </template>
      </el-table-column>
    </el-table>
    <el-pagination
      v-if="visibleSpaces.length > 20"
      v-model:current-page="page"
      :total="visibleSpaces.length"
      :page-size="20"
      layout="total, prev, pager, next"
      class="mt-12px"
    />
  </ContentWrap>

  <ContentWrap v-if="detailsOpen" v-loading="loading" :body-style="{ padding: '8px 12px' }">
    <SpaceNodePanel
      v-if="activeSpace"
      workspace
      :space="activeSpace"
      :organizations="organizations"
      @refresh-space="refresh"
      @favorite-space-change="updateFavoriteSpace"
    />
  </ContentWrap>

  <Dialog v-model="formOpen" :title="formTitle" width="800px">
    <el-form label-width="110px">
      <template v-if="mode === 'create' || mode === 'edit'">
        <el-form-item v-if="mode === 'create'" label="维护组织" required>
          <el-select
            v-model="form.orgId"
            class="!w-full"
            placeholder="选择维护组织"
            @change="changeCreationOrganization"
          >
            <el-option
              v-for="org in creationOrganizations"
              :key="org.id"
              :label="org.name"
              :value="org.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="mode === 'create' && templates.length" label="库模板"
          ><el-select v-model="templateId" clearable placeholder="从空库开始"
            ><el-option
              v-for="item in templates"
              :key="item.id"
              :label="item.name"
              :value="item.id" /></el-select
        ></el-form-item>
        <el-form-item label="库名称" required
          ><el-input v-model="form.name" maxlength="120"
        /></el-form-item>
        <el-form-item label="简介"
          ><el-input v-model="form.description" type="textarea" maxlength="500"
        /></el-form-item>
        <el-form-item label="封面"
          ><el-select v-model="form.cover"
            ><el-option
              v-for="(label, value) in coverLabels"
              :key="value"
              :label="label"
              :value="value" /></el-select
        ></el-form-item>
        <el-form-item label="可见范围">
          <el-select v-model="form.visibility" class="!w-full">
            <el-option
              v-for="(label, value) in visibilityLabels"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
        </el-form-item>
      </template>
      <el-form-item v-if="mode === 'create' || mode === 'admins'" label="管理员" required>
        <div v-if="selectedAdmins.length" class="mb-4px flex w-full flex-wrap gap-6px">
          <el-tag
            v-for="admin in selectedAdmins"
            :key="admin.id"
            closable
            @close="removeAdmin(admin.id)"
          >{{ admin.name }}</el-tag>
        </div>
        <div class="w-full text-sm text-gray-500"
          >点选人员后直接加入管理员名单。上海、宁波的库需选择本租户员工。</div
        >
        <KbSubjectPicker
          v-model="selectedAdmins"
          class="mt-8px"
          multiple
          inline
          apply-immediately
          :scope="mode === 'create' ? 'CREATE' : 'ADMIN'"
          :resource-id="mode === 'create' ? form.orgId : dialogSpace?.id"
          :organizations="administratorOrganizations"
          type="USER"
        />
      </el-form-item>
      <el-form-item v-if="mode === 'create'" label="库级授权">
        <div class="w-full"
          ><SpaceGrantEditor
            v-model="grants"
            :organizations="organizations"
            scope="CREATE"
            :resource-id="form.orgId"
        /></div>
      </el-form-item>
      <el-form-item
        v-if="mode === 'edit' && form.visibility !== dialogSpace?.visibility"
        label="公开链接"
      >
        <el-checkbox v-model="revokePublicLinks"
          >同时撤销本库的有效公开链接</el-checkbox
        >
        <span v-if="publicLinkCount === null" class="ml-8px text-[var(--el-color-warning)]">
          公开链接数量暂时无法确认
        </span>
        <span v-else-if="publicLinkCount > 0" class="ml-8px">
          当前 {{ publicLinkCount }} 条
        </span>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="formOpen = false">取消</el-button>
      <el-button :loading="saving" type="primary" @click="submit">保存</el-button>
    </template>
  </Dialog>

  <SpacePermissionDrawer
    v-if="permissionSpace"
    ref="permissionDrawer"
    :space="permissionSpace"
    :organizations="organizations"
    @saved="refresh"
    @refresh-space="refresh"
  />
  <Dialog v-model="deletedSpacesOpen" title="已删除的知识库" width="min(92vw, 760px)">
    <el-table v-loading="deletedSpacesLoading" :data="deletedSpaces" empty-text="暂无已删除的知识库">
      <el-table-column prop="name" label="知识库" min-width="180" show-overflow-tooltip />
      <el-table-column label="维护组织" width="130">
        <template #default="{ row }">{{ organizationName(row.orgId) }}</template>
      </el-table-column>
      <el-table-column label="删除时间" width="165">
        <template #default="{ row }">{{ kbTime(row.deletedAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="90">
        <template #default="{ row }">
          <el-button link type="primary" :disabled="spaceLifecycleBusy" @click="restoreDeletedSpace(row)">
            恢复
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </Dialog>
</template>

<script setup lang="ts">
import request from '@/config/axios'
import { listTemplates, snapshotTemplate } from '@/api/kb/workspace'
import KbSubjectPicker from './KbSubjectPicker.vue'
import SpacePersonal from './SpacePersonal.vue'
import { useMessage } from '@/hooks/web/useMessage'
import { onActivated, computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import * as api from '@/api/kb/space'
import { listTemplateOrganizations, pagePersonal } from '@/api/kb/workspace'
import { useRoute, useRouter } from 'vue-router'
import type { DeletedKbSpace, KbCover, KbGrant, KbOrganization, KbSpace, KbVisibility } from '@/api/kb/space'
import { checkPermi } from '@/utils/permission'
import SpaceGrantEditor from './SpaceGrantEditor.vue'
import SpaceNodePanel from './SpaceNodePanel.vue'
import SpacePermissionDrawer from './SpacePermissionDrawer.vue'
import PersonalActions from './PersonalActions.vue'
import { kbTime } from './kbTime'

defineOptions({ name: 'KbSpace' })

const message = useMessage()
const keyword = ref('')
const appliedKeyword = ref('')
function searchSpaces() {
  appliedKeyword.value = keyword.value.trim()
  page.value = 1
}
function resetSearch() {
  keyword.value = ''
  searchSpaces()
}
const groupSpaceIds = ref<number[]>()
const templates = ref<{ id: number; name: string }[]>([])
const templateId = ref<number>()
const publicLinkCount = ref<number | null>(null)
const revokePublicLinks = ref(true)
const loading = ref(false)
const saving = ref(false)
const spaces = ref<KbSpace[]>([])
const organizations = ref<KbOrganization[]>([])
const creationOrganizations = ref<KbOrganization[]>([])
const templateOrganizationIds = ref(new Set<number>())
const creationLoaded = ref(false)
const creationFailed = ref(false)
const creationBlockedReason = computed(() => {
  if (!checkPermi(['kb:space:create'])) return '当前角色未开通新建知识库权限'
  if (!creationLoaded.value) return '正在加载可建库组织'
  if (creationFailed.value) return '获取可建库组织失败，请刷新重试'
  return creationOrganizations.value.length ? '' : '当前租户尚未关联知识库组织'
})
const favoriteSpaceIds = ref<number[]>()

async function loadFavoriteSpaces() {
  const ids: number[] = []
  for (let pageNo = 1; ; pageNo++) {
    const { list, total } = await pagePersonal({ kind: 'FAVORITE', type: 'SPACE', pageNo, pageSize: 100 })
    ids.push(...list.map((item) => item.id))
    if (!list.length || pageNo * 100 >= total) break
  }
  favoriteSpaceIds.value = ids
}

function updateFavoriteSpace(id: number, selected: boolean) {
  if (!favoriteSpaceIds.value) {
    void loadFavoriteSpaces().catch(() => undefined)
    return
  }
  const ids = favoriteSpaceIds.value.filter((item) => item !== id)
  favoriteSpaceIds.value = selected ? [...ids, id] : ids
}
const activeSpace = ref<KbSpace>()
const dialogSpace = ref<KbSpace>()
const permissionDrawer = ref<InstanceType<typeof SpacePermissionDrawer>>()
const permissionSpace = ref<KbSpace>()
const permissionTab = ref<'space' | 'content'>('space')
const route = useRoute()
const router = useRouter()
const detailsOpen = computed(() => Boolean(route.params.spaceId))

const formOpen = ref(false)
const mode = ref<'create' | 'edit' | 'admins'>('create')
const form = reactive({
  orgId: 0,
  name: '',
  description: '',
  visibility: 'ORGANIZATION' as KbVisibility,
  cover: 'BLUE' as KbCover
})
const coverLabels = { BLUE: '蓝色', GREEN: '绿色', AMBER: '琥珀', SLATE: '灰色' }
const coverColors = { BLUE: '#4677d5', GREEN: '#229664', AMBER: '#bc8126', SLATE: '#65748c' }
const selectedAdmins = ref<{ id: number; name: string }[]>([])
const administratorOrganizations = computed(() => {
  const id = mode.value === 'create' ? form.orgId : dialogSpace.value?.orgId
  const owner = organizations.value.find((item) => item.id === id)
  return owner?.virtualOrg
    ? organizations.value
    : organizations.value.filter((item) => item.id === id)
})
function changeCreationOrganization() {
  selectedAdmins.value = []
  if (mode.value === 'create') grants.value = form.orgId ? [orgGrant()] : []
  return loadTemplates()
}
function removeAdmin(id: number) {
  selectedAdmins.value = selectedAdmins.value.filter((admin) => admin.id !== id)
}

const requestId = ref('')
const grants = ref<KbGrant[]>([])
// 「仅本组织」需要至少一条发现授权，否则建库后除管理员外无人可见；建库时默认预填本组织。
function orgGrant(): KbGrant {
  return {
    subjectType: 'ORG',
    subjectId: form.orgId,
    includeDescendants: false,
    actions: [...api.KB_ACTIONS]
  }
}
const visibilityLabels: Record<KbVisibility, string> = {
  ORGANIZATION: '仅本组织',
  GRANTED: '指定主体共享',
  INTERNAL: '全公司可见'
}
const visibleSpaces = computed(() =>
  spaces.value.filter(
    (space) =>
      space.name.includes(appliedKeyword.value) &&
      (!groupSpaceIds.value || groupSpaceIds.value.includes(space.id))
  )
)
const formTitle = computed(
  () => ({ create: '新建知识库', edit: '编辑资料', admins: '管理员' })[mode.value]
)

function organizationName(id: number) {
  return organizations.value.find((org) => org.id === id)?.name ?? String(id)
}

async function refresh() {
  loading.value = true
  try {
    spaces.value = await api.listSpaces()
    if (activeSpace.value) {
      activeSpace.value = spaces.value.find((space) => space.id === activeSpace.value?.id)
    }
    // 权限抽屉保存后留在原地再次保存时，revision 必须换成列表里的最新值，否则会乐观锁冲突。
    if (permissionSpace.value) {
      permissionSpace.value =
        spaces.value.find((space) => space.id === permissionSpace.value?.id) ??
        permissionSpace.value
    }
  } finally {
    loading.value = false
  }
}

const page = ref(1)
const pageSpaces = computed(() => visibleSpaces.value.slice((page.value - 1) * 20, page.value * 20))
watch([appliedKeyword, groupSpaceIds], () => (page.value = 1))
watch(
  visibleSpaces,
  (rows) => (page.value = Math.min(page.value, Math.max(1, Math.ceil(rows.length / 20))))
)

function openDetails(row: KbSpace) {
  dialogSpace.value = undefined
  return router.push('/kb/space/' + row.id)
}

watch(
  () => route.params.spaceId,
  async (id, _, onCleanup) => {
    activeSpace.value = undefined
    if (!id) return
    let current = true
    onCleanup(() => (current = false))
    const space = await api.getSpace(Number(id))
    if (!current) return
    activeSpace.value = space
    if (route.query.open === 'default-acl') {
      await nextTick()
      openPermissions('content')
      void router.replace({ path: route.path })
    }
  },
  { immediate: true }
)
async function loadTemplates() {
  templateId.value = undefined
  const orgId = form.orgId
  templates.value = []
  if (!orgId) return
  const result = await listTemplates(orgId, true)
  if (form.orgId === orgId) templates.value = result
}

async function snapshot(space?: KbSpace) {
  const target = space ?? activeSpace.value
  if (!target) return
  let name = ''
  try {
    const result = await message.prompt('输入模板名称', '保存为模板')
    name = result.value?.trim() ?? ''
  } catch {
    // 用户取消输入，不需要提示。
    return
  }
  if (!name) {
    message.warning('请输入模板名称')
    return
  }
  await snapshotTemplate(target.id, name)
  message.success('已保存模板')
}

function manage(space: KbSpace, command: string) {
  if (command === 'grant') return openPermissions('space', space)
  if (command === 'admin') return openAdmins(space)
  if (command === 'template') return snapshot(space)
  if (command === 'delete') return deleteSpace(space)
}

const canMaintainDeletedSpaces = computed(() => checkPermi(['kb:space:admin']))
const deletedSpacesOpen = ref(false)
const deletedSpacesLoading = ref(false)
const deletedSpaces = ref<DeletedKbSpace[]>([])
const spaceLifecycleBusy = ref(false)

async function openDeletedSpaces() {
  deletedSpacesOpen.value = true
  await refreshDeletedSpaces()
}

async function refreshDeletedSpaces() {
  deletedSpacesLoading.value = true
  try {
    deletedSpaces.value = await api.listDeletedSpaces()
  } finally {
    deletedSpacesLoading.value = false
  }
}

async function deleteSpace(space: KbSpace) {
  if (spaceLifecycleBusy.value) return
  spaceLifecycleBusy.value = true
  try {
    let confirmation: { value: string }
    try {
      confirmation = await ElMessageBox.prompt(
        `删除后，成员将无法访问此库。目录、附件和历史版本会保留，可在「已删除的知识库」中恢复。请输入「${space.name}」确认。`,
        '删除知识库',
        {
          type: 'warning',
          confirmButtonText: '删除',
          cancelButtonText: '取消',
          inputValidator: (value) => value === space.name || '请输入完整的知识库名称'
        }
      )
    } catch (error) {
      if (error === 'cancel' || error === 'close') return
      throw error
    }
    await api.recycleSpace(space.id, space.revision, confirmation.value)
    message.success('知识库已移入回收站')
    await refresh()
  } finally {
    spaceLifecycleBusy.value = false
  }
}

async function restoreDeletedSpace(space: DeletedKbSpace) {
  if (spaceLifecycleBusy.value) return
  spaceLifecycleBusy.value = true
  try {
    await message.confirm(`恢复「${space.name}」后，成员和仍有效的分享链接会按原权限重新获得访问。确认恢复？`)
    await api.restoreSpace(space.id, space.revision)
    message.success('知识库已恢复')
    await Promise.all([refresh(), refreshDeletedSpaces()])
  } finally {
    spaceLifecycleBusy.value = false
  }
}

async function openCreate() {
  mode.value = 'create'
  Object.assign(form, {
    orgId: creationOrganizations.value[0]?.id ?? 0,
    name: '',
    description: '',
    visibility: 'ORGANIZATION',
    cover: 'BLUE'
  })
  requestId.value = crypto.randomUUID()
  selectedAdmins.value = []
  grants.value = form.orgId ? [orgGrant()] : []
  await loadTemplates()
  formOpen.value = true
}

async function loadPublicLinkCount(id: number) {
  revokePublicLinks.value = true
  publicLinkCount.value = await request.get<number>({
    url: '/kb/space/public-share-count',
    params: { id }
  }).catch(() => null)
}

async function openEdit(space?: KbSpace) {
  const target = space ?? activeSpace.value
  if (!target?.canManage) return
  dialogSpace.value = target
  mode.value = 'edit'
  Object.assign(form, target)
  await loadPublicLinkCount(target.id)
  formOpen.value = true
}


/** 库级准入和默认内容权限使用同一个设置入口。 */
async function openPermissions(tab: 'space' | 'content', space?: KbSpace) {
  const target = space ?? activeSpace.value
  if (!target?.canManage) return
  const latest = await api.getSpace(target.id)
  if (!latest.canManage) return
  permissionTab.value = tab
  permissionSpace.value = latest
  return nextTick(() => permissionDrawer.value?.open(tab))
}
async function openAdmins(space?: KbSpace) {
  const target = space ?? activeSpace.value
  if (!target?.canManage) return
  const [latest, admins] = await Promise.all([
    api.getSpace(target.id),
    api.listAdministratorOptions(target.id)
  ])
  dialogSpace.value = latest
  mode.value = 'admins'
  selectedAdmins.value = admins.map(({ id, name }) => ({ id, name: name || '账号 ' + id }))
  formOpen.value = true
}

async function submit() {
  if (saving.value) return
  const target = dialogSpace.value ?? activeSpace.value
  const details = {
    name: form.name.trim(),
    description: form.description,
    visibility: form.visibility,
    cover: form.cover
  }
  const admins = selectedAdmins.value.map((admin) => Number(admin.id))
  if (
    (mode.value === 'create' || mode.value === 'admins') &&
    (!admins.length || admins.some((id) => !Number.isSafeInteger(id) || id <= 0))
  ) {
    message.warning('请至少选择一位管理员')
    return
  }
  if ((mode.value === 'create' || mode.value === 'edit') && !details.name) {
    message.warning('请填写知识库名称')
    return
  }
  if (
    mode.value === 'create' &&
    grants.value.some((grant) => !grant.subjectId || !grant.actions.length)
  ) {
    message.warning('请选择授权主体和操作权限')
    return
  }
  saving.value = true
  try {
    if (mode.value === 'create') {
      const input = {
        ...details,
        orgId: form.orgId,
        requestId: requestId.value,
        admins,
        grants: grants.value
      }
      if (templateId.value) {
        await request.post({
          url: '/kb/template/create-space',
          params: { templateId: templateId.value },
          data: input
        })
      } else {
        await api.createSpace(input)
      }
    } else if (target?.canManage) {
      if (mode.value === 'edit') {
        if (details.visibility !== target.visibility) {
          await message.confirm('更改可见范围将改变可发现此库的人员。确定保存？')
        }
        await api.updateSpace(target.id, {
          ...details,
          revision: target.revision,
          revokePublicLinks: details.visibility !== target.visibility && revokePublicLinks.value
        })
      } else {
        await api.saveAdministrators(target.id, target.revision, admins)
      }
    } else {
      return
    }
    formOpen.value = false
    await refresh()
    message.success('已保存')
  } finally {
    saving.value = false
  }
}

onActivated(() => {
  if (favoriteSpaceIds.value) void loadFavoriteSpaces().catch(() => undefined)
})

onMounted(async () => {
  const tasks: Promise<unknown>[] = [
    refresh(),
    api.listOrganizations().then((items) => (organizations.value = items))
  ]
  if (checkPermi(['kb:space:create'])) {
    tasks.push(listTemplateOrganizations().then((items) => {
      templateOrganizationIds.value = new Set(items.map((item) => item.id))
    }))
    tasks.push(api.listCreationOrganizations()
      .then((items) => (creationOrganizations.value = items))
      .catch(() => (creationFailed.value = true))
      .finally(() => (creationLoaded.value = true)))
  }
  if (checkPermi(['kb:document:query'])) tasks.push(loadFavoriteSpaces())
  await Promise.allSettled(tasks)
})
</script>
