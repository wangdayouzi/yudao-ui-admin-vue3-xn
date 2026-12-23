<script setup lang="ts">
defineProps<{
  task: { id: number; name: string; status?: number; parentId?: number }
  meta: { count: number; done: number; collapsed: boolean; nested: boolean }
  editable: boolean
}>()
defineEmits<{ toggle: []; open: []; add: [] }>()
</script>
<template>
  <div class="task-row" :class="{ nested: meta.nested }">
    <button
      type="button"
      v-if="meta.count"
      class="fold"
      :aria-expanded="!meta.collapsed"
      :aria-label="(meta.collapsed ? '展开' : '收起') + task.name + '的子任务'"
      @click.stop="$emit('toggle')"
    >
      <Icon :icon="meta.collapsed ? 'ep:arrow-right' : 'ep:arrow-down'" :size="14" />
    </button>
    <span v-else class="fold">{{ task.parentId ? '↳' : '' }}</span>
    <button
      type="button"
      class="title"
      :title="task.name"
      :class="{ done: task.status === 3 && !meta.count }"
      @click.stop="$emit('open')"
      >{{ task.name }}</button
    >
    <button
      type="button"
      v-if="meta.count"
      class="count"
      title="当前结果中已完成的子任务 / 子任务数"
      @click.stop="$emit('toggle')"
      >子任务 {{ meta.done }}/{{ meta.count }}</button
    >
    <el-button
      v-if="editable && !task.parentId"
      v-hasPermi="['pms:pm:work-item:create']"
      link
      class="add-child"
      type="primary"
      size="small"
      @click.stop="$emit('add')"
      >＋ 子任务</el-button
    >
  </div>
</template>
<style scoped>
.task-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.nested {
  padding-left: 24px;
}
button:where(:not(.el-button)) {
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
  font: inherit;
  padding: 0;
}
.fold {
  width: 18px;
  flex: none;
  display: inline-flex;
  justify-content: center;
  color: var(--el-text-color-secondary);
}
button.title {
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  color: var(--el-text-color-primary);
}
button.title.done {
  color: var(--el-text-color-secondary);
  text-decoration: line-through;
}
button.count {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  border-radius: 4px;
  background: var(--el-fill-color);
  padding: 0 5px;
  flex: none;
}
.add-child {
  flex: none;
  margin-left: auto;
  color: var(--el-text-color-secondary);
}
.task-row:hover .add-child,
.add-child:focus-visible {
  color: var(--el-color-primary);
}
button:hover {
  color: var(--el-color-primary) !important;
}
</style>
