<template>
  <ContentWrap v-loading="loading">
    <KbPageHeader
      title="回收站"
      :back-to="route.params.spaceId ? '/kb/space/' + route.params.spaceId : '/kb/space'"
    />
    <el-select
      v-if="!route.params.spaceId"
      v-model="selectedId"
      placeholder="选择知识库"
      class="mb-16px !w-220px"
    >
      <el-option v-for="item in libraries" :key="item.id" :label="item.name" :value="item.id" />
    </el-select>
    <SpaceOperations
      v-if="space"
      :key="space.id"
      :space="space"
      :nodes="nodes"
      recycle-page
      @changed="refreshNodes"
    />
  </ContentWrap>
</template>

<script setup lang="ts">
import KbPageHeader from './KbPageHeader.vue'
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getSpace, listSpaces, type KbSpace } from '@/api/kb/space'
import { getTree, type KbNode } from '@/api/kb/node'
import SpaceOperations from './SpaceOperations.vue'

const route = useRoute()
const space = ref<KbSpace>()
const selectedId = ref<number>()
const libraries = ref<KbSpace[]>([])
onMounted(async () => {
  if (route.params.spaceId) return
  libraries.value = (await listSpaces()).filter(
    (item) => item.canManage && item.actions.includes('DELETE')
  )
  selectedId.value = libraries.value[0]?.id
})
const nodes = ref<KbNode[]>([])
const loading = ref(false)

async function refreshNodes() {
  const id = space.value?.id
  if (!id) return
  const result = await getTree(id)
  if (space.value?.id === id) nodes.value = result.nodes
}

watch(
  () => route.params.spaceId ?? selectedId.value,
  async (value, _, onCleanup) => {
    let current = true
    onCleanup(() => (current = false))
    loading.value = true
    space.value = undefined
    try {
      const id = Number(value)
      if (!Number.isSafeInteger(id) || id <= 0) return
      const [library, tree] = await Promise.all([getSpace(id), getTree(id)])
      if (!current) return
      nodes.value = tree.nodes
      space.value = library
    } finally {
      if (current) loading.value = false
    }
  },
  { immediate: true }
)
</script>
