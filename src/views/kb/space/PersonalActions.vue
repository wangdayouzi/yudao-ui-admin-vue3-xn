<template>
  <el-button
    size="small"
    :loading="busy"
    :disabled="!ready"
    :type="favorite && !follow ? 'warning' : undefined"
    @click="toggle"
  >
    <Icon :icon="favorite ? 'ep:star-filled' : 'ep:star'" class="mr-4px" />
    {{ follow ? (favorite ? '已关注' : '关注') : favorite ? '已收藏' : '收藏' }}
  </el-button>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { isFavorite, markPersonal, type PersonalTarget } from '@/api/kb/workspace'

const props = defineProps<{
  target: PersonalTarget
  id: number
  follow?: boolean
  skipRecent?: boolean
  knownFavorite?: boolean
}>()
const emit = defineEmits<{ favoriteChange: [id: number, selected: boolean] }>()
const favorite = ref(false)
const ready = ref(false)
const busy = ref(false)

watch(
  () => [props.target, props.id] as const,
  async ([target, id], _, cleanup) => {
    let current = true
    cleanup(() => (current = false))
    ready.value = false
    if (!props.skipRecent) void markPersonal(target, id, 'RECENT', true).catch(() => undefined)
    if (props.knownFavorite !== undefined) {
      favorite.value = props.knownFavorite
      ready.value = true
      return
    }
    const selected = await isFavorite(target, id).catch(() => undefined)
    if (!current || selected === undefined) return
    favorite.value = selected
    ready.value = true
  },
  { immediate: true }
)

watch(
  () => props.knownFavorite,
  (selected) => {
    if (selected !== undefined) {
      favorite.value = selected
      ready.value = true
    }
  },
  { immediate: true }
)

async function toggle() {
  const { target, id } = props
  const selected = !favorite.value
  busy.value = true
  try {
    await markPersonal(target, id, 'FAVORITE', selected)
    if (props.target === target && props.id === id) favorite.value = selected
    emit('favoriteChange', id, selected)
  } finally {
    busy.value = false
  }
}
</script>
