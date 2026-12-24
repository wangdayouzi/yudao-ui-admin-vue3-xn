<script setup lang="ts">
import type { Row } from '@/api/quality'
import { types } from '@/api/quality'
defineProps<{ rows: Row[] }>()
function show(v: any): string {
  if (v == null || v === '') return '—'
  if (typeof v === 'object')
    return Object.entries(v)
      .map(([k, x]) => k + '：' + show(x))
      .join('\n')
  if (typeof v === 'boolean') return v ? '是' : '否'
  return types[v] || String(v)
}
</script>
<template>
  <el-table :data="rows" max-height="360" border>
    <el-table-column label="内容" width="150"
      ><template #default="{ row }">{{ row.section }} · {{ row.field }}</template></el-table-column
    >
    <el-table-column label="动作" prop="action" width="72" />
    <el-table-column
      v-for="k in ['before', 'after']"
      :key="k"
      :label="k === 'before' ? '修改前' : '修改后'"
      ><template #default="{ row }"
        ><span style="white-space: pre-wrap">{{ show(row[k]) }}</span></template
      ></el-table-column
    >
  </el-table>
</template>
