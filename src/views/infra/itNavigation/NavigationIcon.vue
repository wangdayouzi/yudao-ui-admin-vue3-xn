<template>
  <img
    v-if="useLogo !== false && url && url !== failedUrl"
    :src="url"
    :width="size"
    :height="size"
    alt=""
    referrerpolicy="no-referrer"
    class="navigation-image"
    @error="failedUrl = url"
  />
  <Icon v-else :icon="name || 'ep:link'" :size="size" :style="{ color: color || undefined }" />
</template>

<script setup lang="ts">
import { ref } from 'vue'

withDefaults(
  defineProps<{
    url?: string | null
    useLogo?: boolean
    name?: string
    color?: string
    size?: number
  }>(),
  {
    useLogo: undefined,
    size: 24
  }
)

const failedUrl = ref<string | null>()
</script>

<style scoped>
.navigation-image {
  flex: none;
  object-fit: contain;
}
</style>
