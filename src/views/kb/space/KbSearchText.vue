<template>
  <span>
    <template v-for="(part, index) in parts" :key="index">
      <mark v-if="part.match">{{ part.text }}</mark>
      <template v-else>{{ part.text }}</template>
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { kbSearchPattern } from './kbSearchMatch'

const props = defineProps<{ text: string; keyword?: string; words?: string[] }>()
const parts = computed(() => {
  const pattern = kbSearchPattern(props.keyword, props.words)
  if (!pattern) return [{ text: props.text, match: false }]
  const result: { text: string; match: boolean }[] = []
  let end = 0
  for (const hit of props.text.matchAll(pattern)) {
    result.push({ text: props.text.slice(end, hit.index), match: false })
    result.push({ text: hit[0], match: true })
    end = hit.index + hit[0].length
  }
  result.push({ text: props.text.slice(end), match: false })
  return result
})
</script>

<style scoped>
mark {
  color: #312300;
  background-color: #ffe08a;
}
</style>
