<script setup lang="ts">
import type { ObjectDirective } from 'vue'
import type { KbNode, KbTree } from '@/api/kb/node'
import type { KbAction, KbOrganization, KbSpace } from '@/api/kb/space'
import type { DropdownInstance } from 'element-plus'
import { useMessage } from '@/hooks/web/useMessage'
import { computed, h, nextTick, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import { ElButton, ElMessage } from 'element-plus'
import PersonalActions from './PersonalActions.vue'
import KbNodeFavoriteButton from './KbNodeFavoriteButton.vue'
import SpaceOperations from './SpaceOperations.vue'
import { useKbNodeAcl } from './useKbNodeAcl'
import * as api from '@/api/kb/node'
import { isFavorite, markPersonal, pagePersonal } from '@/api/kb/workspace'
import { renameDocument } from '@/api/kb/document'
import { reindex } from '@/api/kb/search'
import SpaceGrantEditor from './SpaceGrantEditor.vue'
import SpacePermissionPreview from './SpacePermissionPreview.vue'
import { moveWithPreview } from './permissionImpact'
import DraftCollaborators from './DraftCollaborators.vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight } from '@element-plus/icons-vue'
import { checkPermi } from '@/utils/permission'
import SpaceSearch from './SpaceSearch.vue'
import SpaceDocumentPanel from './SpaceDocumentPanel.vue'
import SpaceBatchImport from './SpaceBatchImport.vue'
import SpaceMetadataSettings from './SpaceMetadataSettings.vue'
import { downloadBlob, fetchArchiveZip, safeFileName } from './kbExport'

const props = defineProps<{
  space: KbSpace
  organizations: KbOrganization[]
  workspace?: boolean
}>()
const emit = defineEmits<{
  refreshSpace: []
  favoriteSpaceChange: [id: number, selected: boolean]
}>()
const message = useMessage()
const loading = ref(false)
const treeRef = ref()
const treeScroll = ref<HTMLDivElement>()
const expandedNodeIds = ref(new Set<number>())
function updateTreeTitle(element: HTMLElement) {
  const text = element.firstElementChild
  element.classList.toggle('is-truncated', Boolean(text && text.scrollWidth > element.clientWidth))
}

const treeTitleObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) updateTreeTitle(target as HTMLElement)
})
const vTreeTitle: ObjectDirective<HTMLElement> = {
  mounted(element) {
    updateTreeTitle(element)
    treeTitleObserver.observe(element)
  },
  updated: updateTreeTitle,
  unmounted(element) {
    treeTitleObserver.unobserve(element)
  }
}

const treeFilter = ref('')
const sidebarCollapsed = ref(false)
const DEFAULT_SIDEBAR_WIDTH = 300
const sidebarWidth = ref(
  Number(window.localStorage.getItem('kb.sidebarWidth')) || DEFAULT_SIDEBAR_WIDTH
)
function resetSidebarWidth() {
  sidebarWidth.value = DEFAULT_SIDEBAR_WIDTH
  window.localStorage.setItem('kb.sidebarWidth', String(DEFAULT_SIDEBAR_WIDTH))
}
const sidebarDrag = shallowRef<{
  handle: HTMLElement
  pointerId: number
  x: number
  width: number
}>()
function startResize(event: PointerEvent) {
  if (sidebarDrag.value || !event.isPrimary || event.button !== 0) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  // 捕获生效前，第一次移动就可能进入文件预览 iframe，拖动期间同时禁用右侧的指针事件。
  handle.setPointerCapture(event.pointerId)
  sidebarDrag.value = {
    handle,
    pointerId: event.pointerId,
    x: event.clientX,
    width: sidebarWidth.value
  }
  window.addEventListener('blur', finishResize)
}
function moveResize(event: PointerEvent) {
  const drag = sidebarDrag.value
  if (drag?.pointerId !== event.pointerId) return
  if (!(event.buttons & 1)) return finishResize()
  const width = drag.width + event.clientX - drag.x
  sidebarWidth.value = Math.min(560, Math.max(220, width))
}
function stopResize(event: PointerEvent) {
  if (sidebarDrag.value?.pointerId === event.pointerId) finishResize()
}
function finishResize() {
  if (!sidebarDrag.value) return
  const { handle, pointerId } = sidebarDrag.value
  sidebarDrag.value = undefined
  window.removeEventListener('blur', finishResize)
  if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
  window.localStorage.setItem('kb.sidebarWidth', String(sidebarWidth.value))
}
onDeactivated(finishResize)
onBeforeUnmount(finishResize)

function filterNode(value: string, data: any) {
  if (!value) return true
  return String(data?.title ?? '')
    .toLowerCase()
    .includes(value.toLowerCase())
}
watch(treeFilter, (value) => treeRef.value?.filter(value))
const spaceKeyword = ref('')
const submittedSpaceKeyword = ref('')
const submittedFolderId = ref<number>()
const searchFolderId = ref(0)
const searchSubmission = ref(0)
const spaceSearchOpen = ref(false)
const canSearchSpace = computed(() => props.workspace && checkPermi(['kb:document:query']))

function searchInSpace() {
  if (!isHome.value || !canSearchSpace.value) return
  submittedSpaceKeyword.value = spaceKeyword.value.trim()
  if (!submittedSpaceKeyword.value) return
  submittedFolderId.value = searchFolderId.value || undefined
  searchSubmission.value++
  spaceSearchOpen.value = true
}

function searchAcrossSpace() {
  spaceKeyword.value = submittedSpaceKeyword.value
  searchFolderId.value = 0
  searchInSpace()
}

function closeSpaceSearch() {
  spaceKeyword.value = ''
  spaceSearchOpen.value = false
}

function openSpaceSearchResult(_spaceId: number, id: number, keyword?: string) {
  openDocId.value = id
  void nextTick(() => documentInline.value?.openDocument(id, keyword))
}

function searchResultLocation(id: number) {
  const node = items.value.find((item) => item.id === id)
  if (!node) return '—'
  return (
    ancestorPath(node.parentId ?? undefined)
      .map((item) => item.title)
      .join(' / ') || '库根目录'
  )
}

watch(
  () => props.space.id,
  () => {
    treeFilter.value = ''
    closeSpaceSearch()
    searchFolderId.value = 0
  }
)
const canCreateFolder = computed(() => checkPermi(['kb:node:update']))
const canCreateDocument = computed(() => checkPermi(['kb:document:update']))
const canCreate = computed(() => canCreateFolder.value || canCreateDocument.value)
function createAtRoot(command: 'folder' | 'document' | 'upload' | 'import') {
  if (command === 'folder') return openTitle()
  if (command === 'import') return batchImport.value?.open(null)
  return documentPanel.value?.openCreate(
    null,
    rootActions.value,
    command === 'upload' ? 'FILE' : 'RICH_TEXT'
  )
}
const rootActions = ref<KbAction[]>([])
const items = ref<KbNode[]>([])
const router = useRouter()
const route = useRoute()
const searchFolderOptions = computed(() =>
  items.value
    .filter((node) => node.type === 'FOLDER')
    .map((node) => ({
      id: node.id,
      label: ancestorPath(node.id)
        .map((item) => item.title)
        .join(' / ')
    }))
)
const documentPanel = ref<InstanceType<typeof SpaceDocumentPanel>>()
const batchImport = ref<InstanceType<typeof SpaceBatchImport>>()
const operations = ref<InstanceType<typeof SpaceOperations>>()
const metadataSettings = ref<InstanceType<typeof SpaceMetadataSettings>>()
const exportOpen = ref(false)
const exportHistory = ref(false)
const exportFormat = ref<'ARCHIVE' | 'FILES'>('ARCHIVE')
const exportTarget = ref<KbNode>()
const exporting = ref(false)
const editorVisible = ref(false)
const editor = ref<'create' | 'rename' | 'move' | 'acl' | 'defaultAcl'>('create')
const selected = ref<KbNode>()
const openDocId = ref<number>()
const isHome = computed(() => !openDocId.value && !route.params.folderId && !route.params.nodeId)
const homeTab = ref('all')
const canFavoriteNodes = computed(() => checkPermi(['kb:document:query']))
const favoritesLoading = ref(false)
const favoritesReady = ref(false)
const favoritePending = ref(new Set<number>())
let favoritesRequest = 0
const favoriteChanges = new Map<number, boolean>()
const favoriteIds = ref<Set<number>>(new Set())
const favoriteNodes = computed(() => items.value.filter((node) => favoriteIds.value.has(node.id)))

