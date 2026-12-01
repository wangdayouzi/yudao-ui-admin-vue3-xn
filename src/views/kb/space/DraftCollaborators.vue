<template>
  <section
    class="mt-16px border-0 border-t border-solid border-[var(--el-border-color-lighter)] pt-12px"
  >
    <div class="font-medium">草稿协作者</div>
    <p>协作者仍需具备知识库和文档权限。</p>
    <div v-if="users.length" class="mb-8px flex flex-wrap gap-6px">
      <el-tag v-for="item in users" :key="item.id" closable @close="remove(item.id)">
        {{ item.name }}
      </el-tag>
    </div>
    <KbSubjectPicker
      v-model="users"
      inline
      multiple
      scope="NODE_ACL"
      :resource-id="id"
      :organizations="organizations"
      type="USER"
    />
    <el-button
      class="mt-8px"
      size="small"
      :loading="saving"
      :disabled="!loaded || !dirty"
      @click="save"
    >
      保存草稿协作者
    </el-button>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMessage } from '@/hooks/web/useMessage'
import request from '@/config/axios'
import type { KbOrganization } from '@/api/kb/space'
import KbSubjectPicker from './KbSubjectPicker.vue'

const props = defineProps<{ id: number; organizations: KbOrganization[] }>()
const users = ref<{ id: number; name: string }[]>([])
const message = useMessage()
const loaded = ref(false)
const initialIds = ref<number[]>([])
const dirty = computed(
  () =>
    users.value.length !== initialIds.value.length ||
    users.value.some((item) => !initialIds.value.includes(item.id))
)
const saving = ref(false)
watch(
  () => props.id,
  async (id, _, onCleanup) => {
    let current = true
    onCleanup(() => {
      current = false
    })
    loaded.value = false
    const ids = await request.get<number[]>({
      url: '/kb/document/draft-collaborators',
      params: { id }
    })
    if (!current) return
    initialIds.value = ids
    users.value = ids.map((id) => ({ id, name: '账号 ' + id }))
    loaded.value = true
  },
  { immediate: true }
)
function remove(id: number) {
  users.value = users.value.filter((item) => item.id !== id)
}
async function save() {
  saving.value = true
  try {
    const userIds = users.value.map((item) => item.id)
    await request.put({
      url: '/kb/document/draft-collaborators',
      params: { id: props.id },
      data: { userIds }
    })
    initialIds.value = userIds
    message.success('已保存草稿协作者')
  } finally {
    saving.value = false
  }
}
</script>
