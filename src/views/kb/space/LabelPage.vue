<template>
  <div v-loading="loading" class="kb-label-layout">
    <ContentWrap v-if="spaceId" class="!mb-0">
      <el-select
        v-model="spaceId"
        filterable
        class="mb-16px w-full"
        placeholder="选择知识库"
        aria-label="选择知识库"
      >
        <el-option v-for="space in spaces" :key="space.id" :label="space.name" :value="space.id" />
      </el-select>
      <KbLabelManager
        :key="spaceId"
        :space-id="spaceId"
        :selected-label="selectedLabel"
        show-documents
        @filter="selectedLabel = $event"
      />
    </ContentWrap>
    <ContentWrap v-if="spaceId" class="min-w-0 !mb-0">
      <h2 class="mb-16px mt-0 text-16px font-600">{{ selectedLabel || '全部文档' }}</h2>
      <SpaceSearch
        :key="spaceId"
        :spaces="spaces"
        :space-id="spaceId"
        :label="selectedLabel"
        lock-label-scope
        @open-document="(_, id, keyword) => router.push({ path: '/kb/node/' + id, query: { match: keyword } })"
      />
    </ContentWrap>
    <ContentWrap v-else class="col-span-full !mb-0">
      <el-empty v-if="!loading" description="没有可管理的知识库" />
    </ContentWrap>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { listSpaces, type KbSpace } from '@/api/kb/space'
import KbLabelManager from './KbLabelManager.vue'
import SpaceSearch from './SpaceSearch.vue'
import { useRouter } from 'vue-router'

const spaces = ref<KbSpace[]>([])
const spaceId = ref<number>()
const selectedLabel = ref('')
const loading = ref(true)
watch(spaceId, () => (selectedLabel.value = ''), { flush: 'sync' })
const router = useRouter()

onMounted(async () => {
  try {
    spaces.value = (await listSpaces()).filter((space) => space.canManage)
    spaceId.value = spaces.value[0]?.id
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.kb-label-layout {
  display: grid;
  grid-template-columns: minmax(240px, 288px) minmax(0, 1fr);
  align-items: start;
  gap: 16px;
}

@media (max-width: 900px) {
  .kb-label-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