function updateFavoriteNode(id: number, selected: boolean) {
  if (favoritesLoading.value) favoriteChanges.set(id, selected)
  const ids = new Set(favoriteIds.value)
  if (selected) ids.add(id)
  else ids.delete(id)
  favoriteIds.value = ids
}

async function loadFavorites() {
  if (!canFavoriteNodes.value || favoritesLoading.value) return
  const request = ++favoritesRequest
  favoritesLoading.value = true
  favoriteChanges.clear()
  const spaceId = props.space.id
  try {
    const ids: number[] = []
    const pageSize = 100
    for (let pageNo = 1; ; pageNo++) {
      const { list, total } = await pagePersonal({ kind: 'FAVORITE', spaceId, pageNo, pageSize })
      ids.push(
        ...list
          .filter((item) => item.spaceId === spaceId && item.type !== 'SPACE')
          .map((item) => item.id)
      )
      if (request !== favoritesRequest) return
      if (!list.length || pageNo * pageSize >= total) break
    }
    const updated = new Set(ids)
    for (const [id, selected] of favoriteChanges) {
      if (selected) updated.add(id)
      else updated.delete(id)
    }
    favoriteIds.value = updated
    favoritesReady.value = true
  } catch {
    // The next visit to the follow list retries and individual actions can still query their own state.
  } finally {
    if (request === favoritesRequest) favoritesLoading.value = false
  }
}

async function toggleFavoriteNode(id: number) {
  if (favoritePending.value.has(id) || !canFavoriteNodes.value) return
  const spaceId = props.space.id
  favoritePending.value.add(id)
  try {
    const current = favoritesReady.value ? favoriteIds.value.has(id) : await isFavorite('NODE', id)
    if (props.space.id !== spaceId) return
    await markPersonal('NODE', id, 'FAVORITE', !current)
    if (props.space.id === spaceId) updateFavoriteNode(id, !current)
  } finally {
    if (props.space.id === spaceId) favoritePending.value.delete(id)
  }
}

function showFavoriteNodes() {
  openDocId.value = undefined
  homeTab.value = 'favorite'
  return router.push({ path: '/kb/space/' + props.space.id, query: { tab: 'following' } })
}

watch(
  () => props.space.id,
  () => {
    favoritesRequest++
    favoritesLoading.value = false
    favoritesReady.value = false
    favoritePending.value = new Set()
    favoriteIds.value = new Set()
    void loadFavorites()
  },
  { immediate: true }
)
watch(
  () => route.query.tab,
  (tab) => {
    homeTab.value = tab === 'following' && canFavoriteNodes.value ? 'favorite' : 'all'
  },
  { immediate: true }
)
watch(homeTab, (tab) => {
  if (tab === 'favorite' && !favoritesReady.value) void loadFavorites()
})

function goHome() {
  openDocId.value = undefined
  homeTab.value = 'all'
  return router.push('/kb/space/' + props.space.id)
}

const documentInline = ref<InstanceType<typeof SpaceDocumentPanel>>()
const title = ref('')
const requestId = ref('')
const saving = ref(false)
const targetSpace = ref(0)
const targetParent = ref<number>()
const moveSpaces = ref<Array<{ id: number; name: string }>>([])
const destinationLoading = ref(false)
const destinationTree = ref<KbTree>()
const {
  aclMode,
  originalMode,
  inheritedFrom,
  aclEntries,
  revokePublicLinks,
  hasPublicSnapshot,
  retainVisitor,
  loadNodeAcl,
  loadDefaultAcl,
  saveSpaceDefaultAcl,
  saveNodeAcl
} = useKbNodeAcl()
const canManageDraft = ref(false)
const editorTitle = computed(
  () =>
    ({
      create: '新建文件夹',
      rename: '重命名',
      move: '移动',
      acl: '内容权限',
      defaultAcl: '内容协作'
    })[editor.value]
)

const currentNodeId = computed(
  () => openDocId.value ?? (Number(route.params.nodeId ?? route.params.folderId) || undefined)
)
const selectedFolder = computed(() =>
  items.value.find((node) => node.type === 'FOLDER' && node.id === Number(route.params.folderId))
)
const itemById = computed(() => new Map(items.value.map((node) => [node.id, node])))
function ancestorPath(id?: number) {
  const path: KbNode[] = []
  const visited = new Set<number>()
  let node = id == null ? undefined : itemById.value.get(id)
  while (node && !visited.has(node.id)) {
    path.unshift(node)
    visited.add(node.id)
    node = node.parentId == null ? undefined : itemById.value.get(node.parentId)
  }
  return path
}
function favoriteLocation(node: KbNode) {
  return (
    ancestorPath(node.parentId ?? undefined)
      .map((item) => item.title)
      .join(' / ') || '库根目录'
  )
}
const expandedKeys = computed(() => [...expandedNodeIds.value])
const treeBranchIds = computed(() => [
  ...new Set(items.value.flatMap((item) => (item.parentId == null ? [] : [item.parentId])))
])
function toggleDirectoryTree() {
  const tree = treeRef.value
  if (!tree) return
  if (expandedNodeIds.value.size) {
    for (const id of treeBranchIds.value) tree.getNode(id)?.collapse()
    expandedNodeIds.value.clear()
    if (treeScroll.value) treeScroll.value.scrollTop = 0
  } else {
    for (const id of treeBranchIds.value) tree.getNode(id)?.expand()
    expandedNodeIds.value = new Set(treeBranchIds.value)
  }
}

function setTreeExpanded(id: number, expanded: boolean) {
  if (expanded) expandedNodeIds.value.add(id)
  else expandedNodeIds.value.delete(id)
}
function revealTreePath(id?: number) {
  for (const node of ancestorPath(id).slice(0, -1)) setTreeExpanded(node.id, true)
}
const activeFolderPath = computed(() => ancestorPath(selectedFolder.value?.id))

async function locateDocument(id: number) {
  sidebarCollapsed.value = false
  treeFilter.value = ''
  await nextTick()
  const tree = treeRef.value
  if (!tree) return
  revealTreePath(id)
  tree.setCurrentKey(id, true)
  await nextTick()
  tree.$el.querySelector(`[data-key="${id}"]`)?.scrollIntoView({ block: 'nearest' })
}
const visibleChildren = computed(() =>
  items.value.filter((node) => (node.parentId ?? null) === (selectedFolder.value?.id ?? null))
)
const homeNodes = computed(() =>
  homeTab.value === 'favorite' ? favoriteNodes.value : visibleChildren.value
)
function folderUrl(id: number) {
  return '/kb/space/' + props.space.id + '/folder/' + id
}
function selectNode(node: KbNode) {
  if (node.type === 'FOLDER') {
    openDocId.value = undefined
    return router.push(folderUrl(node.id))
  }
  if (checkPermi(['kb:document:query'])) return openDocument(node.id)
}

type TreeItem = KbNode & { children: TreeItem[] }
const treeItems = computed(() => {
  const byId = new Map<number, TreeItem>(
    items.value.map((node) => [node.id, { ...node, children: [] }])
  )
  const roots: TreeItem[] = []
  for (const node of byId.values()) {
    if (node.parentId == null) roots.push(node)
    else byId.get(node.parentId)?.children.push(node)
  }
  return roots
})

