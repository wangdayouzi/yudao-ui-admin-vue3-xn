<template>
  <Dialog v-model="definitionsOpen" title="属性与标签" width="780px">
    <el-tabs v-model="settingsTab">
      <el-tab-pane label="自定义属性" name="attributes">
        <el-table :data="definitions" @row-click="selectDefinition">
          <el-table-column prop="name" label="字段名称" />
          <el-table-column label="类型"
            ><template #default="{ row }">{{
              typeLabels[row.type as AttributeType]
            }}</template></el-table-column
          >
          <el-table-column label="启用"
            ><template #default="{ row }">{{
              row.enabled ? '启用' : '停用'
            }}</template></el-table-column
          >
        </el-table>
        <el-button class="mt-10px" @click="selectDefinition()">新增字段</el-button>
        <el-form class="mt-12px" label-width="100px">
          <el-form-item label="字段名称"><el-input v-model="definition.name" /></el-form-item>
          <el-form-item label="字段类型">
            <div class="w-full">
              <el-select v-model="definition.type" :disabled="!!definition.id">
                <el-option
                  v-for="(label, value) in typeLabels"
                  :key="value"
                  :value="value"
                  :label="label"
                />
              </el-select>
              <div
                v-if="definition.id"
                class="mt-4px text-12px text-[var(--el-text-color-secondary)]"
              >
                该属性已有历史值，类型不可修改
              </div>
            </div>
          </el-form-item>
          <el-form-item v-if="['SELECT', 'MULTISELECT'].includes(definition.type)" label="选项">
            <el-input v-model="options" type="textarea" placeholder="每行一个选项" />
          </el-form-item>
          <el-form-item label="设置">
            <el-checkbox v-model="definition.required">发布前必填</el-checkbox>
            <el-checkbox v-model="definition.enabled">启用</el-checkbox>
            <el-input-number v-model="definition.sortOrder" aria-label="排序" />
          </el-form-item>
        </el-form>
        <div class="mt-12px text-right">
          <el-button type="primary" @click="persistDefinition">保存字段</el-button>
        </div>
      </el-tab-pane>

      <el-tab-pane label="标签" name="labels" lazy
        ><KbLabelManager :key="spaceId" :space-id="spaceId"
      /></el-tab-pane>
    </el-tabs>
  </Dialog>

  <Dialog v-model="rulesOpen" title="周期审阅规则" width="740px">
    <el-table :data="rules">
      <el-table-column label="位置"
        ><template #default="{ row }">{{ folderName(row.folderId) }}</template></el-table-column
      >
      <el-table-column prop="intervalMonths" label="周期（月）" />
      <el-table-column prop="remindDays" label="提前提醒（天）" />
      <el-table-column label="钉钉提醒人" min-width="110">
        <template #default="{ row }">{{ row.reminderUserName || '未设置' }}</template>
      </el-table-column>
      <el-table-column label="启用" width="80">
        <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="80">
        <template #default="{ row }">
          <el-button link type="primary" @click="ruleScope = row.folderId ?? 0; selectRule()">编辑</el-button>
        </template>
      </el-table-column>
    </el-table>
    <p class="text-12px text-[var(--el-text-color-secondary)]">一级文件夹规则覆盖知识库默认规则；停用文件夹规则可暂停该范围的周期审阅。</p>
    <el-form class="mt-12px" label-width="140px">
      <el-form-item label="位置">
        <el-select v-model="ruleScope" class="!w-full" @change="selectRule">
          <el-option label="库默认" :value="0" />
          <el-option
            v-for="folder in rootFolders"
            :key="folder.id"
            :label="folder.title"
            :value="folder.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="审阅周期（月）"
        ><el-input-number v-model="rule.intervalMonths" :min="1" :max="120"
      /></el-form-item>
      <el-form-item label="提前提醒（天）"
        ><el-input-number v-model="rule.remindDays" :min="0" :max="365"
      /></el-form-item>
      <el-form-item label="钉钉提醒人">
        <div class="flex flex-wrap items-center gap-8px">
          <el-tag v-if="rule.reminderUserId" closable @close="clearReminderUser">
            {{ rule.reminderUserName || rule.reminderUserId }}
          </el-tag>
          <span v-else>未设置，留空不发送提醒</span>
          <KbSubjectPicker
            scope="REVIEW"
            :resource-id="spaceId"
            :organizations="organizations"
            type="USER"
            label="选择提醒人"
            @choose="selectReminderUser"
          />
        </div>
      </el-form-item>
      <el-form-item label="启用"><el-switch v-model="rule.enabled" /></el-form-item>
    </el-form>
    <template #footer><el-button type="primary" @click="persistRule">保存规则</el-button></template>
  </Dialog>

  <Dialog v-model="workbenchOpen" title="审阅工作台" width="860px">
    <el-checkbox v-model="ownReminders" class="mb-8px mr-12px" @change="openWorkbench"
      >我的提醒</el-checkbox
    >
    <el-checkbox v-if="!ownReminders" v-model="onlyDue" class="mb-8px" @change="openWorkbench"
      >只看已到期和临期</el-checkbox
    >
    <el-table :data="workbench" @row-click="(row) => emit('openDocument', row.nodeId)">
      <el-table-column prop="title" label="文档" min-width="160" />
      <el-table-column prop="number" label="编号" />
      <el-table-column label="到期日期">
        <template #default="{ row }">{{ kbDate(row.dueDate) }}</template>
      </el-table-column>
      <el-table-column label="审阅状态"
        ><template #default="{ row }"
          ><el-tag :type="row.overdue ? 'danger' : 'info'">
            {{ row.status ? reviewLabels[row.status as ReviewResult] : '未审阅' }}
          </el-tag></template
        ></el-table-column
      >
    </el-table>
  </Dialog>
