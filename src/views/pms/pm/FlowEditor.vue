<script setup lang="ts">
import type { PmsProjectTemplateSaveStatusTemplateReqVO } from '@/api/pms/pm/project/template'
type Row = Partial<PmsProjectTemplateSaveStatusTemplateReqVO> & {
  handlerUserId?: number
  id?: number
  count?: number
  replacement?: number
}
import { ProjectMemberSelect } from '@/views/pms/pm/project/components'
const props = defineProps<{ projectId?: number }>()
const fixed = reactive(new Set<string>())
function mode(row: Row) {
  if (!row.review) return 'owner'
  return row.handlerUserId || row.handlerRole != null || fixed.has(row.code!) ? 'project' : 'task'
}
function change(row: Row, value: string) {
  row.review = value !== 'owner'
  row.handlerUserId = undefined
  row.handlerRole = !props.projectId && value === 'project' ? '' : undefined
  if (value === 'project') fixed.add(row.code!)
  else fixed.delete(row.code!)
}
function validate() {
  return rows.value.find(
    (x) =>
      !x.replacement &&
      mode(x) === 'project' &&
      (props.projectId ? !x.handlerUserId : !x.handlerRole?.trim())
  )?.name
}
defineExpose({ validate })
const rows = defineModel<Row[]>({ required: true })
function add() {
  const code = 't' + Date.now().toString(36) + rows.value.length
  rows.value.push({
    code,
    boardCode: code,
    name: '',
    color: '#3976d2',
    workItemType: 3,
    sort: rows.value.length * 10,
    statusType: 2,
    defaultStatus: false
  })
}
function mark(row: Row) {
  rows.value.forEach((r) => (r.defaultStatus = r === row))
}
function up(i: number) {
  rows.value.splice(i - 1, 0, ...rows.value.splice(i, 1))
}
</script>
<template>
  <p class="text-gray-500"
    >默认由任务负责人处理。进入指定状态时才转交，离开后按下一状态重新确定处理人。流转目标留空表示不限。</p
  >
  <div v-for="(row, i) in rows" :key="row.code" class="flow-row">
    <el-color-picker v-model="row.color" />
    <el-input v-model="row.name" maxlength="50" placeholder="状态名称" />
    <el-select
      v-model="row.statusType"
      @change="change(row, 'owner')"
      :disabled="!!row.id || row.defaultStatus"
    >
      <el-option
        v-for="(label, j) in ['未开始', '进行中', '已完成']"
        :key="j"
        :label="label"
        :value="j + 1"
      />
    </el-select>
    <el-checkbox
      :model-value="row.defaultStatus"
      :disabled="row.statusType !== 1 || !!row.replacement"
      @change="mark(row)"
      >默认</el-checkbox
    >
    <div
      class="handler"
      :title="row.count ? '已有任务，移出任务后可修改规则。更换人员可使用成员交接。' : ''"
    >
      <template v-if="row.statusType === 2">
        <el-select
          :model-value="mode(row)"
          :disabled="!!row.replacement || !!row.count"
          @change="change(row, $event)"
        >
          <el-option label="任务负责人" value="owner" />
          <el-option :label="projectId ? '项目统一指定' : '指定项目角色'" value="project" />
          <el-option label="每个任务指定" value="task" />
        </el-select>
        <template v-if="mode(row) === 'project'">
          <ProjectMemberSelect
            v-if="projectId"
            :project-id="projectId"
            v-model="row.handlerUserId"
            writable-only
            :disabled="!!row.count"
            placeholder="选择处理人"
          />
          <el-input v-else v-model="row.handlerRole" placeholder="例如 采购员" maxlength="50" />
        </template>
      </template>
      <small v-else>{{ row.statusType === 3 ? '结束处理' : '任务负责人' }}</small>
    </div>
    <el-select
      multiple
      collapse-tags
      :model-value="row.allowedNext?.split(',').filter(Boolean) || []"
      placeholder="流转目标"
      @update:model-value="row.allowedNext = $event.join(',')"
    >
      <el-option
        v-for="other in rows.filter((x) => x !== row && !x.replacement)"
        :key="other.code"
        :value="other.code!"
        :label="other.name"
      />
    </el-select>
    <el-button :disabled="!i" @click="up(i)">上移</el-button>
    <el-select
      v-if="row.id"
      v-model="row.replacement"
      clearable
      :disabled="row.defaultStatus || (!!row.review && !!row.count)"
      :placeholder="row.review && row.count ? '请先移出关联任务' : '停用并转移 ' + row.count + ' 项'"
    >
      <el-option
        v-for="other in rows.filter(
          (x) => x.id && !x.review && x !== row && !x.replacement && x.statusType === row.statusType
        )"
        :key="other.code"
        :value="other.id!"
        :label="other.name"
      />
    </el-select>
    <el-button v-else link type="danger" :disabled="row.defaultStatus" @click="rows.splice(i, 1)"
      >移除</el-button
    >
  </div>
  <el-button plain @click="add">添加状态</el-button>
</template>

<style scoped>
.flow-row {
  display: grid;
  grid-template-columns:
    34px minmax(105px, 1fr) 100px 56px minmax(145px, 1.1fr) minmax(124px, 1fr)
    62px minmax(128px, 1fr);
  gap: 8px;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.handler {
  display: grid;
  gap: 6px;
}
.handler small {
  color: var(--el-text-color-secondary);
}
@media (max-width: 1400px) {
  .flow-row {
    grid-template-columns: 34px minmax(130px, 1fr) 105px minmax(128px, 1fr);
  }
}
</style>