const destinationOptions = computed(() => {
  const byId = new Map(destinationTree.value?.nodes.map((node) => [node.id, node]))
  return (destinationTree.value?.nodes ?? [])
    .filter(
      (node) => node.actions.includes('MOVE') && (node.type === 'FOLDER' || node.draft === false)
    )
    .flatMap((node) => {
      const names = [node.title]
      const path = new Set([node.id])
      let parent = node.parentId
      while (parent != null && !path.has(parent)) {
        const ancestor = byId.get(parent)
        if (!ancestor) break
        names.unshift(ancestor.title)
        path.add(parent)
        parent = ancestor.parentId
      }
      if (targetSpace.value === props.space.id && selected.value && path.has(selected.value.id))
        return []
      return [{ id: node.id, label: names.join(' / ') }]
    })
})

type Command =
  | 'open'
  | 'folder'
  | 'document'
  | 'upload'
  | 'import'
  | 'edit'
  | 'rename'
  | 'move'
  | 'acl'
  | 'recycle'
/** 表格操作列直接铺图标按钮：每个命令对应一个 Element Plus 图标，中文名走 tooltip。 */
const actionIcons: Record<Command, string> = {
  open: 'ep:view',
  folder: 'ep:folder-add',
  document: 'ep:document-add',
  upload: 'ep:upload',
  import: 'ep:upload-filled',
  edit: 'ep:edit',
  rename: 'ep:edit-pen',
  move: 'ep:rank',
  acl: 'ep:setting',
  recycle: 'ep:delete'
}
const contextMenu = ref<DropdownInstance>()
const contextNode = ref<KbNode>()
const contextPoint = ref({ x: 0, y: 0 })
const contextAnchor = {
  getBoundingClientRect: () => new DOMRect(contextPoint.value.x, contextPoint.value.y, 0, 0)
}
const contextActions = computed(() => nodeActions(contextNode.value))

function nodeActions(node?: KbNode) {
  const actions: { command: Command; label: string }[] = []
  if (!node) return actions
  const permitted = (action: KbAction, permission: string) =>
    node.actions.includes(action) && checkPermi([permission])
  if (node.type === 'DOCUMENT' && permitted('VIEW', 'kb:document:query')) {
    actions.push({ command: 'open', label: '打开' })
  }
  if (node.type === 'FOLDER' && permitted('UPLOAD', 'kb:node:update'))
    actions.push({ command: 'folder', label: '新建子文件夹' })
  if (node.type === 'FOLDER' && permitted('UPLOAD', 'kb:document:update')) {
    actions.push(
      { command: 'document', label: '新建文档' },
      { command: 'upload', label: '上传文件' },
      { command: 'import', label: '批量导入到这里' }
    )
  }
  if (
    node.type === 'DOCUMENT' &&
    node.draft === false &&
    permitted('UPLOAD', 'kb:document:update')
  ) {
    actions.push(
      { command: 'document', label: '新建子文档' },
      { command: 'upload', label: '上传子文件' }
    )
  }
  if (node.type === 'DOCUMENT' && permitted('EDIT', 'kb:document:update'))
    actions.push({ command: 'edit', label: '编辑或替换文件' })
  if (permitted('EDIT', node.type === 'FOLDER' ? 'kb:node:update' : 'kb:document:update'))
    actions.push({ command: 'rename', label: '重命名' })
  if (permitted('MOVE', 'kb:node:update')) actions.push({ command: 'move', label: '移动' })
  if (permitted('GRANT', 'kb:node:grant')) actions.push({ command: 'acl', label: '内容权限' })
  if (permitted('DELETE', 'kb:node:update'))
    actions.push({ command: 'recycle', label: '移入回收站' })
  return actions
}

async function showContext(event: MouseEvent | KeyboardEvent, node: KbNode) {
  if (!nodeActions(node).length) return
  contextMenu.value?.handleClose()
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  contextNode.value = node
  contextPoint.value =
    event instanceof MouseEvent && event.button === 2
      ? { x: event.clientX, y: event.clientY }
      : { x: bounds.left + 16, y: bounds.bottom }
  await nextTick()
  contextMenu.value?.handleOpen()
  if (event instanceof KeyboardEvent) {
    await nextTick()
    document.querySelector<HTMLElement>('.kb-node-actions [role="menuitem"]')?.focus()
  }
}

function handleShortcut(event: KeyboardEvent, node: KbNode) {
  if (event.target !== event.currentTarget) return
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault()
    return showContext(event, node)
  }
  const command =
    event.key === 'F2'
      ? node.type === 'FOLDER'
        ? 'rename'
        : 'edit'
      : event.key === 'Delete'
        ? 'recycle'
        : event.key === 'Enter'
          ? 'open'
          : undefined
  if (!command || !nodeActions(node).some((action) => action.command === command)) return
  event.preventDefault()
  contextNode.value = node
  return runAction(command)
}

/** 表格行内图标按钮直接执行，和右键菜单共用同一套命令与权限判断。 */
function runRowAction(node: KbNode, command: Command) {
  contextNode.value = node
  return runAction(command)
}

function runAction(command: Command) {
  const node = contextNode.value
  if (!node || !nodeActions(node).some((action) => action.command === command)) return
  switch (command) {
    case 'open':
      return openDocument(node.id)
    case 'folder':
      return openTitle(node)
    case 'document':
      return documentPanel.value?.openCreate(node.id, node.actions)
    case 'upload':
      return documentPanel.value?.openCreate(node.id, node.actions, 'FILE')
    case 'import':
      return batchImport.value?.open(node.id)
    case 'edit':
      return documentPanel.value?.editDocument(node.id)
    case 'rename':
      return openTitle(node, true)
    case 'move':
      return openMove(node)
    case 'acl':
      return openAcl(node)
    case 'recycle':
      return remove(node)
  }
}

// el-tree 传入的是自身 Node 类型，data 为 TreeNodeData；这里放宽为 any，使用处按 TreeItem 取值。
type DragNode = { data: any }
function allowDrag(node: DragNode) {
  return checkPermi(['kb:node:update']) && node.data.actions.includes('MOVE')
}
function allowDrop(source: DragNode, destination: DragNode, position: string) {
  if (!allowDrag(source) || source.data.id === destination.data.id) return false
  if (position === 'prev' || position === 'next' || position === 'before' || position === 'after') {
    if (source.data.parentId !== destination.data.parentId) return false
    const parent = itemById.value.get(source.data.parentId)
    return (parent?.actions ?? rootActions.value).includes('MOVE')
  }
  if (position !== 'inner' || !destination.data.actions.includes('MOVE')) return false
  if (destination.data.draft || source.data.parentId === destination.data.id) return false
  const lookup = new Map(items.value.map((node) => [node.id, node]))
  const visited = new Set<number>()
  let target: KbNode | undefined = destination.data
  while (target) {
    if (target.id === source.data.id || visited.has(target.id)) return false
    visited.add(target.id)
    target = target.parentId == null ? undefined : lookup.get(target.parentId)
  }
  return true
}
let draggingTreeNode: DragNode | undefined
let hoverTreeNodeId: number | undefined
let expandTimer: number | undefined

function clearTreeHover() {
  window.clearTimeout(expandTimer)
  expandTimer = undefined
  hoverTreeNodeId = undefined
}

function startTreeDrag(node: DragNode) {
  draggingTreeNode = node
}

function endTreeDrag() {
  draggingTreeNode = undefined
  clearTreeHover()
}

function leaveTreeRow(event: DragEvent) {
  const row = event.currentTarget as HTMLElement
  if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return
  clearTreeHover()
}

function scheduleTreeExpand(event: DragEvent, target: TreeItem) {
  const row = (event.currentTarget as HTMLElement).closest('.el-tree-node__content')
  const bounds = row?.getBoundingClientRect()
  const node = treeRef.value?.getNode(target.id)
  const inner =
    bounds &&
    event.clientY > bounds.top + bounds.height / 4 &&
    event.clientY < bounds.bottom - bounds.height / 4
  if (
    !inner ||
    !draggingTreeNode ||
    !target.children.length ||
    node?.expanded ||
    !allowDrop(draggingTreeNode, { data: target }, 'inner')
  ) {
    clearTreeHover()
    return
  }
  if (hoverTreeNodeId === target.id) return
  clearTreeHover()
  hoverTreeNodeId = target.id
  expandTimer = window.setTimeout(() => {
    setTreeExpanded(target.id, true)
    node?.expand()
  }, 650)
}

