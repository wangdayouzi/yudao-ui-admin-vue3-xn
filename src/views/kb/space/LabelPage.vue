<template>
  <ContentWrap>
    <KbPageHeader title="知识库标签" />
    <el-form inline>
      <el-form-item label="知识库">
        <el-select v-model="spaceId" class="!w-220px" @change="reload">
          <el-option
            v-for="space in spaces"
            :key="space.id"
            :label="space.name"
            :value="space.id"
          />
        </el-select>
      </el-form-item>
      <el-button type="primary" :disabled="!spaceId" @click="save()">新建标签</el-button>
    </el-form>
    <el-table v-loading="loading" :data="labels">
      <el-table-column label="标签">
        <template #default="{ row }">
          <el-button
            link
            type="primary"
            @click="router.push({ path: '/kb/search', query: { label: row.name, spaceId } })"
            >{{ row.name }}</el-button
          >
        </template>
      </el-table-column>
      <el-table-column label="操作" width="160">
        <template #default="{ row }">
          <el-button link @click="save(row)">编辑</el-button>
          <el-button link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </ContentWrap>
</template>

<script setup lang="ts">
import KbPageHeader from './KbPageHeader.vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listLabels, saveLabel, deleteLabel, type Label } from '@/api/kb/workspace'
import { useMessage } from '@/hooks/web/useMessage'
import { listSpaces, type KbSpace } from '@/api/kb/space'

const message = useMessage()
const router = useRouter()
const spaces = ref<KbSpace[]>([])
const labels = ref<Label[]>([])
const spaceId = ref<number>()
const loading = ref(false)

async function reload() {
  const selected = spaceId.value
  if (!selected) return
  loading.value = true
  labels.value = []
  try {
    const list = await listLabels(selected)
    if (selected === spaceId.value) labels.value = list
  } finally {
    if (selected === spaceId.value) loading.value = false
  }
}

async function save(label?: Label) {
  const selected = spaceId.value
  if (!selected) return
  const { value } = await message.prompt('填写标签名称', label ? '编辑标签' : '新建标签')
  const name = value?.trim()
  if (!name || name.length > 64) {
    message.warning('请输入 1 到 64 字的标签名称')
    return
  }
  await saveLabel(selected, name, label?.id)
  await reload()
}

async function remove(label: Label) {
  const selected = spaceId.value
  if (!selected) return
  await message.confirm('删除标签「' + label.name + '」及文档上的该标签？')
  await deleteLabel(selected, label.id)
  await reload()
}

onMounted(async () => {
  spaces.value = (await listSpaces()).filter((space) => space.canManage)
  spaceId.value = spaces.value[0]?.id
  await reload()
})
</script>
