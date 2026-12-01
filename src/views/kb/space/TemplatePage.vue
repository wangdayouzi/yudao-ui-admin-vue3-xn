<template>
  <ContentWrap>
    <KbPageHeader title="知识库模板" />
    <el-form inline @submit.prevent="reload">
      <el-form-item label="维护组织">
        <el-select v-model="orgId" class="!w-160px" @change="reload">
          <el-option v-for="org in orgs" :key="org.id" :label="org.name" :value="org.id" />
        </el-select>
      </el-form-item>
      <el-form-item label="模板名称"><el-input v-model="keyword" clearable /></el-form-item>
      <el-button native-type="submit">搜索</el-button>
      <el-button @click="reset">重置</el-button>
      <el-button type="primary" :disabled="!orgId" @click="editTemplate()">新建模板</el-button>
    </el-form>
    <el-table v-loading="loading" :data="filtered">
      <el-table-column prop="name" label="模板名称" />
      <el-table-column prop="description" label="简介" min-width="180" />
      <el-table-column label="状态" width="105"
        ><template #default="{ row }"
          ><el-tag :type="row.enabled ? 'success' : 'info'">{{
            row.enabled ? '启用' : '停用'
          }}</el-tag></template
        ></el-table-column
      >
      <el-table-column prop="sortOrder" label="排序" width="80" />
      <el-table-column label="操作" width="170">
        <template #default="{ row }">
          <el-button link type="primary" @click="editTemplate(row.id)">编辑</el-button>
          <el-button link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </ContentWrap>
  <TemplateForm ref="form" @saved="reload" />
</template>

<script setup lang="ts">
import KbPageHeader from './KbPageHeader.vue'
import { computed, onMounted, ref } from 'vue'
import { listTemplates, deleteTemplate, type TemplateItem } from '@/api/kb/workspace'
import { useMessage } from '@/hooks/web/useMessage'
import { listCreationOrganizations, type KbOrganization } from '@/api/kb/space'
import TemplateForm from './TemplateForm.vue'

const message = useMessage()
const orgs = ref<KbOrganization[]>([])
const form = ref<InstanceType<typeof TemplateForm>>()
const orgId = ref<number>()
const keyword = ref('')
const appliedKeyword = ref('')
const loading = ref(false)
const items = ref<TemplateItem[]>([])
const filtered = computed(() =>
  items.value.filter((item) => item.name.toLowerCase().includes(appliedKeyword.value))
)
let generation = 0
async function reload() {
  appliedKeyword.value = keyword.value.trim().toLowerCase()
  const attempt = ++generation
  const organization = orgId.value
  items.value = []
  if (!organization) return
  loading.value = true
  try {
    const result = await listTemplates(organization)
    if (attempt === generation) items.value = result
  } finally {
    if (attempt === generation) loading.value = false
  }
}
async function reset() {
  keyword.value = ''
  await reload()
}
function editTemplate(id?: number) {
  if (orgId.value) return form.value?.open(orgId.value, id)
}
async function remove(item: TemplateItem) {
  const organization = orgId.value
  if (!organization) return
  await message.confirm('删除模板「' + item.name + '」？')
  await deleteTemplate(organization, item.id)
  await reload()
}
onMounted(async () => {
  const options = await listCreationOrganizations()
  orgs.value = options
  orgId.value = options[0]?.id
  await reload()
})
</script>