onBeforeUnmount(endTreeDrag)

async function dropNode(source: DragNode, destination: DragNode, position: string) {
  const scrollTop = treeScroll.value?.scrollTop ?? 0
  try {
    if (!allowDrop(source, destination, position)) return
    if (position === 'before' || position === 'after') {
      await api.reorder(source.data.id, {
        revision: source.data.revision,
        anchorId: destination.data.id,
        before: position === 'before'
      })
      message.success('已调整顺序')
      return
    }
    const moved = await moveWithPreview(
      source.data,
      {
        revision: source.data.revision,
        spaceId: props.space.id,
        parentId: destination.data.id
      },
      destination.data.title
    )
    if (!moved) return
    setTreeExpanded(destination.data.id, true)
    message.success('已移动')
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') throw error
  } finally {
    await refresh()
    await nextTick()
    if (treeScroll.value) treeScroll.value.scrollTop = scrollTop
  }
}
async function refresh() {
  const spaceId = props.space.id
  loading.value = true
  try {
    const result = await api.getTree(spaceId)
    if (props.space.id === spaceId) {
      rootActions.value = result.rootActions
      const wasEmpty = !items.value.length
      items.value = result.nodes
      if (wasEmpty) revealTreePath(currentNodeId.value)
      await nextTick()
      for (const id of expandedNodeIds.value) treeRef.value?.getNode(id)?.expand()
    }
  } finally {
    loading.value = false
  }
}

function openTitle(node?: KbNode, rename = false) {
  selected.value = node
  editor.value = rename ? 'rename' : 'create'
  title.value = rename ? (node?.title ?? '') : ''
  requestId.value = crypto.randomUUID()
  editorVisible.value = true
}

async function remove(node: KbNode) {
  const impact = await api.getRecycleImpact(node.id, node.revision)
  const childFolders = impact.folders - Number(node.type === 'FOLDER')
  const childDocuments = impact.documents - Number(node.type === 'DOCUMENT')
  const summary =
    childFolders || childDocuments
      ? `包含 ${childFolders} 个子文件夹和 ${childDocuments} 份子文档或文件。`
      : ''
  await message.confirm(`将「${node.title}」移入回收站？${summary}`)
  await api.recycle(node.id, node.revision, impact.folders + impact.documents)
  const canRestore =
    node.parentId == null
      ? rootActions.value.includes('UPLOAD')
      : items.value.some(
          (parent) => parent.id === node.parentId && parent.actions.includes('UPLOAD')
        )
  if (canRestore) {
    const notice = ElMessage.success({
      duration: 6000,
      message: h('span', [
        '已移入回收站 ',
        h(
          ElButton,
          {
            link: true,
            type: 'primary',
            onClick: async () => {
              notice.close()
              await api.restoreRecycled(node.id, node.spaceId, node.revision + 1, node.parentId)
              message.success('已恢复')
              if (node.spaceId === props.space.id) await refresh()
            }
          },
          () => '撤销'
        )
      ])
    })
  } else {
    message.success('已移入回收站')
  }
  if (currentNodeId.value === node.id) await goHome()
  await refresh()
}

async function loadDestinations() {
  const id = targetSpace.value
  destinationTree.value = undefined
  destinationLoading.value = true
  targetParent.value = undefined
  try {
    const result = await api.getTree(id)
    if (id === targetSpace.value) destinationTree.value = result
  } finally {
    destinationLoading.value = false
  }
}

async function openMove(node: KbNode) {
  selected.value = node
  editor.value = 'move'
  moveSpaces.value = await api.getMoveSpaces(node.id)
  targetSpace.value = node.spaceId
  editorVisible.value = true
  await loadDestinations()
}

async function openAcl(node: KbNode, manageDraft = false) {
  await loadNodeAcl(node.id)
  selected.value = node
  editor.value = 'acl'
  canManageDraft.value = manageDraft
  editorVisible.value = true
}

async function openDefaultAcl() {
  await loadDefaultAcl(props.space.id)
  editor.value = 'defaultAcl'
  editorVisible.value = true
}

async function submit() {
  if (saving.value) return
  const node = selected.value
  if ((editor.value === 'create' || editor.value === 'rename') && !title.value.trim()) {
    message.warning('请填写名称')
    return
  }
  if (editor.value === 'move' && targetParent.value === undefined) {
    message.warning('请选择目标位置')
    return
  }
  if (
    (editor.value === 'defaultAcl' || editor.value === 'acl') &&
    aclMode.value === 'EXPLICIT' &&
    aclEntries.value.some((entry) => !entry.subjectId || !entry.actions.length)
  ) {
    message.warning('请选择有效的授权主体和操作权限')
    return
  }
  saving.value = true
  try {
    if (editor.value === 'create') {
      await api.createFolder({
        spaceId: props.space.id,
        parentId: node?.id ?? null,
        title: title.value,
        requestId: requestId.value
      })
    } else if (editor.value === 'rename' && node) {
      if (node.type === 'DOCUMENT') await renameDocument(node.id, node.revision, title.value)
      else await api.rename(node.id, node.revision, title.value)
    } else if (editor.value === 'move' && node) {
      const destination = moveSpaces.value.find((item) => item.id === targetSpace.value)?.name
      const path = destinationOptions.value.find((item) => item.id === targetParent.value)?.label
      const moved = await moveWithPreview(
        node,
        {
          revision: node.revision,
          spaceId: targetSpace.value,
          parentId: targetParent.value || null
        },
        [destination, path || '根目录'].filter(Boolean).join(' / ')
      )
      if (!moved) return
    } else if (editor.value === 'defaultAcl') {
      const saved = await saveSpaceDefaultAcl(props.space.id, props.space.revision)
      if (saved === undefined) return
      if (!saved) {
        editorVisible.value = false
        return
      }
      emit('refreshSpace')
    } else if (editor.value === 'acl' && node) {
      const saved = await saveNodeAcl(node, props.space.canManage)
      if (saved === undefined) return
      if (!saved) {
        editorVisible.value = false
        return
      }
    }
    editorVisible.value = false
    await refresh()
    message.success(
      editor.value === 'rename' && node?.type === 'DOCUMENT' ? '标题已保存到草稿' : '已保存'
    )
  } finally {
    saving.value = false
  }
}

function openDocument(id: number, keyword?: string) {
  if (route.params.nodeId && Number(route.params.nodeId) !== id)
    return router.push('/kb/node/' + id)
  openDocId.value = id
  void nextTick(() => documentInline.value?.openDocument(id, keyword))
}

watch(
  () => props.space.id,
  () => {
    expandedNodeIds.value.clear()
    items.value = []
    void refresh()
  },
  { immediate: true }
)
watch(
  [() => route.params.folderId, () => route.query.searchFolder],
  ([, folder]) => {
    closeSpaceSearch()
    const id = Number(folder)
    searchFolderId.value = Number.isSafeInteger(id) && id > 0 ? id : 0
    openDocId.value = undefined
  },
  { immediate: true }
)
watch(
  [() => route.params.nodeId, () => route.query.match],
  ([value, keyword]) => {
    if (value) openDocument(Number(value), typeof keyword === 'string' ? keyword : undefined)
    else openDocId.value = undefined
  },
  { immediate: true }
)
watch(currentNodeId, (value) => {
  revealTreePath(value)
  void nextTick(() => treeRef.value?.setCurrentKey(value ?? null, false))
})
function openNumberRules() {
  documentPanel.value?.openNumberRules()
}

