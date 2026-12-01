<template>
  <Dialog v-model="visible" :title="title" width="760px">
    <el-table :data="history">
      <el-table-column label="结论" width="100"
        ><template #default="{ row }">{{
          reviewLabels[row.result as ReviewResult]
        }}</template></el-table-column
      >
      <el-table-column prop="reviewedOn" label="日期" width="120" />
      <el-table-column prop="remark" label="备注" />
    </el-table>
    <el-form
      v-if="active?.canEdit"
      v-hasPermi="['kb:review:submit']"
      class="mt-12px"
      label-width="100px"
    >
      <el-form-item label="审阅结论">
        <el-select v-model="result">
          <el-option
            v-for="(label, value) in reviewLabels"
            :key="value"
            :label="label"
            :value="value"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="备注"
        ><el-input v-model="remark" type="textarea" maxlength="2000"
      /></el-form-item>
      <el-button type="primary" :loading="saving" @click="submit">提交审阅</el-button>
    </el-form>
    <div v-if="hasNext" class="mt-12px flex justify-end"
      ><el-button @click="emit('next')">下一份</el-button></div
    >
  </Dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useMessage } from '@/hooks/web/useMessage'
import {
  listReviewHistory,
  reviewLabels,
  submitReview,
  type ReviewRecord,
  type ReviewResult
} from '@/api/kb/metadata'

defineProps<{ title: string; hasNext?: boolean }>()
const emit = defineEmits<{ submitted: []; next: [] }>()
const message = useMessage()
const visible = ref(false)
const saving = ref(false)
const history = ref<ReviewRecord[]>([])
const result = ref<ReviewResult>('VALID')
const remark = ref('')
const active = ref<{ id: number; canEdit: boolean }>()
let generation = 0

async function open(id: number, canEdit: boolean) {
  const attempt = ++generation
  const rows = await listReviewHistory(id)
  if (attempt !== generation) return
  active.value = { id, canEdit }
  history.value = rows
  result.value = 'VALID'
  remark.value = ''
  visible.value = true
}
async function submit() {
  const item = active.value
  if (!item?.canEdit || saving.value) return
  saving.value = true
  try {
    await submitReview(item.id, { result: result.value, remark: remark.value })
    if (active.value === item) await open(item.id, item.canEdit)
    emit('submitted')
    message.success('已提交审阅')
  } finally {
    saving.value = false
  }
}
defineExpose({ open })
</script>
