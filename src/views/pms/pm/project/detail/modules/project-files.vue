<script setup lang="ts">
import request from '@/config/axios'
import { ElMessageBox, ElMessage } from 'element-plus'
import { formatDate } from '@/utils/date'
import download from '@/utils/download'
import { FilePreviewDialog } from '@/components/file-preview'
import { checkPermi } from '@/utils/permission'
import { drive, uploadFile, requestId } from '../../../drive'

const props = defineProps<{
  projectId: number
  itemId?: number
  editable?: boolean
  admin?: boolean
}>()
const emit = defineEmits<{ task: [id: number]; loaded: [count: number] }>()
const router = useRouter()
type Row = {
  id: number
  version_id: number
  version: number
  name: string
  original: string
  item_id?: number
  folder_id?: number
  folder?: string
  task?: string
  bytes: number
  uploader: string
  owner_id: number
  created_at: string
  removed_at?: string
  lifecycle_status?: number
  note?: string
}
type Dir = { id: number; name: string; parent_id?: number; removed_at?: string }
type Target = { spaceId: number; parentId?: number; path: string }
const panel = ref<{
  rows: Row[]
  tasks?: { id: number; title: string }[]
  folders: Dir[]
  total: number
  uid: number
  manager: boolean
  uploadAllowed?: boolean
  writer: boolean
  transfer: boolean
}>({ rows: [], folders: [], total: 0, uid: 0, manager: false, writer: false, transfer: false })
const query = reactive({
  view: 'all',
  taskId: undefined as number | undefined,
  folderId: undefined as number | undefined,
  search: '',
  uploader: '',
  page: 1
})
const dates = ref<string[]>([])
const loading = ref(false),
  busy = ref(false)
const selected = ref<Row[]>([])
const trash = computed(() => query.view === 'trash')
const writable = computed(
  () => props.editable && panel.value.writer && checkPermi(['pms:pm:work-item:update'])
)
const admin = computed(() => writable.value && panel.value.manager)
const folders = computed(() => panel.value.folders.filter((f) => !f.removed_at))
const path = (dir?: number) => {
  const list: Dir[] = []
  let current = folders.value.find((f) => f.id === dir)
  while (current && !list.includes(current)) {
    list.unshift(current)
    const parent: number | undefined = current.parent_id
    current = folders.value.find((f) => f.id === parent)
  }
  return list
}
const dirs = computed(() =>
  panel.value.folders.filter((d) => {
    if (props.itemId || query.view === 'tasks' || !!d.removed_at !== trash.value) return false
    if (query.search) return d.name.toLowerCase().includes(query.search.toLowerCase())
    if (query.uploader || dates.value?.length) return false
    return trash.value || (d.parent_id || 0) === (query.folderId || 0)
  })
)
const tree = computed(() => {
  const build = (id: number): any[] =>
    folders.value
      .filter((f) => (f.parent_id || 0) === id)
      .map((f) => ({ ...f, label: f.name, children: build(f.id) }))
  return build(0)
})
let serial = 0
async function reload(reset = false) {
  if (reset) query.page = 1
  const token = ++serial
  loading.value = true
  try {
    const data = await request.get({
      url: drive + 'list',
      params: {
        ...query,
        projectId: props.projectId,
        itemId: props.itemId || query.taskId,
        start: dates.value?.[0],
        end: dates.value?.[1]
      }
    })
    if (token !== serial) return
    panel.value = data
    selected.value = []
    if (query.page > 1 && !data.rows.length) {
      query.page--
      await reload()
      return
    }
    if (props.itemId && !query.search && !query.uploader && !dates.value?.length)
      emit('loaded', data.total)
  } finally {
    if (token === serial) loading.value = false
  }
}
function browse(view: string, id?: number) {
  query.view = view
  query.folderId = id
  query.taskId = undefined
  query.search = ''
  query.uploader = ''
  dates.value = []
  reload(true)
}
watch(
  () => [props.projectId, props.itemId],
  () => browse('all'),
  { immediate: true }
)
const canEdit = (row: Row) =>
  writable.value &&
  panel.value.uploadAllowed &&
  (admin.value || panel.value.uid === row.owner_id) &&
  row.lifecycle_status !== 2
