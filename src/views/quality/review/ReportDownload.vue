<script setup lang="ts">
import type { Row } from '@/api/quality'
import { downloadReport } from '@/api/quality'
import { useQualityTenant } from '../useQualityTenant'
const isCurrent = useQualityTenant()
const props = defineProps<{ report: Row; versionId?: number; versionNo?: number; link?: boolean }>()
const busy = ref(false)
async function save(format: 'docx' | 'pdf') {
  if (!isCurrent() || busy.value) return
  busy.value = true
  try {
    await downloadReport(format, props.report, props.versionId, props.versionNo)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <el-dropdown trigger="click" :disabled="busy" @command="save">
    <el-button :link="link" type="primary" :loading="busy"
      >{{ versionId ? '下载该版' : '下载' }}<Icon icon="ep:arrow-down"
    /></el-button>
    <template #dropdown
      ><el-dropdown-menu>
        <el-dropdown-item command="docx">下载 Word</el-dropdown-item>
        <el-dropdown-item command="pdf">下载 PDF</el-dropdown-item>
      </el-dropdown-menu></template
    >
  </el-dropdown>
</template>
