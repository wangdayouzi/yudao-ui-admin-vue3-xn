<script setup lang="ts">
const props = defineProps<{ color?: string; type?: number; name?: string }>()
const tone = computed(() => {
  if (props.color && /^#[a-f0-9]{6}$/i.test(props.color)) return props.color
  if (props.type === 3) return '#269568'
  if (props.type === 1) return '#94a3b8'
  return '#4684d9'
})
</script>
<template>
  <i class="status-dot" aria-hidden="true" :style="{ backgroundColor: tone }"></i>
</template>
<style scoped>
.status-dot {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  vertical-align: middle;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 8%);
}
</style>
