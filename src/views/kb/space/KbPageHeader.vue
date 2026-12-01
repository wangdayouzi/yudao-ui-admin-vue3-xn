<template>
  <div class="mb-16px flex items-center gap-12px">
    <el-button link title="返回知识库" aria-label="返回知识库" @click="router.push(backTo)">
      <Icon icon="ep:arrow-left" />
    </el-button>
    <h2 class="m-0 text-20px font-600">{{ title }}</h2>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

withDefaults(defineProps<{ title: string; backTo?: string }>(), { backTo: '/kb/space' })
const router = useRouter()
</script>