const size = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
const input = ref<HTMLInputElement>()
const replace = ref<Row>()
const failures = ref<{ file: File; row?: Row; folder?: number; reason: string }[]>([])
function pick(row?: Row) {
  replace.value = row
  if (input.value) {
    input.value.multiple = !row
    input.value.click()
  }
}
async function send(files: File[], row?: Row, folder = query.folderId) {
  if (props.itemId && !panel.value.uid) await reload()
  if (busy.value || !writable.value || !panel.value.uploadAllowed || trash.value) return
  busy.value = true
  let count = 0
  try {
    for (const file of files) {
      try {
        const note = row
          ? (
              await ElMessageBox.prompt('修改说明（选填）', '上传新版本 · ' + row.name, {
                inputValidator: (v) => !v || v.length <= 500
              })
            ).value
          : undefined
        if (await uploadFile(file, props.projectId, props.itemId, folder, row, note)) count++
      } catch (err: any) {
        if (err !== 'cancel' && err !== 'close')
          failures.value.push({
            file,
            row,
            folder,
            reason: err?.message || String(err || '上传失败')
          })
      }
    }
    if (count) {
      ElMessage.success('已上传 ' + count + ' 份文件')
      await reload(true)
    }
  } finally {
    busy.value = false
  }
}
function choose(e: Event) {
  const el = e.target as HTMLInputElement
  const files = Array.from(el.files || [])
  el.value = ''
  if (files.length) send(files, replace.value)
}
function retry(i: number) {
  const [x] = failures.value.splice(i, 1)
  send([x.file], x.row, x.folder)
}
function dropped(e: DragEvent) {
  if (query.view !== 'tasks' && e.dataTransfer?.files.length) send(Array.from(e.dataTransfer.files))
}
defineExpose({ pick, reload })
const history = ref<Row[]>([]),
  historyOpen = ref(false)
async function versions(row: Row) {
  history.value = await request.get({
    url: drive + 'history',
    params: { projectId: props.projectId, id: row.id }
  })
  historyOpen.value = true
}
const preview = ref<InstanceType<typeof FilePreviewDialog>>()
let url = ''
onBeforeUnmount(() => {
  if (url) URL.revokeObjectURL(url)
})
async function read(row: Row, show = false) {
  const blob: Blob = await request.download({
    url: drive + 'download',
    params: { projectId: props.projectId, versionId: row.version_id, preview: show }
  })
  if (!show) return download.file(blob, row.name)
  if (url) URL.revokeObjectURL(url)
  url = URL.createObjectURL(blob)
  preview.value?.open({
    url,
    fileName: row.name,
    downloadable: true,
    downloadHandler: async () => {
      await read(row)
    }
  })
}
async function pack() {
  const blob = await request.download({
    url: drive + 'zip',
    method: 'POST',
    data: selected.value.map((r) => r.version_id)
  })
  download.file(blob, '项目文件.zip')
}
const edit = ref<{
  action: string
  dir: boolean
  id: number
  name: string
  folderId?: number
  count?: number
}>()
const labels: Record<string, string> = {
  create: '新建文件夹',
  move: '移动',
  rename: '重命名',
  restore: '恢复',
  trash: '移入回收站'
}
async function modify(action: string, row?: Row | Dir, dir = false) {
  const id = row?.id || 0
  let count = 0
  if (action === 'trash') {
    if (dir)
      count = await request.post({
        url: drive + 'folder',
        data: { projectId: props.projectId, id, action: 'count' }
      })
    await ElMessageBox.confirm(
      '确定移除「' +
        row?.name +
        '」？' +
        (dir
          ? '包含 ' + count + ' 个子目录及文件。'
          : (row as Row)?.item_id
            ? '任务及项目清单将同时隐藏这份附件。'
            : '所有版本将一同进入回收站。'),
      '移入回收站'
    )
  }
  const folderId = row ? (dir ? (row as Dir).parent_id : (row as Row).folder_id) : query.folderId
  edit.value = {
    action,
    id,
    dir,
    name: row?.name || '',
    folderId: folders.value.some((d) => d.id === folderId) ? folderId : 0,
    count
  }
  if (action === 'trash') await saveEdit()
}
async function saveEdit() {
  if (!edit.value || busy.value) return
  busy.value = true
  try {
    const e = edit.value
    await request.post({
      url: drive + (e.dir ? 'folder' : 'edit'),
      data: {
        ...e,
        projectId: props.projectId,
        folderId: e.folderId || (!e.dir && e.action === 'restore' ? 0 : null)
      }
    })
    edit.value = undefined
    await reload()
  } finally {
    busy.value = false
    if (edit.value?.action === 'trash') edit.value = undefined
  }
}
const transfer = ref<Row>(),
  destinations = ref<Target[]>([]),
  space = ref<number>(),
  dest = ref<number>(),
  title = ref('')
