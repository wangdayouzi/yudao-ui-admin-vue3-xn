<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { coverColor, coverIconColor } from './kbCover'

const props = defineProps<{ value: string; image?: string | null; editable?: boolean }>()
const src = computed(() => props.image || '')
const failed = ref(false)
watch(src, () => { failed.value = false })
const trees = [
  'translate(75 85) scale(.55)',
  'translate(87 86) scale(.8)',
  'translate(101 84) scale(1.15)',
  'translate(129 81) scale(.84)',
  'translate(-9 83) scale(.86)',
  'translate(17 89) scale(.54)'
]
</script>

<template>
  <img
    v-if="src && !failed"
    :key="src"
    :src="src"
    alt=""
    loading="lazy"
    class="block shrink-0 rounded-md object-cover"
    @error="failed = true"
  />
  <button
    v-else-if="failed && editable"
    type="button"
    class="rounded-md border border-dashed border-[var(--el-border-color)] bg-transparent text-12px text-[var(--el-color-primary)] cursor-pointer"
    @click="failed = false"
  >
    加载失败，点击重试
  </button>
  <svg
    v-else
    viewBox="0 0 160 96"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    class="block shrink-0 rounded-md"
    :style="{ backgroundColor: coverColor(value) }"
  >
    <g v-if="value === 'BLUE'">
      <path fill="#96d7ff" d="M0 0h160v96H0z" />
      <circle cx="118" cy="31" r="19" fill="#fff5d6" />
      <path fill="#6198de" d="M0 70 37 32l16 14L83 9l44 47 17-12 16 14v38H0z" />
      <path fill="#f4fbff" d="m58 40 25-31 27 29-19-9-4 6-8-10z" />
      <path fill="#3262ab" d="m0 42 55 26 40-21 31 14 34-29v64H0z" />
      <path fill="#173d78" d="M0 61q58 37 160-7v42H0z" />
      <path fill="#80def3" d="M64 74q59 1 14 10T92 96h34q-66-5-29-11t-33-11" />
    </g>
    <g v-else-if="value === 'GREEN'">
      <path fill="#c6eedc" d="M0 0h160v96H0z" />
      <circle cx="57" cy="34" r="23" fill="#fff6bf" />
      <path fill="#83cdb0" d="M0 22q63 58 160-4v78H0z" />
      <path fill="#409e87" d="M0 77Q90 25 160 48v48H0z" />
      <path fill="#11675e" d="M0 43q75 43 160 27v26H0z" />
      <path
        v-for="(tree, i) in trees"
        :key="i"
        :transform="tree"
        fill="#093e40"
        d="M0 0 12-23H6l9-18h-5l10-23 10 23h-5l9 18h-6L40 0z"
      />
      <path fill="#093e40" d="M0 74q72 31 160-7v29H0z" />
    </g>
    <g v-else-if="value === 'AMBER'">
      <path fill="#ffd59d" d="M0 0h160v96H0z" />
      <circle cx="95" cy="46" r="31" fill="#fff4cd" />
      <path fill="#f6a24f" d="M0 50Q92 75 160 29v67H0z" />
      <path fill="#df6539" d="M0 34q51 1 110 45l50-11v28H0z" />
      <path fill="#a43332" d="M0 93Q85 76 160 45v51H0z" />
      <path fill="#642438" d="M0 65q59 4 122 31H0z" />
      <path fill="none" stroke="#783e31" stroke-width="2" d="M24 19q6 0 9 5 3-5 9-5m3 11q5 0 7 4 2-4 7-4" />
    </g>
    <g v-else-if="value === 'SLATE'">
      <path fill="#272851" d="M0 0h160v96H0z" />
      <circle cx="55" cy="45" r="33" fill="#9589e0" />
      <path fill="#c9b8ff" d="M23 37q35 13 57-13l5 9Q61 63 22 49z" />
      <ellipse cx="55" cy="45" rx="58" ry="12" fill="none" stroke="#ffe0a9" stroke-width="4" transform="rotate(-22 55 45)" />
      <circle cx="129" cy="63" r="10" fill="#ffae91" />
      <path fill="white" d="m129 8 2 8 8 2-8 2-2 8-2-8-8-2 8-2zM12 13h3v3h-3zm88 58h4v4h-4zm41-35h3v3h-3zM9 87h3v3H9z" />
    </g>
    <g v-else :fill="coverIconColor(coverColor(value))">
      <circle cx="143" cy="4" r="68" opacity=".12" />
      <path opacity=".16" d="M0 44Q50 91 160 33v63H0z" />
      <path opacity=".22" d="M0 84Q76 34 160 75v21H0z" />
      <path d="M78 37q-10-6-23-5v31q13-1 23 5zm4 0q10-6 23-5v31q-13-1-23 5z" />
    </g>
  </svg>
</template>
