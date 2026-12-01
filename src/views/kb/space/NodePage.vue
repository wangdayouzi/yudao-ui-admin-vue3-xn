<template>
  <ContentWrap v-loading="loading">
    <SpaceNodePanel
      v-if="space"
      :key="space.id"
      :space="space"
      :organizations="organizations"
      workspace
    />
  </ContentWrap>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useTagsViewStore } from '@/store/modules/tagsView'
import { getDocument } from '@/api/kb/document'
import { getSpace, listOrganizations, type KbOrganization, type KbSpace } from '@/api/kb/space'
import SpaceNodePanel from './SpaceNodePanel.vue'

const route = useRoute()
const tagsView = useTagsViewStore()
const space = ref<KbSpace>()
const loading = ref(false)
const organizations = ref<KbOrganization[]>([])

watch(
  () => route.params.nodeId,
  async (value, _, onCleanup) => {
    let current = true
    onCleanup(() => (current = false))
    loading.value = true
    try {
      const id = Number(value)
      if (!Number.isSafeInteger(id) || id <= 0) return
      const [document, options] = await Promise.all([getDocument(id), listOrganizations()])
      if (!current) return
      const library = await getSpace(document.node.spaceId)
      if (!current) return
      tagsView.setTitle(document.node.title, route.path)
      space.value = library
      organizations.value = options
    } finally {
      if (current) loading.value = false
    }
  },
  { immediate: true }
)
</script>