const spaces = computed(() =>
  Array.from(new Map(destinations.value.map((t) => [t.spaceId, t.path.split(' / ')[0]])))
)
const target = computed(() =>
  destinations.value.find((t) => t.spaceId === space.value && (t.parentId || 0) === dest.value)
)
let previous = '',
  key = ''
async function openTransfer(row: Row) {
  const results: Target[] = await request.get({
    url: drive + 'targets',
    params: { projectId: props.projectId }
  })
  if (!results.length) return ElMessage.warning('暂无可写入的知识库目录')
  destinations.value = results
  title.value = row.name.replace(/\.[^.]+$/, '')
  space.value = undefined
  dest.value = undefined
  transfer.value = row
}
async function submit() {
  if (!target.value || !transfer.value || busy.value || !title.value.trim()) return
  const data = {
    ...target.value,
    projectId: props.projectId,
    versionId: transfer.value.version_id,
    title: title.value.trim()
  }
  if (previous !== JSON.stringify(data)) {
    previous = JSON.stringify(data)
    key = requestId()
  }
  busy.value = true
  try {
    const id = await request.post({ url: drive + 'transfer', data: { ...data, requestId: key } })
    previous = ''
    transfer.value = undefined
    ElMessageBox.confirm('已转存为独立草稿，项目文件仍然保留。', '转存成功', {
      confirmButtonText: '查看草稿',
      cancelButtonText: '关闭'
    })
      .then(() => router.push('/kb/node/' + id))
      .catch(() => {})
  } finally {
    busy.value = false
  }
}
const people = ref<{ user_id: number; nickname: string; can_transfer_file: boolean }[]>([]),
  grantsOpen = ref(false)
