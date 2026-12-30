<script setup lang="ts">
import type { Row } from '@/api/quality'
import { types } from '@/api/quality'
defineProps<{ rows: Row[] }>()
function position(row: Row) {
  const { beforeNo, afterNo } = row
  if (beforeNo != null && afterNo != null && beforeNo !== afterNo)
    return `第 ${beforeNo} 条 → 第 ${afterNo} 条`
  const index = beforeNo ?? afterNo
  return index == null ? '' : `第 ${index} 条`
}
function show(v: unknown, field: string): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'object')
    return Object.entries(v)
      .map(([k, x]) => k + '：' + show(x, k))
      .join('\n')
  if (typeof v === 'boolean') return v ? '是' : '否'
  if ((field === '类别' || field === '分类') && typeof v === 'string' && Object.hasOwn(types, v))
    return types[v]
  return String(v)
}
</script>
<template>
  <el-table :data="rows" max-height="360" border>
    <el-table-column label="内容" width="170">
      <template #default="{ row }">
        <div>{{ row.section }} · {{ row.field }}</div>
        <div class="position">{{ position(row) }}</div>
      </template>
    </el-table-column>
    <el-table-column label="动作" prop="action" width="72" />
    <el-table-column
      v-for="k in ['before', 'after']"
      :key="k"
      :label="k === 'before' ? '修改前' : '修改后'"
      ><template #default="{ row }"
        ><span style="white-space: pre-wrap">{{ show(row[k], row.field) }}</span></template
      ></el-table-column
    >
  </el-table>
</template>
<style scoped>
.position {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
