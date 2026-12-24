<script setup lang="ts">
import request from '@/config/axios'
import FlowEditor from '../../../FlowEditor.vue'
const props = defineProps<{ projectId: number; projectType: number }>()
const url = '/pms/pm/operations/flow'
const editor = ref<InstanceType<typeof FlowEditor>>()
const rows = ref<any[]>([])
const before = ref<any[]>([])
const message = useMessage()
async function load() {
  before.value = await request.get({ url, params: { projectId: props.projectId } })
  rows.value = JSON.parse(JSON.stringify(before.value))
}
watch(() => props.projectId, load, { immediate: true })
async function save() {
  const missing = editor.value?.validate()
  if (missing) return message.warning('请选择「' + missing + '」的处理人')
  if (rows.value.some((row) => row.replacement))
    await message.confirm('确认停用选中的状态并转移关联任务？')
  await request.post({
    url,
    params: { projectId: props.projectId },
    data: { before: before.value, rows: rows.value }
  })
  await load()
  message.success('任务状态已保存')
}
</script>
<template>
  <FlowEditor ref="editor" :project-id="projectId" v-model="rows" />
  <el-button type="primary" @click="save">保存状态与看板</el-button>
  <el-button @click="load">重新加载</el-button>
</template>