async function grants() {
  people.value = await request.get({
    url: drive + 'grants',
    params: { projectId: props.projectId }
  })
  grantsOpen.value = true
}
async function grant(id: number, allowed: boolean) {
  await request.post({
    url: drive + 'grant',
    params: { projectId: props.projectId, userId: id, allowed }
  })
  await grants()
}
</script>
<template>
  <section class="drive" :class="{ compact: itemId }" @dragover.prevent @drop.prevent="dropped">
    <input ref="input" type="file" hidden @change="choose" />
    <div class="tools">
      <template v-if="writable && panel.uploadAllowed && !trash && query.view !== 'tasks'">
        <el-button type="primary" :loading="busy" @click="pick()"
          ><Icon icon="ep:upload" class="mr-5px" />上传文件</el-button
        >
        <el-button v-if="!itemId" @click="modify('create', undefined, true)">新建文件夹</el-button>
        <small>支持拖入文件 · 每份最多 20 MiB</small>
      </template>
      <el-button v-if="selected.length" plain @click="pack"
        >批量下载 ({{ selected.length }})</el-button
      >
      <el-button v-if="admin && !itemId" link @click="grants">转存授权</el-button>
    </div>
    <div v-for="(x, i) in failures" :key="i" class="text-red-500"
      >{{ x.file.name }} · {{ x.reason }}
      <el-button link :disabled="busy" @click="retry(i)">重试</el-button></div
    >
    <div class="body">
      <aside v-if="!itemId">
        <button
          v-for="entry in [
            { id: 'all', name: '全部文件' },
            { id: 'tasks', name: '任务附件' }
          ]"
          :key="entry.id"
          :class="{ current: query.view === entry.id }"
          @click="browse(entry.id)"
          >{{ entry.name }}</button
        >
        <button
          :class="{ current: query.view === 'folder' && !query.folderId }"
          @click="browse('folder')"
          ><Icon icon="ep:folder" /> 项目资料</button
        >
        <el-tree
          :data="tree"
          node-key="id"
          :expand-on-click-node="false"
          @node-click="(node) => browse('folder', node.id)"
        >
          <template #default="{ node, data }"
            ><span class="truncate" :class="{ 'text-primary': data.id === query.folderId }">{{
              node.label
            }}</span></template
          >
        </el-tree>
        <button v-if="panel.manager" :class="{ current: trash }" @click="browse('trash')"
          ><Icon icon="ep:delete" /> 回收站</button
        >
      </aside>
      <main v-loading="loading">
        <div class="tools">
          <el-input
            style="width: 200px"
            v-model="query.search"
            clearable
            placeholder="搜索文件名或任务名"
            @keyup.enter="reload(true)"
            @clear="reload(true)"
          />
          <el-select
            v-if="query.view === 'tasks'"
            v-model="query.taskId"
            clearable
            filterable
            placeholder="全部任务"
            style="width: 180px"
            @change="reload(true)"
          >
            <el-option v-for="t in panel.tasks" :key="t.id" :value="t.id" :label="t.title" />
          </el-select>
          <el-input
            style="width: 110px"
            v-model="query.uploader"
            clearable
            placeholder="上传人"
            @keyup.enter="reload(true)"
            @clear="reload(true)"
          />
          <el-date-picker
            v-if="!itemId"
            style="max-width: 255px"
            type="daterange"
            v-model="dates"
            value-format="YYYY-MM-DD"
            start-placeholder="更新开始"
            end-placeholder="更新结束"
            @change="reload(true)"
          />
          <el-button @click="reload(true)">搜索</el-button>
          <el-button link @click="browse(query.view, query.folderId)">重置</el-button>
        </div>
        <div v-if="query.view === 'folder'" class="tools">
          <el-button link @click="browse('folder')">项目资料</el-button>
          <template v-for="d in path(query.folderId)" :key="d.id">
            / <el-button link @click="browse('folder', d.id)">{{ d.name }}</el-button></template
          >
        </div>
        <div class="dir" v-for="d in dirs" :key="d.id">
          <el-button link :disabled="trash" @click="browse('folder', d.id)"
            ><Icon icon="ep:folder" color="#dc9e30" class="mr-6px" />{{ d.name }}</el-button
          >
          <div v-if="admin"
            ><el-button
              v-for="key in trash ? ['restore'] : ['rename', 'move', 'trash']"
              :key="key"
              link
              size="small"
              @click="modify(key, d, true)"
              >{{ labels[key] }}</el-button
            ></div
          >
        </div>
        <el-table
          v-if="panel.rows.length || !dirs.length"
          :data="panel.rows"
          empty-text="暂无文件"
          @selection-change="selected = $event"
        >
          <el-table-column type="selection" width="36" v-if="panel.writer && !trash" />
          <el-table-column label="文件名" min-width="165">
            <template #default="{ row }">
              <div class="file"
                ><button
                  :disabled="!panel.writer || trash"
                  :title="row.name"
                  @click="read(row, true)"
                  >{{ row.name }}</button
                >
                <el-button link size="small" v-if="!trash" @click="versions(row)"
                  >V{{ row.version }}</el-button
                ></div
              >
              <small v-if="itemId"
                >{{ row.uploader }} · {{ size(row.bytes) }} ·
                {{ formatDate(row.created_at, 'MM-DD HH:mm') }}</small
              >
            </template>
          </el-table-column>
          <template v-if="!itemId">
            <el-table-column label="所属位置" min-width="115" show-overflow-tooltip
              ><template #default="{ row }">
                <el-button
                  v-if="row.item_id"
                  link
                  type="primary"
                  @click="emit('task', row.item_id)"
                  >{{ row.task }}</el-button
                >
                <span v-else>{{ row.folder || '项目资料' }}</span></template
              ></el-table-column
            >
            <el-table-column width="88" label="大小"
              ><template #default="{ row }">{{ size(row.bytes) }}</template></el-table-column
            >
            <el-table-column label="上传人" prop="uploader" width="96" show-overflow-tooltip />
            <el-table-column label="更新时间" width="145"
              ><template #default="{ row }">{{
                formatDate(row.created_at, 'YYYY-MM-DD HH:mm')
              }}</template></el-table-column
            >
          </template>
          <el-table-column label="操作" width="120" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="trash && canEdit(row)"
                link
                type="primary"
                @click="modify('restore', row)"
                >恢复</el-button
              >
              <template v-if="!trash">
                <el-button link v-if="panel.writer" @click="read(row)">下载</el-button>
                <el-dropdown trigger="click"
                  ><el-button link type="primary">更多</el-button>
                  <template #dropdown
                    ><el-dropdown-menu>
                      <el-dropdown-item v-if="panel.writer" @click="read(row, true)"
                        >预览</el-dropdown-item
                      >
                      <el-dropdown-item @click="versions(row)">历史版本</el-dropdown-item>
                      <template v-if="canEdit(row)">
                        <el-dropdown-item @click="pick(row)">上传新版本</el-dropdown-item>
                        <el-dropdown-item @click="modify('rename', row)">重命名</el-dropdown-item>
                        <el-dropdown-item v-if="!row.item_id" @click="modify('move', row)"
                          >移动</el-dropdown-item
                        >
                        <el-dropdown-item @click="modify('trash', row)"
                          >移入回收站</el-dropdown-item
                        >
                      </template>
                      <el-dropdown-item
                        v-if="panel.transfer && writable"
                        divided
                        @click="openTransfer(row)"
                        >转存到知识库</el-dropdown-item
                      >
                    </el-dropdown-menu></template
                  ></el-dropdown
                >
              </template>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination
          v-if="panel.total > 30"
          v-model:current-page="query.page"
          :page-size="30"
          :total="panel.total"
          layout="total,prev,pager,next"
          @current-change="reload()"
        /> </main
    ></div>
    <FilePreviewDialog ref="preview" />
    <el-dialog v-model="historyOpen" title="历史版本" width="680px" append-to-body>
      <div class="dir" v-for="row in history" :key="row.version_id">
        <div
          >V{{ row.version }} · {{ row.original }}<br /><small
            >{{ row.uploader }} · {{ size(row.bytes) }} · {{ formatDate(row.created_at) }}
            {{ row.note }}</small
          ></div
        >
        <div v-if="panel.writer"
          ><el-button link type="primary" @click="read(row, true)">预览</el-button
          ><el-button link @click="read(row)">下载</el-button
          ><el-button link v-if="panel.transfer && writable" @click="openTransfer(row)"
            >转存到知识库</el-button
          ></div
        >
      </div>
    </el-dialog>
    <el-dialog
      :model-value="!!edit && edit.action !== 'trash'"
      @close="edit = undefined"
      :title="edit ? labels[edit.action] : ''"
      width="420px"
      append-to-body
    >
      <el-form v-if="edit" label-position="top">
        <el-form-item v-if="edit.action !== 'move'" label="名称"
          ><el-input v-model="edit.name" :maxlength="edit.dir ? 120 : 255"
        /></el-form-item>
        <el-form-item
          v-if="
            edit.action !== 'rename' &&
            (edit.dir ||
              edit.action === 'move' ||
              !panel.rows.find((x) => x.id === edit?.id)?.item_id)
          "
          label="目标位置"
        >
          <el-select v-model="edit.folderId" filterable
            ><el-option label="项目资料 / 根目录" :value="0" /><el-option
              v-for="d in folders"
              :key="d.id"
              :label="
                path(d.id)
                  .map((x) => x.name)
                  .join(' / ')
              "
              :value="d.id"
              :disabled="edit.dir && path(d.id).some((x) => x.id === edit?.id)"
          /></el-select> </el-form-item
      ></el-form>
      <template #footer
        ><el-button @click="edit = undefined">取消</el-button
        ><el-button :loading="busy" type="primary" @click="saveEdit">确定</el-button></template
      >
    </el-dialog>
    <el-dialog v-model="grantsOpen" title="允许转存到知识库的编辑成员" width="440px" append-to-body>
      <p>仅授权可信成员。转存仍需目标目录写入权限。</p>
      <el-empty v-if="!people.length" description="暂无编辑成员" />
      <div class="dir" v-for="p in people" :key="p.user_id"
        >{{ p.nickname
        }}<el-switch :model-value="p.can_transfer_file" @change="grant(p.user_id, !!$event)"
      /></div>
    </el-dialog>
    <el-dialog
      :model-value="!!transfer"
      @close="transfer = undefined"
      title="转存到知识库"
      width="490px"
      append-to-body
    >
      <el-form v-if="transfer" label-position="top">
        <el-form-item label="来源文件">{{ transfer.name }} · V{{ transfer.version }}</el-form-item>
        <el-form-item label="目标知识库"
          ><el-select filterable v-model="space" @change="dest = undefined"
            ><el-option
              v-for="[id, label] in spaces"
              :key="id"
              :value="id"
              :label="label" /></el-select
        ></el-form-item>
        <el-form-item label="目标目录"
          ><el-select filterable v-model="dest" :disabled="!space"
            ><el-option
              v-for="d in destinations.filter((x) => x.spaceId === space)"
              :key="d.parentId || 0"
              :label="d.path"
              :value="d.parentId || 0" /></el-select
        ></el-form-item>
        <el-form-item label="文档名称"><el-input v-model="title" maxlength="255" /></el-form-item>
        <el-alert
          :closable="false"
          type="warning"
          :title="
            (transfer?.item_id ? '任务的可见范围不会随文件复制。' : '') +
            '副本发布后按目标库权限开放，项目原件保留。'
          "
        />
      </el-form>
      <template #footer
        ><el-button @click="transfer = undefined">取消</el-button
        ><el-button
          type="primary"
          :disabled="!target || !title.trim()"
          :loading="busy"
          @click="submit"
          >转存为草稿</el-button
        ></template
      >
    </el-dialog>
  </section>
</template>
<style scoped>
.tools,
.dir,
.file {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tools {
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.tools :deep(.el-button + .el-button) {
  margin-left: 0;
}
small {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.body {
  display: flex;
  gap: 18px;
}
aside {
  flex: 0 0 176px;
  max-width: 176px;
  min-height: 320px;
  border-right: 1px solid var(--el-border-color-lighter);
  padding-right: 10px;
}
button {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
}
aside button {
  width: 100%;
  padding: 10px;
  border-radius: 6px;
  margin-bottom: 3px;
}
button:hover:not(:disabled),
.current {
  color: var(--el-color-primary);
}
aside button:hover,
.current {
  background: var(--el-color-primary-light-9);
}
main {
  flex: 1;
  min-width: 0;
}
.dir {
  justify-content: space-between;
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding: 10px 6px;
}
.file button {
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
button:disabled {
  cursor: default;
}
.drive {
  padding: 12px;
}
.compact {
  padding: 4px 0;
}
</style>
