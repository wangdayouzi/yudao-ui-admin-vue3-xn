<template>
  <div class="mb-8px flex flex-wrap items-center justify-between gap-8px">
    <el-tabs v-model="groupTab" class="min-w-0 flex-1">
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
    <el-button :disabled="loadingGroups" @click="newGroup">新建分组</el-button>
    <el-button :disabled="loadingGroups" @click="editGroup">管理分组</el-button>
  </div>
  <Dialog
    v-model="groupOpen"
    :title="creating ? '新建个人分组' : '管理个人分组'"
    :before-close="closeGroup"
    width="min(92vw, 640px)"
  >
    <el-select
      v-if="!creating && groups.length"
      v-model="editId"
      :disabled="submitting"
      placeholder="请选择要管理的分组"
      class="!w-full"
      @change="fillGroup"
    >
      <el-option v-for="group in groups" :key="group.id" :label="group.name" :value="group.id" />
    </el-select>
    <el-empty v-if="!creating && !groups.length" description="暂无个人分组" />
    <el-form v-if="creating || editId" :disabled="submitting" class="mt-12px" label-width="80px">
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
    <template #footer>
      <el-button v-if="!creating && editId" type="danger" plain :disabled="submitting" @click="removeGroup">
        删除分组
      </el-button>
      <el-button :disabled="submitting" @click="groupOpen = false">取消</el-button>
      <el-button
        v-if="creating || editId"
        type="primary"
        :disabled="submitting || !groupName.trim()"
        @click="saveGroup"
      >{{ creating ? '创建' : '保存' }}</el-button>
    </template>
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
const creating = ref(false)
const loadingGroups = ref(true)
const submitting = ref(false)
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
  try {
    groups.value = await request.get({ url: '/kb/space-group' })
  } finally {
    loadingGroups.value = false
  }
}
const filteredIds = computed(() => {
  if (groupTab.value === 'favorite') return props.favorites ?? []
  if (groupTab.value === 'ungrouped') return ungrouped.value
  return groups.value.find((group) => group.id === selectedGroup.value)?.spaceIds
})
watch(filteredIds, (ids) => emit('filter', ids))
function fillGroup() {
  const item = groups.value.find((group) => group.id === editId.value)
  groupName.value = item?.name ?? ''
  groupSpaces.value = [...(item?.spaceIds ?? [])]
}
function closeGroup(done: () => void) {
  if (!submitting.value) done()
}
function newGroup() {
  creating.value = true
  editId.value = undefined
  fillGroup()
  groupOpen.value = true
}
function editGroup() {
  creating.value = false
  editId.value = selectedGroup.value ?? groups.value[0]?.id
  fillGroup()
  groupOpen.value = true
}
async function saveGroup() {
  const id = creating.value ? undefined : editId.value
  const name = groupName.value.trim()
  if (submitting.value || !name || (!creating.value && id === undefined)) return
  const spaceIds = [...groupSpaces.value]
  submitting.value = true
  try {
    const savedId = await request.put<number>({
      url: '/kb/space-group',
      params: { id },
      data: { name, spaceIds }
    })
    groups.value = [...groups.value.filter((group) => group.id !== savedId), { id: savedId, name, spaceIds }]
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN') || left.id - right.id)
    if (id === undefined) groupTab.value = String(savedId)
    groupOpen.value = false
  } finally {
    submitting.value = false
  }
}
async function removeGroup() {
  const id = editId.value
  if (submitting.value || creating.value || id === undefined) return
  submitting.value = true
  try {
    const confirmed = await message.confirm(`确定删除个人分组「${groupName.value}」？`).then(
      () => true,
      () => false
    )
    if (!confirmed) return
    await request.delete({ url: '/kb/space-group', params: { id } })
    if (selectedGroup.value === id) groupTab.value = 'all'
    groups.value = groups.value.filter((group) => group.id !== id)
    editId.value = groups.value[0]?.id
    fillGroup()
  } finally {
    submitting.value = false
  }
}
onMounted(loadGroups)
</script>