type ToolCommand =
  | 'number-rules'
  | 'attributes'
  | 'review-rules'
  | 'review-workbench'
  | 'rebuild-search'
  | 'export'
  | 'archive'
  | 'recycle'
interface ToolAction {
  command: ToolCommand
  label: string
  divided?: boolean
}

const canUseRecycle = computed(() => checkPermi(['kb:operation:recycle', 'kb:node:update']))
const rebuildingSearch = ref(false)
const canRebuildSearch = computed(
  () =>
    props.space.fullTextEnabled !== false &&
    props.space.canManage &&
    checkPermi(['kb:operation:archive'])
)

async function rebuildSearch() {
  if (rebuildingSearch.value || !canRebuildSearch.value) return
  const { id, name } = props.space
  await message.confirm('重新索引「' + name + '」中已发布的文档，其他库不受影响。是否继续？')
  if (rebuildingSearch.value || props.space.id !== id || !canRebuildSearch.value) return
  rebuildingSearch.value = true
  try {
    const count = await reindex(id)
    message.success(
      count ? '已提交 ' + count + ' 篇文档，后台将重新索引' : '当前知识库没有已发布文档'
    )
  } finally {
    rebuildingSearch.value = false
  }
}

const canExport = computed(
  () =>
    props.space.canManage &&
    props.space.actions.includes('ARCHIVE') &&
    checkPermi(['kb:operation:archive'])
)

/** 顶部「更多」：属性/审阅工具、导出、运维动作，按权限与库动作拼装。 */
const toolActions = computed<ToolAction[]>(() => {
  const tools: ToolAction[] = []
  if (props.space.canManage && checkPermi(['kb:space:update']))
    tools.push({ command: 'number-rules', label: '编号规则' })
  if (props.space.canManage && checkPermi(['kb:attribute:manage']))
    tools.push({ command: 'attributes', label: '属性与标签' })
  if (props.space.canManage && checkPermi(['kb:review:manage']))
    tools.push({ command: 'review-rules', label: '审阅规则' })
  if (checkPermi(['kb:review:query']))
    tools.push({ command: 'review-workbench', label: '审阅工作台' })
  if (canExport.value) tools.push({ command: 'export', label: '导出整库（ZIP）' })

  const operations: ToolAction[] = []
  if (canRebuildSearch.value) {
    operations.push({
      command: 'rebuild-search',
      label: rebuildingSearch.value ? '正在重建搜索索引…' : '重建当前库索引'
    })
  }
  if (
    props.space.canManage &&
    props.space.actions.includes('ARCHIVE') &&
    checkPermi(['kb:operation:archive'])
  )
    operations.push({ command: 'archive', label: '导入归档 ZIP' })
  // 运维分组前补一条分隔线，和属性/导出入口区分开。
  const firstOperation = operations[0]
  if (tools.length && firstOperation) firstOperation.divided = true
  return [...tools, ...operations]
})

function runTool(command: ToolCommand) {
  if (command === 'rebuild-search') return rebuildSearch()
  if (command === 'number-rules') return openNumberRules()
  if (command === 'attributes') return metadataSettings.value?.openDefinitions()
  if (command === 'review-rules') return metadataSettings.value?.openRules()
  if (command === 'review-workbench') return metadataSettings.value?.openWorkbench()
  if (command === 'export') {
    openExport()
    return
  }
  if (command === 'archive') return operations.value?.openArchive()
  if (command === 'recycle') return router.push('/kb/recycle/' + props.space.id)
}

function openExport(folder?: KbNode) {
  if (exporting.value) return
  exportTarget.value = folder
  exportFormat.value = 'ARCHIVE'
  exportHistory.value = false
  exportOpen.value = true
}

async function exportSpace() {
  if (exporting.value) {
    message.warning('正在导出，请稍候')
    return
  }
  exporting.value = true
  try {
    const format = exportFormat.value
    const blob = await fetchArchiveZip(props.space.id, {
      nodeId: exportTarget.value?.id,
      history: format === 'ARCHIVE' && exportHistory.value,
      format
    })
    const suffix = format === 'ARCHIVE' ? '-知识库归档.zip' : '-文件.zip'
    downloadBlob(blob, safeFileName(exportTarget.value?.title ?? props.space.name) + suffix)
    exportOpen.value = false
    message.success('已开始下载')
  } catch (error) {
    message.error(error instanceof Error ? error.message : '导出失败，请稍后重试')
  } finally {
    exporting.value = false
  }
}

function exportFolder(node: KbNode) {
  openExport(node)
}

defineExpose({ openDefaultAcl, openDocument })
</script>

