<script setup lang="ts">
import request from '@/config/axios'
import { formatDate } from '@/utils/date'
import download from '@/utils/download'

const props = defineProps<{
  projectId: number
  itemId?: number
  editable?: boolean
  admin?: boolean
}>()
const base = '/pms/pm/operations/'
type Version = {
  id: number
  name: string
  folder: string
  version: number
  locked: boolean
  removed_at?: string
  item_id?: number
  created_at: string
  uploader: number
}
const rows = ref<Version[]>([])
const folder = ref('项目资料')
const query = ref('')
const trash = ref(false)
const history = ref(false)
const loading = ref(false)
const visible = computed(() => {
  const seen = new Set<string>()
  return rows.value.filter((row) => {
    if (!!row.removed_at !== trash.value) return false
    const key = JSON.stringify([row.folder, row.item_id, row.name])
    if (!history.value && !trash.value && seen.has(key)) return false
    seen.add(key)
    return (row.folder + '/' + row.name).toLowerCase().includes(query.value.trim().toLowerCase())
  })
})
async function reload() {
  rows.value = await request.get({
    url: base + 'files',
    params: { projectId: props.projectId, itemId: props.itemId }
  })
}
async function upload(file: { raw?: File }) {
  if (!file.raw || loading.value) return
  const data = new FormData()
  data.append('file', file.raw)
  data.append('projectId', String(props.projectId))
  data.append('folder', folder.value.trim() || '项目资料')
  if (props.itemId) data.append('itemId', String(props.itemId))
  loading.value = true
  try {
    await request.upload({ url: base + 'upload', data })
    trash.value = false
    await reload()
  } finally {
    loading.value = false
  }
}
async function save(row: Version) {
  download.file(
    await request.download({ url: base + 'download', params: { id: row.id } }),
    row.name
  )
}
const message = useMessage()
async function remove(row: Version) {
  await message.confirm(
    (trash.value ? '确认恢复 ' : '确认移入回收站 ') + row.name + ' V' + row.version + '？'
  )
  await request.post({ url: base + 'trash', params: { id: row.id, restore: trash.value } })
  await reload()
}
onMounted(reload)
</script>
<template>
  <section v-loading="loading">
    <div v-if="editable" class="flex flex-wrap gap-8px items-center mb-12px">
      <el-input v-model="folder" maxlength="120" placeholder="目录" class="!w-170px" />
      <el-upload
        :show-file-list="false"
        :auto-upload="false"
        :on-change="upload"
        :disabled="loading"
        ><el-button type="primary">上传文件</el-button></el-upload
      >
      <span class="text-12px text-gray-500"
        >同目录、同任务、同名文件自动新增版本，单文件限 20 MB</span
      >
    </div>
    <div class="flex flex-wrap gap-12px items-center">
      <el-input v-model="query" class="!w-190px" clearable placeholder="搜索目录或文件" />
      <el-checkbox v-model="history">历史版本</el-checkbox>
      <el-checkbox v-if="admin" v-model="trash">回收站</el-checkbox>
    </div>
    <el-table :data="visible" empty-text="暂无文件">
      <el-table-column label="目录 / 文件" min-width="180"
        ><template #default="{ row }">
          <div class="text-xs text-gray-500"
            >{{ row.folder }} <span v-if="row.item_id"> · 任务 ID {{ row.item_id }}</span></div
          >
          {{ row.name }} <el-tag size="small">V{{ row.version }}</el-tag>
          {{ row.locked ? '已留档' : '' }}
        </template></el-table-column
      >
      <el-table-column label="上传时间" width="155"
        ><template #default="{ row }">{{ formatDate(row.created_at) }}</template></el-table-column
      >
      <el-table-column label="操作" width="120"
        ><template #default="{ row }">
          <el-button v-if="!trash" link type="primary" @click="save(row)">下载</el-button>
          <el-button v-if="admin && editable && !row.locked" link @click="remove(row)">{{
            trash ? '恢复' : '移除'
          }}</el-button>
        </template></el-table-column
      >
    </el-table>
  </section>
</template>
