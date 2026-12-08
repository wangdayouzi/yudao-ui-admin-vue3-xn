<template>
  <el-collapse v-if="hasInfo" v-model="expanded" class="mt-16px">
    <el-collapse-item title="文件信息与有效性" name="info">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item v-if="number" label="文档编号">{{ number }}</el-descriptions-item>
        <el-descriptions-item v-if="review" label="有效性">
          {{ review.status ? reviewLabels[review.status] : '未审阅' }}
        </el-descriptions-item>
        <el-descriptions-item v-if="review" label="下次应审">
          {{ review.dueDate ? kbDate(review.dueDate) : '未配置周期' }}
        </el-descriptions-item>
        <el-descriptions-item v-if="publishedAt" label="发布时间">{{
          kbTime(publishedAt)
        }}</el-descriptions-item>
        <el-descriptions-item v-if="versionNo" label="当前版本">v{{ versionNo }}</el-descriptions-item>
        <el-descriptions-item v-if="creator" label="创建人">{{ creator }}</el-descriptions-item>
        <el-descriptions-item v-if="createdAt" label="创建时间">{{ kbTime(createdAt) }}</el-descriptions-item>
        <el-descriptions-item v-for="field in fields" :key="field.code" :label="field.name">
          {{ display(field) }}
        </el-descriptions-item>
        <el-descriptions-item v-if="metadata?.labels.length" label="标签">
          <div class="flex flex-wrap gap-6px">
            <KbLabelBadge
              v-for="label in metadata.labels"
              :key="label"
              :name="label"
              :color="metadata.labelColors?.[label]"
            />
          </div>
        </el-descriptions-item>
      </el-descriptions>
    </el-collapse-item>
  </el-collapse>

  <Dialog
    v-model="editing"
    :title="hasAttributes ? '编辑属性与标签' : '编辑标签'"
    width="700px"
    destroy-on-close
  >
    <el-form label-width="120px" class="kb-metadata-form">
      <DocumentAttributeFields
        v-if="hasAttributes"
        v-model="values"
        :definitions="metadata?.definitions ?? []"
      />
      <el-form-item label="标签">
        <el-select
          v-model="labelList"
          class="!w-full"
          multiple
          filterable
          allow-create
          default-first-option
          :reserve-keyword="false"
          placeholder="选择已有标签，或直接输入新标签"
        >
          <el-option v-for="name in labelOptions" :key="name" :label="name" :value="name" />
        </el-select>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="editing = false">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </Dialog>

  <ReviewDialog ref="reviewDialog" title="有效性审阅" @submitted="refresh" />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ReviewDialog from './ReviewDialog.vue'
import DocumentAttributeFields from './DocumentAttributeFields.vue'
import KbLabelBadge from './KbLabelBadge.vue'
import { useMessage } from '@/hooks/web/useMessage'
import * as api from '@/api/kb/metadata'
import { reviewLabels } from '@/api/kb/metadata'
import type { AttributeDefinition, KbMetadata, ReviewSummary } from '@/api/kb/metadata'
import { listLabels } from '@/api/kb/workspace'
import { checkPermi } from '@/utils/permission'
import { multiText, multiValues } from './kbAttributes'
import { kbDate, kbTime } from './kbTime'

const props = defineProps<{
  id: number
  published: boolean
  canEdit: boolean
  number: string | null
  publishedAt: string | null
  versionNo?: number
  creator?: string
  createdAt?: string | null
  spaceId?: number
}>()
const emit = defineEmits<{ changed: [] }>()
const message = useMessage()
const reviewDialog = ref<InstanceType<typeof ReviewDialog>>()
const metadata = ref<KbMetadata>()
const expanded = ref(['info'])
const review = ref<ReviewSummary>()
const values = ref<Record<string, string>>({})
const labelList = ref<string[]>([])
const labelOptions = ref<string[]>([])
const editing = ref(false)
const saving = ref(false)

const enabledDefinitions = computed(() =>
  (metadata.value?.definitions ?? []).filter((field) => field.enabled !== false)
)
const hasAttributes = computed(() => enabledDefinitions.value.length > 0)
const fields = computed(() =>
  enabledDefinitions.value
    .filter((field) => {
      const value = metadata.value?.values[field.code]
      return field.type === 'MULTISELECT' ? multiValues(value).length > 0 : Boolean(value?.trim())
    })
    .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0))
)

const hasInfo = computed(() =>
  Boolean(
    props.number ||
    props.publishedAt ||
    props.versionNo ||
    props.creator ||
    props.createdAt ||
    review.value ||
    fields.value.length ||
    metadata.value?.labels.length
  )
)

function display(field: AttributeDefinition): string {
  const value = metadata.value?.values[field.code]
  if (field.type === 'MULTISELECT') return multiText(value)
  return value && String(value).trim() ? String(value) : '—'
}

async function edit() {
  if (!metadata.value) return
  values.value = { ...metadata.value.values }
  labelList.value = [...metadata.value.labels]
  labelOptions.value = props.spaceId ? await spaceLabels(props.spaceId) : []
  editing.value = true
}

async function spaceLabels(spaceId: number): Promise<string[]> {
  try {
    return (await listLabels(spaceId)).map((label) => label.name)
  } catch {
    return []
  }
}

async function refresh() {
  const id = props.id
  const [fieldsResult, summary] = await Promise.all([
    api.getMetadata(id),
    props.published && checkPermi(['kb:review:query']) ? api.getReviewSummary(id) : undefined
  ])
  if (id === props.id) {
    metadata.value = fieldsResult
    review.value = summary
    // 文档上已有的标签即使没在库里登记过也要能选中，避免保存时被清掉。
    labelOptions.value = Array.from(new Set([...labelOptions.value, ...fieldsResult.labels]))
  }
}

async function save() {
  if (!metadata.value || saving.value) return
  saving.value = true
  try {
    await api.saveMetadata(props.id, {
      revision: metadata.value.revision,
      values: values.value,
      labels: labelList.value.map((label) => label.trim()).filter(Boolean)
    })
    editing.value = false
    emit('changed')
    await refresh()
    message.success('已保存')
  } finally {
    saving.value = false
  }
}

function openReview() {
  return reviewDialog.value?.open(props.id, props.canEdit)
}

watch(() => [props.id, props.published], refresh, { immediate: true })
defineExpose({
  hasAttributes,
  edit,
  openReview,
  canEditMetadata: computed(() => Boolean(metadata.value) && props.canEdit)
})
</script>

<style lang="scss" scoped>
.kb-metadata-form :deep(.el-form-item__content) {
  min-width: 0;
  width: 100%;
}
</style>