<template>
  <div
    v-loading="loading"
    :class="{
      'mt-16px': !workspace,
      'kb-workspace-with-sidebar': workspace && !sidebarCollapsed,
      grid: workspace,
      'items-start': workspace,
      'md:grid-cols-[var(--kb-sidebar-width)_10px_minmax(0,1fr)]': workspace && !sidebarCollapsed,
      'md:grid-cols-[minmax(0,1fr)]': workspace && sidebarCollapsed
    }"
    :style="workspace ? { '--kb-sidebar-width': `${sidebarWidth}px` } : undefined"
  >
    <div v-show="!sidebarCollapsed" class="kb-sidebar flex min-h-0 min-w-0 flex-col md:pr-12px">
      <div
        class="flex shrink-0 items-center rounded hover:bg-[var(--el-fill-color-light)]"
        :class="{ 'bg-[var(--el-fill-color-light)] text-[var(--el-color-primary)]': isHome }"
      >
        <button
          type="button"
          class="flex h-40px flex-1 cursor-pointer items-center gap-6px border-0 bg-transparent px-8px text-inherit"
          :aria-current="isHome ? 'page' : undefined"
          @click="goHome"
        >
          <Icon icon="ep:home-filled" />主页
        </button>
        <el-button size="small" :disabled="!treeBranchIds.length" @click="toggleDirectoryTree">
          {{ expandedNodeIds.size ? '折叠' : '展开' }}
        </el-button>
        <el-button
          link
          class="mr-8px"
          aria-label="收起目录"
          title="收起目录"
          @click="sidebarCollapsed = true"
        >
          <Icon icon="ep:fold" />
        </el-button>
      </div>
      <div class="flex h-40px shrink-0 items-center gap-8px px-8px">
        <span class="shrink-0 font-600">目录</span>
        <el-input
          v-model="treeFilter"
          class="min-w-0 flex-1"
          size="small"
          clearable
          aria-label="筛选目录或文档名称"
          placeholder="筛选目录或文档名称"
          maxlength="160"
        />
        <div class="flex shrink-0 items-center">
          <el-dropdown
            v-if="rootActions.includes('UPLOAD') && canCreate"
            trigger="click"
            @command="createAtRoot"
          >
            <el-button link aria-label="在知识库根目录新建" title="在知识库根目录新建">
              <Icon icon="ep:plus" />
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="canCreateFolder" command="folder"
                  >新建文件夹</el-dropdown-item
                >
                <el-dropdown-item v-if="canCreateDocument" command="document"
                  >新建文档</el-dropdown-item
                >
                <el-dropdown-item v-if="canCreateDocument" command="upload"
                  >上传文件</el-dropdown-item
                >
                <el-dropdown-item v-if="canCreateDocument" command="import"
                  >批量导入</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>
      <div ref="treeScroll" class="kb-tree-scroll min-h-0 flex-auto">
        <el-tree
          ref="treeRef"
          class="kb-sidebar-tree py-4px"
          :indent="12"
          :data="treeItems"
          :filter-node-method="filterNode"
          node-key="id"
          :props="{ label: 'title', children: 'children' }"
          empty-text="当前没有可访问的内容"
          highlight-current
          :expand-on-click-node="false"
          :current-node-key="currentNodeId"
          :default-expanded-keys="expandedKeys"
          :auto-expand-parent="false"
          @node-expand="(node) => setTreeExpanded(node.id, true)"
          @node-collapse="(node) => setTreeExpanded(node.id, false)"
          @node-click="selectNode"
          :draggable="checkPermi(['kb:node:update'])"
          :allow-drag="allowDrag"
          :allow-drop="allowDrop"
          @node-drag-start="startTreeDrag"
          @node-drag-end="endTreeDrag"
          @node-drop="dropNode"
        >
          <template #default="{ data }">
            <div
              class="kb-tree-node relative flex w-full min-w-0 items-center gap-4px"
              tabindex="0"
              @contextmenu.prevent.stop="showContext($event, data)"
              @keydown="handleShortcut($event, data)"
              @dragover="scheduleTreeExpand($event, data)"
              @dragleave="leaveTreeRow"
            >
              <Icon
                :icon="data.type === 'FOLDER' ? 'ep:folder' : 'ep:document'"
                class="shrink-0 text-16px text-[var(--el-text-color-secondary)]"
              />
              <span v-tree-title class="kb-tree-title min-w-0 flex-1" :title="data.title">
                <span class="kb-tree-title-text">{{ data.title }}</span>
              </span>
              <el-button
                v-if="nodeActions(data).length"
                class="kb-node-more"
                link
                aria-label="更多操作"
                @click.stop="showContext($event, data)"
                ><Icon icon="ep:more-filled"
              /></el-button>
            </div>
          </template>
        </el-tree>
      </div>
      <div
        v-if="canFavoriteNodes || canUseRecycle"
        class="flex shrink-0 flex-wrap items-center border-0 border-t border-solid border-[var(--el-border-color-lighter)] py-8px"
      >
        <el-button v-if="canFavoriteNodes" link class="px-8px" @click="showFavoriteNodes">
          <Icon icon="ep:star" class="mr-6px" />我的关注
        </el-button>
        <el-button v-if="canUseRecycle" link class="px-8px" @click="runTool('recycle')">
          <Icon icon="ep:delete" class="mr-6px" />回收站
        </el-button>
      </div>
    </div>
    <div
      v-if="workspace && !sidebarCollapsed"
      class="hidden cursor-col-resize touch-none self-stretch border-0 border-l border-solid border-[var(--el-border-color-lighter)] hover:border-[var(--el-color-primary)] md:block"
      role="separator"
      aria-orientation="vertical"
      aria-label="调整目录宽度"
      title="拖动调整目录宽度，双击恢复默认"
      @pointerdown="startResize"
      @pointermove="moveResize"
      @pointerup="stopResize"
      @pointercancel="stopResize"
      @lostpointercapture="stopResize"
      @dblclick="resetSidebarWidth"
    ></div>

    <section v-if="workspace" class="min-w-0" :class="{ 'pointer-events-none': sidebarDrag }">
      <el-button v-if="sidebarCollapsed" link class="mb-8px" @click="sidebarCollapsed = false">
        <Icon icon="ep:expand" />显示目录
      </el-button>
      <div
        v-if="isHome || (!openDocId && selectedFolder)"
        class="mb-8px flex flex-wrap items-center gap-8px"
      >
        <div v-if="isHome" class="flex min-w-0 flex-1 items-center gap-8px">
          <el-button link aria-label="返回全部知识库" @click="router.push('/kb/space')">
            <Icon icon="ep:arrow-left" />
          </el-button>
          <h2 class="m-0 truncate text-20px font-600" :title="space.name">{{ space.name }}</h2>
        </div>
        <el-breadcrumb
          v-if="!isHome"
          :separator-icon="ArrowRight"
          class="kb-breadcrumb min-w-0 flex-1"
        >
          <el-breadcrumb-item
            ><el-button link @click="goHome">{{ space.name }}</el-button></el-breadcrumb-item
          >
          <el-breadcrumb-item v-for="folder in activeFolderPath" :key="folder.id">
            <el-button link @click="selectNode(folder)">{{ folder.title }}</el-button>
          </el-breadcrumb-item>
        </el-breadcrumb>
        <PersonalActions
          v-if="isHome && space.actions.includes('VIEW')"
          v-hasPermi="['kb:document:query']"
          target="SPACE"
          :id="space.id"
          follow
          @favorite-change="(id, selected) => emit('favoriteSpaceChange', id, selected)"
        />
        <el-dropdown v-if="isHome && toolActions.length" trigger="click" @command="runTool">
          <el-button size="small">更多<Icon icon="ep:arrow-down" class="ml-4px" /></el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item
                v-for="item in toolActions"
                :key="item.command"
                :command="item.command"
                :divided="item.divided"
                >{{ item.label }}</el-dropdown-item
              >
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
      <div v-if="!openDocId && selectedFolder" class="mb-12px flex items-center gap-8px">
        <h2 class="m-0 min-w-0 flex-1 truncate text-20px" :title="selectedFolder.title">{{
          selectedFolder.title
        }}</h2>
        <PersonalActions
          v-hasPermi="['kb:document:query']"
          target="NODE"
          :id="selectedFolder.id"
          :known-favorite="favoritesReady ? favoriteIds.has(selectedFolder.id) : undefined"
          follow
          @favorite-change="updateFavoriteNode"
        />
        <el-button
          v-if="nodeActions(selectedFolder).length"
          size="small"
          @click="showContext($event, selectedFolder)"
        >
          更多<Icon icon="ep:arrow-down" class="ml-4px" />
        </el-button>
      </div>
      <form
        v-if="isHome && canSearchSpace"
        class="mb-10px flex flex-wrap items-center gap-8px"
        @submit.prevent="searchInSpace"
      >
        <el-input
          v-model="spaceKeyword"
          class="!w-360px max-w-full"
          :placeholder="
            space.fullTextEnabled === false
              ? '搜索标题、文件名或编号'
              : '搜索标题、文件名、正文或编号'
          "
          aria-label="库内搜索关键词"
          maxlength="160"
          clearable
          @clear="closeSpaceSearch"
        />
        <el-select
          v-model="searchFolderId"
          class="!w-240px max-w-full"
          aria-label="搜索范围"
          filterable
          @change="spaceSearchOpen && searchInSpace()"
        >
          <el-option :value="0" label="整个知识库" />
          <el-option
            v-for="folder in searchFolderOptions"
            :key="folder.id"
            :value="folder.id"
            :label="folder.label"
          />
        </el-select>
        <el-button native-type="submit" type="primary">搜索</el-button>
        <el-button v-if="spaceSearchOpen" @click="closeSpaceSearch">退出搜索</el-button>
      </form>
      <p
        v-if="isHome && space.description"
        class="mb-8px mt-0 max-w-720px rounded bg-[var(--el-fill-color-lighter)] px-12px py-8px text-[var(--el-text-color-secondary)]"
      >
        {{ space.description }}
      </p>
      <SpaceSearch
        v-if="spaceSearchOpen"
        v-show="isHome"
        :key="searchSubmission"
        :spaces="[space]"
        :space-id="space.id"
        :folder-id="submittedFolderId"
        :initial-keyword="submittedSpaceKeyword"
        :empty-text="
          submittedFolderId
            ? '当前目录及子目录没有可访问的匹配文档'
            : '本知识库没有可访问的匹配文档'
        "
        :document-location="searchResultLocation"
        external-keyword
        fixed-space
        @open-document="openSpaceSearchResult"
      >
        <template v-if="submittedFolderId" #empty>
          <el-empty description="当前目录及子目录没有可访问的匹配文档">
            <el-button @click="searchAcrossSpace">搜索整个知识库</el-button>
          </el-empty>
        </template>
      </SpaceSearch>
      <div
        v-if="
          !spaceSearchOpen &&
          !openDocId &&
          selectedFolder &&
          (selectedFolder.actions.includes('UPLOAD') || canExport)
        "
        class="mb-10px flex flex-wrap gap-8px"
      >
        <template v-if="selectedFolder.actions.includes('UPLOAD')">
          <el-button v-hasPermi="['kb:node:update']" @click="openTitle(selectedFolder)"
            >新建子文件夹</el-button
          >
          <el-button
            v-hasPermi="['kb:document:update']"
            @click="documentPanel?.openCreate(selectedFolder.id, selectedFolder.actions)"
            >新建文档</el-button
          >
          <el-button
            v-hasPermi="['kb:document:update']"
            @click="documentPanel?.openCreate(selectedFolder.id, selectedFolder.actions, 'FILE')"
            >上传文件</el-button
          >
          <el-button
            v-hasPermi="['kb:document:update']"
            @click="batchImport?.open(selectedFolder.id)"
          >
            批量导入
          </el-button>
          <el-button v-if="canExport" @click="operations?.openArchive(selectedFolder.id)">
            导入归档 ZIP
          </el-button>
        </template>
        <el-button v-if="canExport" :loading="exporting" @click="exportFolder(selectedFolder)"
          >导出此目录（ZIP）</el-button
        >
      </div>
      <el-tabs v-if="isHome && !spaceSearchOpen" v-model="homeTab">
        <el-tab-pane label="全部文档" name="all" />
        <el-tab-pane v-if="checkPermi(['kb:document:query'])" label="我的关注" name="favorite" />
      </el-tabs>
      <div v-if="isHome && !spaceSearchOpen" v-loading="homeTab === 'favorite' && favoritesLoading">
        <el-table
          v-if="homeNodes.length"
          :data="homeNodes"
          :show-header="false"
          @row-click="selectNode"
        >
          <el-table-column min-width="240">
            <template #default="{ row }">
              <el-button link class="!max-w-full" @click.stop="selectNode(row)">
                <Icon :icon="row.type === 'FOLDER' ? 'ep:folder' : 'ep:document'" class="mr-8px" />
                <span class="truncate" :title="row.title">{{ row.title }}</span>
              </el-button>
            </template>
          </el-table-column>
          <el-table-column v-if="homeTab === 'favorite'" min-width="150">
            <template #default="{ row }">{{ favoriteLocation(row) }}</template>
          </el-table-column>
          <el-table-column v-if="canFavoriteNodes" width="52" align="center">
            <template #default="{ row }">
              <KbNodeFavoriteButton
                v-if="canFavoriteNodes"
                :selected="favoriteIds.has(row.id)"
                :pending="favoritePending.has(row.id)"
                :disabled="favoritesLoading || favoritePending.has(row.id)"
                @toggle="toggleFavoriteNode(row.id)"
              />
            </template>
          </el-table-column>
          <el-table-column width="100" align="right">
            <template #default="{ row }">{{ row.type === 'FOLDER' ? '文件夹' : '文档' }}</template>
          </el-table-column>
        </el-table>
        <el-empty
          v-else
          :description="homeTab === 'favorite' ? '暂无关注内容' : '暂无目录或文档'"
        />
      </div>
      <template
        v-else-if="!spaceSearchOpen && !openDocId && (!route.params.folderId || selectedFolder)"
      >
        <el-table v-if="visibleChildren.length" :data="visibleChildren">
          <el-table-column label="名称" min-width="175">
            <template #default="{ row }"
              ><el-button link type="primary" @click="selectNode(row)">{{
                row.title
              }}</el-button></template
            >
          </el-table-column>
          <el-table-column label="类型" width="95">
            <template #default="{ row }">{{ row.type === 'FOLDER' ? '文件夹' : '文档' }}</template>
          </el-table-column>
          <el-table-column v-if="canFavoriteNodes" label="关注" width="64" align="center">
            <template #default="{ row }">
              <KbNodeFavoriteButton
                v-if="canFavoriteNodes"
                :selected="favoriteIds.has(row.id)"
                :pending="favoritePending.has(row.id)"
                :disabled="favoritesLoading || favoritePending.has(row.id)"
                @toggle="toggleFavoriteNode(row.id)"
              />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="180">
            <template #default="{ row }">
              <template v-if="nodeActions(row).length">
                <div class="kb-row-actions">
                  <el-tooltip
                    v-for="action in nodeActions(row)"
                    :key="action.command"
                    :content="action.label"
                    placement="top"
                  >
                    <el-button
                      link
                      :aria-label="action.label"
                      @click.stop="runRowAction(row, action.command)"
                    >
                      <Icon :icon="actionIcons[action.command]" />
                    </el-button>
                  </el-tooltip>
                </div>
              </template>
              <span v-else class="text-12px text-[var(--el-text-color-secondary)]">—</span>
            </template>
          </el-table-column>
        </el-table>
        <div
          v-else
          class="flex flex-col items-center gap-12px py-56px text-[var(--el-text-color-secondary)]"
        >
          <Icon icon="ep:folder-opened" :size="42" />
          <span>此目录暂无内容</span>
          <div v-if="space.actions.includes('UPLOAD') && canCreate" class="flex gap-8px">
            <el-button
              v-if="canCreateFolder"
              v-hasPermi="['kb:node:update']"
              @click="openTitle(selectedFolder ?? undefined)"
              >新建文件夹</el-button
            >
            <el-button
              v-if="canCreateDocument"
              v-hasPermi="['kb:document:update']"
              type="primary"
              @click="
                documentPanel?.openCreate(
                  selectedFolder?.id ?? null,
                  selectedFolder?.actions ?? space.actions
                )
              "
              >新建文档</el-button
            >
          </div>
        </div>
      </template>
      <el-empty
        v-else-if="!spaceSearchOpen && !openDocId && !loading"
        description="文件夹不存在或不可访问"
      />
      <template v-if="openDocId">
        <el-button v-if="spaceSearchOpen" class="mb-8px" @click="openDocId = undefined">
          返回搜索结果
        </el-button>
        <SpaceDocumentPanel
          ref="documentInline"
          standalone
          :space-id="space.id"
          :nodes="items"
          :organizations="organizations"
          @collaborate="openAcl"
          @manage="runRowAction"
          @locate="locateDocument"
          @changed="refresh"
          :favorite-ids="favoritesReady ? favoriteIds : undefined"
          @favorite-change="updateFavoriteNode"
        />
      </template>
      <!-- 两个子组件只保留各自对话框，入口统一在上方「更多」。 -->
      <SpaceOperations ref="operations" :space="space" :nodes="items" @changed="refresh" />
      <SpaceMetadataSettings
        ref="metadataSettings"
        :space-id="space.id"
        :organizations="organizations"
        :nodes="items"
        :can-manage="space.canManage"
        @open-document="openDocument"
      />
    </section>
  </div>
  <el-dropdown
    ref="contextMenu"
    trigger="contextmenu"
    popper-class="kb-node-actions"
    virtual-triggering
    :virtual-ref="contextAnchor"
    @command="runAction"
  >
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item
          v-for="action in contextActions"
          :key="action.command"
          :command="action.command"
        >
          {{ action.label }}
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
  <SpaceDocumentPanel
    ref="documentPanel"
    :space-id="space.id"
    :nodes="items"
    :organizations="organizations"
    @changed="refresh"
    :favorite-ids="favoritesReady ? favoriteIds : undefined"
    @favorite-change="updateFavoriteNode"
  />
  <SpaceBatchImport
    ref="batchImport"
    :space-id="space.id"
    :nodes="items"
    :root-actions="rootActions"
    :can-import-folder="canCreateDocument && canCreateFolder"
    @changed="refresh"
  />
  <Dialog
    v-model="exportOpen"
    :title="exportTarget ? '导出目录（ZIP）' : '导出整库（ZIP）'"
    width="520px"
  >
    <p class="mb-10px text-13px text-[var(--el-text-color-secondary)]">
      将「{{ exportTarget?.title ?? space.name }}」打包为 ZIP 下载。
    </p>
    <el-radio-group v-model="exportFormat" class="mb-8px">
      <el-radio value="ARCHIVE">可恢复归档</el-radio>
      <el-radio value="FILES">可直接打开的文件</el-radio>
    </el-radio-group>
    <p class="mt-0 text-13px text-[var(--el-text-color-secondary)]">
      {{
        exportFormat === 'ARCHIVE'
          ? '保留目录、正文、附件和可映射的属性、标签。可通过「导入归档 ZIP」恢复。'
          : '保留目录和当前版本，附件按文件名导出，在线文档导出为 Markdown。'
      }}
    </p>
    <el-checkbox v-if="exportFormat === 'ARCHIVE'" v-model="exportHistory"
      >包含历史版本</el-checkbox
    >
    <template #footer>
      <el-button @click="exportOpen = false">取消</el-button>
      <el-button type="primary" :loading="exporting" @click="exportSpace">开始导出</el-button>
    </template>
  </Dialog>
  <Dialog v-model="editorVisible" :title="editorTitle" width="760px">
    <el-form label-width="110px">
      <el-form-item v-if="editor === 'create' || editor === 'rename'" label="名称">
        <el-input v-model="title" maxlength="255" />
      </el-form-item>
      <template v-if="editor === 'move'">
        <el-form-item label="目标库">
          <el-select v-model="targetSpace" class="!w-full" @change="loadDestinations">
            <el-option
              v-for="candidate in moveSpaces"
              :key="candidate.id"
              :label="candidate.name"
              :value="candidate.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="目标位置">
          <el-select v-model="targetParent" class="!w-full" :loading="destinationLoading">
            <el-option
              v-if="destinationTree?.rootActions.includes('MOVE')"
              label="根目录"
              :value="0"
            />
            <el-option
              v-for="item in destinationOptions"
              :key="item.id"
              :label="item.label"
              :value="item.id"
            />
          </el-select>
        </el-form-item>
      </template>
      <el-form-item v-if="editor === 'defaultAcl'" label="默认权限">
        <el-radio-group v-model="aclMode">
          <el-radio value="INHERIT">跟随库级授权</el-radio>
          <el-radio value="EXPLICIT">自定义默认权限</el-radio>
        </el-radio-group>
        <div
          v-if="aclMode === 'INHERIT' && originalMode === 'EXPLICIT'"
          class="text-[var(--el-color-warning)]"
        >
          保存后清除原来的默认权限，保留独立授权。
        </div>
      </el-form-item>
      <template v-if="editor === 'acl'">
        <el-form-item label="继承状态">
          <el-radio-group v-model="aclMode">
            <el-radio value="INHERIT">继承上级</el-radio>
            <el-radio value="EXPLICIT">独立权限</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="originalMode === 'INHERIT'" label="当前权限来源">
          {{ inheritedFrom ? items.find((item) => item.id === inheritedFrom)?.title : '根目录' }}
        </el-form-item>
      </template>
      <el-form-item
        v-if="(editor === 'defaultAcl' || editor === 'acl') && aclMode === 'EXPLICIT'"
        label="授权"
      >
        <div class="w-full">
          <el-checkbox v-if="editor === 'acl' && hasPublicSnapshot" v-model="retainVisitor">
            保留全体员工的默认查看权限
          </el-checkbox>
          <el-alert
            v-else-if="hasPublicSnapshot"
            title="全体员工默认可以浏览目录并预览文档。如需限制访问，请为相应的文件夹或文档设置独立权限。"
            type="warning"
            :closable="false"
          />
          <SpaceGrantEditor
            v-model="aclEntries"
            :space-id="space.id"
            :organizations="organizations"
            :scope="editor === 'acl' ? 'NODE_ACL' : 'ROOT_ACL'"
            :resource-id="editor === 'acl' ? selected?.id : space.id"
          />
        </div>
      </el-form-item>
      <SpacePermissionPreview
        v-if="editorVisible && space.canManage && (editor === 'defaultAcl' || editor === 'acl')"
        :space-id="space.id"
        :node-id="editor === 'acl' ? selected?.id : undefined"
        :organizations="organizations"
        :change="{
          mode: aclMode,
          grants: aclMode === 'EXPLICIT' ? aclEntries : null,
          retainVisitor: editor === 'acl' && retainVisitor
        }"
        class="mb-12px"
      />
      <el-form-item
        v-if="editor === 'defaultAcl' || (editor === 'acl' && space.canManage)"
        label="公开链接"
      >
        <el-checkbox v-model="revokePublicLinks">
          {{
            editor === 'defaultAcl'
              ? '同时撤销本库的有效公开链接'
              : '同时撤销此节点及下级的有效公开链接'
          }}
        </el-checkbox>
      </el-form-item>
    </el-form>
    <DraftCollaborators
      v-if="editorVisible && editor === 'acl' && canManageDraft && selected"
      :key="selected.id"
      :id="selected.id"
      :organizations="organizations"
    />
    <template #footer>
      <el-button @click="editorVisible = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">保存</el-button>
    </template>
  </Dialog>
