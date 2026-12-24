<script setup lang="ts">
import type { Field } from './fields'
import FieldValues from './FieldValues.vue'
defineProps<{ showHeader?: boolean }>()
const model = defineModel<string>()
const rows = ref<Field[]>([])
watch(
  model,
  (raw) => {
    if (raw !== JSON.stringify(rows.value)) rows.value = JSON.parse(raw || '[]')
  },
  { immediate: true }
)
watch(
  rows,
  (list) => {
    model.value = JSON.stringify(list)
  },
  { deep: true }
)
const types = {
  text: '单行文本',
  memo: '多行文本',
  number: '小数',
  integer: '整数',
  date: '日期',
  one: '单选',
  many: '多选',
  bool: '是否',
  user: '人员',
  dept: '部门'
}
const key = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2)
function add() {
  rows.value.push({
    id: key(),
    name: '',
    type: 'text',
    scope: 'project',
    required: 'optional',
    options: []
  })
}
function move(i: number) {
  rows.value.splice(i - 1, 0, ...rows.value.splice(i, 1))
}
</script>
<template>
  <section>
    <div v-if="showHeader" class="flex items-center justify-between mb-12px">
      <h4 class="m-0"
        >自定义字段<span v-if="rows.length">（{{ rows.length }}）</span></h4
      >
      <el-button type="primary" plain @click="add">添加字段</el-button>
    </div>
    <div v-for="(f, i) in rows" :key="f.id" class="mb-12px border-b pb-10px">
      <div class="flex gap-6px">
        <el-input v-model="f.name" placeholder="字段名称" maxlength="80" />
        <el-select
          v-model="f.scope"
          @change="
            () => {
              f.required = 'optional'
              f.selectedOnly = false
            }
          "
          ><el-option label="项目" value="project" /><el-option label="任务" value="task"
        /></el-select>
        <el-select
          v-model="f.type"
          @change="
            () => {
              f.initial = undefined
              f.options = []
            }
          "
          ><el-option v-for="(name, id) in types" :key="id" :label="name" :value="id"
        /></el-select>
        <el-select v-model="f.required"
          ><el-option label="选填" value="optional" /><el-option
            label="创建必填"
            value="create" /><el-option
            v-if="f.scope === 'task'"
            label="转交前必填"
            value="review" /><el-option v-if="f.scope === 'task'" label="完成必填" value="done"
        /></el-select>
        <el-button :disabled="!i" @click="move(i)">上移</el-button>
        <el-checkbox v-model="f.disabled">停用</el-checkbox>
      </div>
      <el-input v-model="f.help" placeholder="填写说明（可选）" class="my-6px" />
      <el-checkbox v-if="f.scope === 'task'" v-model="f.searchable">可筛选</el-checkbox
      ><el-checkbox v-if="f.scope === 'task'" v-model="f.exportable">可导出</el-checkbox>
      <el-checkbox v-model="f.managerOnly">仅项目管理员可见</el-checkbox>
      <el-checkbox v-if="f.scope === 'task'" v-model="f.selectedOnly">仅指定任务</el-checkbox>
      <template v-if="['one', 'many'].includes(f.type)">
        <div v-for="o in f.options" :key="o.id" class="flex gap-10px"
          ><el-input v-model="o.name" placeholder="选项名称" /><el-checkbox v-model="o.disabled"
            >停用选项</el-checkbox
          ></div
        >
        <el-button link type="primary" @click="(f.options ||= []).push({ id: key(), name: '' })"
          >新增选项</el-button
        >
      </template>
      <FieldValues
        v-if="!f.disabled && !['user', 'dept'].includes(f.type)"
        scope="project"
        :schema="
          JSON.stringify([
            { ...f, scope: 'project', selectedOnly: false, name: '默认值', required: 'optional' }
          ])
        "
        :model-value="JSON.stringify({ [f.id]: f.initial })"
        @update:model-value="f.initial = JSON.parse($event || '{}')[f.id]"
      />
    </div>
    <el-button v-if="!showHeader" type="primary" plain @click="add">添加字段</el-button>
  </section>
</template>