</template>

<script setup lang="ts">
import { kbDate } from './kbTime'
import { useMessage } from '@/hooks/web/useMessage'
import { computed, ref } from 'vue'
import * as api from '@/api/kb/metadata'
import { reviewLabels } from '@/api/kb/metadata'
import type {
  AttributeDefinition,
  AttributeType,
  ReviewResult,
  ReviewRule,
  ReviewSummary
} from '@/api/kb/metadata'
import type { KbNode } from '@/api/kb/node'
import KbLabelManager from './KbLabelManager.vue'
import KbSubjectPicker from './KbSubjectPicker.vue'
import type { KbOrganization } from '@/api/kb/space'

const props = defineProps<{
  spaceId: number
  nodes: KbNode[]
  canManage: boolean
  organizations: KbOrganization[]
}>()
const emit = defineEmits<{ openDocument: [id: number] }>()
const message = useMessage()
const definitionsOpen = ref(false)
const settingsTab = ref<'attributes' | 'labels'>('attributes')
const rulesOpen = ref(false)
const workbenchOpen = ref(false)
const definitions = ref<AttributeDefinition[]>([])
const rules = ref<ReviewRule[]>([])
const workbench = ref<ReviewSummary[]>([])
const onlyDue = ref(true)
const ownReminders = ref(false)
const typeLabels: Record<AttributeType, string> = {
  TEXT: '文本',
  TEXTAREA: '长文本',
  NUMBER: '数字',
  DATE: '日期',
  SELECT: '单选',
  MULTISELECT: '多选',
  USER: '用户 ID'
}
const newDefinition = (): AttributeDefinition => ({
  code: '',
  name: '',
  type: 'TEXT',
  options: [],
  required: false,
  enabled: true,
  sortOrder: 0
})
const definition = ref(newDefinition())
const options = ref('')
const ruleScope = ref(0)
const newRule = (): ReviewRule => ({
  folderId: null,
  intervalMonths: 12,
  remindDays: 30,
  enabled: true
})
const rule = ref(newRule())
const rootFolders = computed(() =>
  props.nodes.filter((node) => node.type === 'FOLDER' && node.parentId == null)
)

function selectDefinition(item?: AttributeDefinition) {
  definition.value = item ? { ...item } : newDefinition()
  options.value = definition.value.options.join('\n')
}

async function openDefinitions() {
  if (!props.canManage) return
  settingsTab.value = 'attributes'
  definitions.value = await api.listDefinitions(props.spaceId)
  selectDefinition()
  definitionsOpen.value = true
}

async function persistDefinition() {
  const item = definition.value
  if (!item.name.trim()) {
    message.warning('请填写属性名称')
    return
  }
  await api.saveDefinition(props.spaceId, {
    ...item,
    // 新建不填编码，由后端按名称生成；编辑时 item.code 原样带回。
    code: item.id ? item.code : '',
    options: ['SELECT', 'MULTISELECT'].includes(item.type)
      ? options.value
          .split('\n')
          .map((option) => option.trim())
          .filter(Boolean)
      : []
  })
  definitions.value = await api.listDefinitions(props.spaceId)
  selectDefinition(
    definitions.value.find((field) =>
      item.id ? field.id === item.id : field.name === item.name.trim()
    )
  )
  message.success('已保存字段')
}

function folderName(id: number | null) {
  return id == null
    ? '库默认'
    : (rootFolders.value.find((folder) => folder.id === id)?.title ?? String(id))
}

function selectReminderUser(user: { id: number; name: string }) {
  rule.value.reminderUserId = user.id
  rule.value.reminderUserName = user.name
}

function clearReminderUser() {
  rule.value.reminderUserId = null
  rule.value.reminderUserName = null
}

function selectRule() {
  const existing = rules.value.find((item) => (item.folderId ?? 0) === ruleScope.value)
  rule.value = existing ? { ...existing } : newRule()
}

async function openRules() {
  if (!props.canManage) return
  rules.value = await api.listReviewRules(props.spaceId)
  selectRule()
  rulesOpen.value = true
}

async function persistRule() {
  await api.saveReviewRule(props.spaceId, { ...rule.value, folderId: ruleScope.value || null })
  await openRules()
  message.success('已保存规则')
}

async function openWorkbench() {
  workbench.value = await (ownReminders.value
    ? api.listReviewReminders(props.spaceId)
    : api.listReviewWorkbench(props.spaceId, onlyDue.value))
  workbenchOpen.value = true
}

/** 入口已收进库详情顶部「更多」，这里只负责对话框与数据加载。 */
defineExpose({ openDefinitions, openRules, openWorkbench })
</script>
