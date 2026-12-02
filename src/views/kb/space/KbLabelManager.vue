<template>
  <div v-if="showDocuments" class="mb-10px flex items-center justify-between gap-8px">
    <span class="font-600">标签</span>
    <el-button link type="primary" @click="open()">新建标签</el-button>
  </div>
  <el-input
    v-if="showDocuments"
    v-model="keyword"
    class="mb-10px"
    placeholder="搜索标签名称"
    clearable
  />
  <div v-if="showDocuments" v-loading="loading">
    <button
      type="button"
      class="kb-label-option w-full"
      :class="{ 'is-selected': !selectedLabel }"
      :aria-pressed="!selectedLabel"
      @click="emit('filter', '')"
    >
      全部文档
    </button>
    <el-scrollbar v-if="filtered.length" max-height="calc(100vh - 320px)">
      <div v-for="label in filtered" :key="label.id" class="flex min-w-0 items-center gap-4px">
        <button
          type="button"
          class="kb-label-option min-w-0 flex-1"
          :class="{ 'is-selected': selectedLabel === label.name }"
          :aria-pressed="selectedLabel === label.name"
          :title="label.name"
          @click="emit('filter', label.name)"
        >
          <KbLabelBadge :name="label.name" :color="label.color || defaultColor" />
        </button>
        <el-dropdown trigger="click">
          <el-button link :aria-label="'操作标签 ' + label.name">
            <Icon icon="ep:more-filled" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item @click="open(label)">编辑</el-dropdown-item>
              <el-dropdown-item @click="remove(label)">删除</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </el-scrollbar>
    <el-empty v-else-if="!loading" :image-size="56" :description="keyword ? '没有匹配的标签' : '还没有标签'" />
  </div>
  <div v-if="!showDocuments" class="mb-12px flex flex-wrap items-center gap-8px">
    <el-input v-model="keyword" class="!w-220px" placeholder="搜索标签名称" clearable />
    <el-button type="primary" @click="open()">新建标签</el-button>
  </div>
  <el-table
    v-if="!showDocuments"
    v-loading="loading"
    :data="filtered"
    :empty-text="keyword ? '没有匹配的标签' : '还没有标签'"
  >
    <el-table-column label="标签">
      <template #default="{ row }">
        <KbLabelBadge :name="row.name" :color="row.color || defaultColor" />
      </template>
    </el-table-column>
    <el-table-column label="操作" width="210">
      <template #default="{ row }">
        <el-button link type="primary" @click="open(row)">编辑</el-button>
        <el-button link type="danger" @click="remove(row)">删除</el-button>
      </template>
    </el-table-column>
  </el-table>

  <Dialog v-model="formOpen" :title="editingId ? '编辑标签' : '新建标签'" width="420px">
    <el-form label-width="80px" @submit.prevent="save">
      <el-form-item label="名称" required>
        <el-input v-model="name" maxlength="64" placeholder="请输入标签名称" />
      </el-form-item>
      <el-form-item label="颜色">
        <div class="flex w-full flex-wrap items-center gap-8px">
          <button
            v-for="preset in palette"
            :key="preset.value"
            type="button"
            class="h-28px w-28px cursor-pointer rounded-full border border-solid border-[var(--el-border-color)]"
            :class="{ 'kb-preset-selected': color?.toUpperCase() === preset.value }"
            :style="{ backgroundColor: preset.value }"
            :aria-label="preset.name"
            :aria-pressed="color?.toUpperCase() === preset.value"
            :title="preset.name"
            @click="color = preset.value"
          ></button>
        </div>
        <div class="mt-12px flex items-center gap-8px">
          <el-color-picker v-model="color" color-format="hex" aria-label="自定义标签颜色" />
          <KbLabelBadge :name="name.trim() || '标签预览'" :color="color || defaultColor" />
        </div>
      </el-form-item>
      <el-form-item>
        <el-button @click="formOpen = false">取消</el-button>
        <el-button type="primary" native-type="submit" :loading="saving">保存</el-button>
      </el-form-item>
    </el-form>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { deleteLabel, listLabels, saveLabel, type Label } from '@/api/kb/workspace'
import { useMessage } from '@/hooks/web/useMessage'
import KbLabelBadge from './KbLabelBadge.vue'

const props = defineProps<{ spaceId: number; showDocuments?: boolean; selectedLabel?: string }>()
const emit = defineEmits<{ filter: [label: string] }>()
const message = useMessage()
const defaultColor = '#409EFF'
const palette = [
  { name: '蓝色', value: defaultColor },
  { name: '绿色', value: '#67C23A' },
  { name: '橙色', value: '#E6A23C' },
  { name: '红色', value: '#F56C6C' },
  { name: '灰色', value: '#909399' },
  { name: '紫色', value: '#9254DE' },
  { name: '青色', value: '#13A8A8' }
]
const labels = ref<Label[]>([])
const loading = ref(false)
const saving = ref(false)
const formOpen = ref(false)
const editingId = ref<number>()
const keyword = ref('')
const name = ref('')
const color = ref<string | null>(defaultColor)
const filtered = computed(() =>
  labels.value.filter((label) =>
    label.name.toLowerCase().includes(keyword.value.trim().toLowerCase())
  )
)

async function reload() {
  loading.value = true
  try {
    labels.value = await listLabels(props.spaceId)
  } finally {
    loading.value = false
  }
}

function open(label?: Label) {
  editingId.value = label?.id
  name.value = label?.name ?? ''
  color.value = label?.color || defaultColor
  formOpen.value = true
}

async function save() {
  if (saving.value) return
  if (!name.value.trim()) {
    message.warning('请输入标签名称')
    return
  }
  saving.value = true
  try {
    const previous = labels.value.find((label) => label.id === editingId.value)
    const nextName = name.value.trim()
    await saveLabel(
      props.spaceId,
      { name: nextName, color: color.value || defaultColor },
      editingId.value
    )
    formOpen.value = false
    message.success('已保存标签')
    if (previous?.name && props.selectedLabel === previous.name && previous.name !== nextName) {
      emit('filter', nextName)
    }
    await reload()
  } finally {
    saving.value = false
  }
}

async function remove(label: Label) {
  try {
    await message.confirm('删除标签「' + label.name + '」及文档上的该标签？')
  } catch {
    return
  }
  await deleteLabel(props.spaceId, label.id)
  message.success('已删除标签')
  if (props.selectedLabel === label.name) emit('filter', '')
  await reload()
}

onMounted(reload)
</script>

<style scoped>
.kb-label-option {
  display: flex;
  align-items: center;
  min-height: 34px;
  margin: 2px 0;
  padding: 4px 8px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--el-text-color-regular);
  text-align: left;
  cursor: pointer;
}

.kb-label-option:hover {
  background: var(--el-fill-color-light);
}

.kb-label-option.is-selected {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-weight: 600;
}

.kb-preset-selected {
  outline: 2px solid var(--el-text-color-primary);
  outline-offset: 2px;
}
</style>