</template>

<style scoped>
.kb-breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  line-height: 20px;
}

.kb-breadcrumb :deep(.el-breadcrumb__item),
.kb-breadcrumb :deep(.el-breadcrumb__inner) {
  display: inline-flex;
  align-items: center;
}

.kb-breadcrumb :deep(.el-button.is-link) {
  height: auto;
  padding: 0;
  line-height: inherit;
}

.kb-tree-title {
  position: relative;
}

.kb-tree-title-text {
  display: block;
  overflow: hidden;
  white-space: nowrap;
}

.kb-tree-title.is-truncated .kb-tree-title-text {
  margin-inline-end: 0.65em;
}

.kb-tree-title.is-truncated::after {
  position: absolute;
  pointer-events: none;
  content: '..';
  inset-block-start: 0;
  inset-inline-end: 0;
}

/* 平时把行宽留给名称，显示操作时才给按钮留位置。 */
.kb-tree-node {
  padding-inline-end: 2px;
}

.kb-tree-node .kb-node-more {
  position: absolute;
  pointer-events: none;
  opacity: 0;
  inset-inline-end: 0;
}

.kb-tree-node:has(> .kb-node-more):is(:hover, :focus-within) {
  padding-inline-end: 22px;
}

.kb-tree-node:is(:hover, :focus-within) .kb-node-more {
  pointer-events: auto;
  opacity: 1;
}

