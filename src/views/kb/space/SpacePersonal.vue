<template>
  <div class="mb-8px flex flex-wrap items-center justify-between gap-8px">
    <el-tabs v-model="groupTab" class="min-w-0 flex-1" @tab-change="selectGroup">
      <el-tab-pane :label="'全部知识库（' + spaces.length + '）'" name="all" />
      <el-tab-pane :label="'未分组（' + ungrouped.length + '）'" name="ungrouped" />
      <el-tab-pane v-if="favorites" :label="'我的关注（' + favorites.length + '）'" name="favorite" />
      <el-tab-pane
        v-for="group in groups"
        :key="group.id"
        :label="group.name + '（' + group.spaceIds.length + '）'"
        :name="String(group.id)"
      />
    </el-tabs>
    <el-button @click="newGroup">新建分组</el-button>
    <el-button @click="editGroup">管理分组</el-button>
  </div>
  <Dialog v-model="groupOpen" title="管理个人分组" width="640px">
    <el-select
      v-model="editId"
      clearable
      placeholder="新建分组"
      class="!w-full"
      @change="fillGroup"
    >
      <el-option v-for="group in groups" :key="group.id" :label="group.name" :value="group.id" />
    </el-select>
    <el-form class="mt-12px" label-width="80px">
      <el-form-item label="名称"><el-input v-model="groupName" maxlength="64" /></el-form-item>
      <el-form-item label="知识库">
        <el-select v-model="groupSpaces" multiple filterable class="!w-full">
          <el-option
            v-for="space in readable"
            :key="space.id"
            :label="space.name"
            :value="space.id"
          />
        </el-select>
      </el-form-item>
    </el-form>
    <el-button type="primary" :disabled="!groupName.trim()" @click="saveGroup">保存</el-button>
    <el-button v-if="editId" type="danger" @click="removeGroup">删除</el-button>
  </Dialog>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import request from '@/config/axios'
import type { KbSpace } from '@/api/kb/space'
import { useMessage } from '@/hooks/web/useMessage'

interface Group {
  id: number
  name: string
  spaceIds: number[]
}
const props = defineProps<{ spaces: KbSpace[]; favorites?: number[] }>()
const emit = defineEmits<{
  filter: [ids?: number[]]
}>()
const message = useMessage()
const groupOpen = ref(false)
const groups = ref<Group[]>([])
const ungrouped = computed(() => {
  const grouped = new Set(groups.value.flatMap((group) => group.spaceIds))
  return props.spaces.filter((space) => !grouped.has(space.id)).map((space) => space.id)
})
const groupTab = ref('all')
const selectedGroup = computed(() =>
  Number.isSafeInteger(Number(groupTab.value)) ? Number(groupTab.value) : undefined
)
const editId = ref<number>()
const groupName = ref('')
const groupSpaces = ref<number[]>([])
const readable = computed(() => props.spaces.filter((space) => space.actions.includes('VIEW')))
async function loadGroups() {
  groups.value = await request.get({ url: '/kb/space-group' })
  selectGroup()
}
function selectGroup() {
  emit(
    'filter',
    groupTab.value === 'favorite'
      ? props.favorites ?? []
      : groupTab.value === 'ungrouped'
        ? ungrouped.value
      : groups.value.find((group) => group.id === selectedGroup.value)?.spaceIds
  )
}
watch(() => props.favorites, () => {
  if (groupTab.value === 'favorite') selectGroup()
})
function fillGroup() {
  const item = groups.value.find((group) => group.id === editId.value)
  groupName.value = item?.name ?? ''
  groupSpaces.value = [...(item?.spaceIds ?? [])]
}
function newGroup() {
  editId.value = undefined
  fillGroup()
  groupOpen.value = true
}
function editGroup() {
  editId.value = selectedGroup.value
  fillGroup()
  groupOpen.value = true
}
async function saveGroup() {
  editId.value = await request.put({
    url: '/kb/space-group',
    params: { id: editId.value || undefined },
    data: { name: groupName.value.trim(), spaceIds: groupSpaces.value }
  })
  await loadGroups()
  groupOpen.value = false
}
async function removeGroup() {
  await message.confirm('删除这个个人分组？')
  await request.delete({ url: '/kb/space-group', params: { id: editId.value } })
  if (selectedGroup.value === editId.value) groupTab.value = 'all'
  editId.value = undefined
  await loadGroups()
  groupOpen.value = false
}
onMounted(loadGroups)
</script>