@media (hover: none) {
  .kb-tree-node:has(> .kb-node-more) {
    padding-inline-end: 22px;
  }

  .kb-tree-node .kb-node-more {
    pointer-events: auto;
    opacity: 1;
  }
}

/* 操作列直接铺图标：压缩默认按钮间距，避免 180px 列被 12px 的兄弟间距撑开。 */
.kb-row-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.kb-row-actions .el-button {
  padding: 4px 0;
}

.kb-row-actions .el-button + .el-button {
  margin-left: 0;
}

.kb-sidebar {
  height: 55dvh;
}

@media (width >= 768px) {
  .kb-workspace-with-sidebar {
    --kb-sidebar-top: 8px;
    --kb-sidebar-height: calc(100dvh - var(--top-tool-height) - var(--tags-view-height) - 40px);

    /* 短列表也要为粘性侧栏的顶部偏移留出空间。 */
    min-height: calc(var(--kb-sidebar-height) + var(--kb-sidebar-top));
  }

  .kb-workspace-with-sidebar > .kb-sidebar {
    position: sticky;
    top: var(--kb-sidebar-top);
    height: var(--kb-sidebar-height);
  }
}

.kb-tree-scroll {
  overflow: hidden auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}

.kb-tree-scroll::-webkit-scrollbar {
  width: 8px;
}

.kb-tree-scroll::-webkit-scrollbar-thumb {
  background: var(--el-text-color-placeholder);
  border-radius: 4px;
}

.kb-sidebar-tree :deep(.el-tree-node__expand-icon) {
  padding-inline-end: 2px;
}

.kb-sidebar-tree :deep(.el-tree-node__content) {
  height: 36px;
  padding-right: 4px;
  font-size: 14px;
  border-radius: var(--el-border-radius-base);
}

.kb-sidebar-tree :deep(.el-tree-node.is-current > .el-tree-node__content) {
  color: var(--el-color-primary);
  background: var(--el-fill-color-light);
}
</style>
