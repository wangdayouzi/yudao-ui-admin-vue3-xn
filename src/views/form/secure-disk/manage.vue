<template>
  <ContentWrap>
    <div class="mb-4">
      <p class="m-0 text-sm text-gray-500"
        >按目录配置固定权限。实验员选择目录后，表单按规则自动勾选。</p
      >
    </div>
    <el-tabs v-model="tab">
      <el-tab-pane label="目录与权限" name="rules">
        <div class="mb-3 flex flex-wrap items-center gap-2">
          <el-input
            v-model.trim="query"
            clearable
            placeholder="搜索分类、仪器或路径"
            class="!w-72"
          />
          <el-select v-model="categoryFilter" placeholder="全部分类" clearable class="!w-40">
            <el-option v-for="item in categories" :key="item" :label="item" :value="item" />
          </el-select>
          <el-select v-model="statusFilter" class="!w-28">
            <el-option label="全部状态" value="all" />
            <el-option label="已启用" value="enabled" />
            <el-option label="已停用" value="disabled" />
          </el-select>
          <el-button type="primary" class="ml-auto" @click="edit()">新增规则</el-button>
        </div>
        <el-table
          :data="visibleRules"
          v-loading="loading"
          row-key="id"
          empty-text="没有符合条件的规则"
        >
          <el-table-column prop="category" label="共享分类" width="125" />
          <el-table-column prop="instrument" label="仪器或用途" min-width="130" />
          <el-table-column prop="path" label="目录规则" min-width="260" show-overflow-tooltip />
          <el-table-column label="目录权限" min-width="190">
            <template #default="{ row }">
              <span class="text-sm">{{ row.permissions.map(permissionName).join('、') }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="95">
            <template #default="{ row }">
              <el-tag :type="row.enabled ? 'success' : 'info'" size="small">{{
                row.enabled ? '已启用' : '已停用'
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="busy" @click="edit(row)">编辑</el-button>
              <el-button link :disabled="busy" @click="toggle(row)">{{
                row.enabled ? '停用' : '启用'
              }}</el-button>
              <el-button link type="danger" :disabled="busy" @click="remove(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
        <el-pagination
          class="mt-4"
          v-model:current-page="rulePage"
          :page-size="15"
          :total="filteredRules.length"
          layout="total, prev, pager, next"
        />
      </el-tab-pane>
      <el-tab-pane v-if="site?.site === 'SHANGHAI'" label="表单仪器" name="instruments">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p class="m-0">新增时填写仪器对应的目录和权限。规则启用后，可在这里调整表单显示名称和顺序。</p>
          <el-button type="primary" :disabled="busy" @click="edit()">新增仪器</el-button>
        </div>
        <el-table :data="instrumentOptions" row-key="instrument">
          <el-table-column prop="instrument" label="规则中的仪器或用途" min-width="180" />
          <el-table-column label="表单显示名称" min-width="200">
            <template #default="{ row }">
              <el-input v-model.trim="row.label" aria-label="表单显示名称" maxlength="128" />
            </template>
          </el-table-column>
          <el-table-column label="顺序" width="150">
            <template #default="{ row }">
              <el-input-number v-model="row.sortOrder" aria-label="顺序" :min="0" :max="2147483647" :precision="0" />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="90">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="busy || !row.label || row.sortOrder == null" @click="saveInstrument(row)">
                保存
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
      <el-tab-pane label="表单模板" name="template">
        <p v-if="site?.site === 'SHANGHAI'"
          >系统内置上海 FORM-SOP-IT-001A V2 动态模板。自定义 DOCX 使用 <code v-pre>{{ instrument_options }}</code> 插入仪器列表。</p
        >
        <template v-else-if="site?.site === 'NINGBO'">
          <p>{{
            site.templateReady ? '已配置宁波模板' : '尚未配置宁波模板，上传后可生成 PDF。'
          }}</p>
          <p
            >请在宁波正式 DOCX
            中保留项目号、账号、仪器或用途、目录、权限和纸质表单号对应的填表占位符。</p
          >
        </template>
        <input type="file" accept=".docx" :disabled="busy" @change="upload" />
      </el-tab-pane>
      <el-tab-pane label="表单流水" name="numbering">
        <p class="text-gray-500"
          >流水由部署 SQL 初始化。可在「安全盘申请」确认表单和导出操作日志。</p
        >
        <el-table :data="numbering">
          <el-table-column prop="issue_year" label="年份" />
          <el-table-column prop="next_no" label="下一流水" />
          <el-table-column prop="version" label="表单版本" />
          <el-table-column prop="source" label="编号来源" />
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </ContentWrap>
  <Dialog v-model="visible" :title="rule.id ? '编辑目录规则' : '新增目录规则'" width="860px">
    <el-form
      ref="ruleFormRef"
      :model="rule"
      :rules="ruleFormRules"
      label-width="120px"
      :disabled="busy"
      @submit.prevent
    >
      <el-form-item label="共享分类"
        ><el-input v-model.trim="rule.category" maxlength="64"
      /></el-form-item>
      <el-form-item label="仪器或用途"
        ><el-input v-model.trim="rule.instrument" maxlength="128"
      /></el-form-item>
      <el-form-item label="目录规则"
        ><el-input v-model.trim="rule.path" maxlength="512" placeholder="项目号占位符用 {project}"
      />
        <div v-if="rule.pathEditable" class="text-sm text-gray-500">
          申请人可以填写完整 UNC 路径，权限沿用本规则。
        </div>
      </el-form-item>
      <el-form-item label="示例项目号"><el-input v-model.trim="preview" /></el-form-item>
      <el-form-item label="路径预览"
        ><span class="break-all">{{
          rule.path.split('{project}').join(preview)
        }}</span></el-form-item
      >
      <el-form-item label="目录权限" prop="permissions">
        <el-checkbox-group v-model="rule.permissions" class="grid w-full gap-3 sm:grid-cols-2">
          <div>
            <div class="font-medium">读取</div>
            <el-checkbox
              v-for="code in readPermissionCodes"
              :key="code"
              :value="code"
              class="!mr-0 !flex"
            >
              {{ permissionName(code) }}
              <span :title="permissionLabel(code)" class="ml-1 text-gray-500">{{
                permissionLabel(code).split(' · ')[1]
              }}</span>
            </el-checkbox>
          </div>
          <div>
            <div class="font-medium">写入</div>
            <el-checkbox
              v-for="code in writePermissionCodes"
              :key="code"
              :value="code"
              class="!mr-0 !flex"
            >
              {{ permissionName(code) }}
              <span :title="permissionLabel(code)" class="ml-1 text-gray-500">{{
                permissionLabel(code).split(' · ')[1]
              }}</span>
            </el-checkbox>
          </div>
        </el-checkbox-group>
      </el-form-item>
      <el-form-item label="允许修改路径"><el-switch v-model="rule.pathEditable" /></el-form-item>
      <el-form-item label="启用"><el-switch v-model="rule.enabled" /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="busy" @click="save">保存</el-button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import type { FormInstance, FormRules } from 'element-plus'
import {
  permissionLabel,
  permissionName,
  readPermissionCodes,
  writePermissionCodes
} from './permissions'
import { diskApi, type DiskRule, type InstrumentOption, type Numbering, type SecureDiskSite } from '@/api/form/secureDisk'

defineOptions({ name: 'SecureDiskManage' })
const message = useMessage()
const tab = ref('rules')
const rules = ref<DiskRule[]>([])
const site = ref<SecureDiskSite>()
const numbering = ref<Numbering[]>([])
const instrumentOptions = ref<InstrumentOption[]>([])
const busy = ref(false)
const visible = ref(false)
const preview = ref('SH25BAS0664')
const ruleFormRef = ref<FormInstance>()
const ruleFormRules: FormRules<DiskRule> = {
  category: [{ required: true, message: '请输入共享分类', trigger: 'blur' }],
  instrument: [{ required: true, message: '请输入仪器或用途', trigger: 'blur' }],
  path: [{ required: true, message: '请输入目录规则', trigger: 'blur' }],
  permissions: [{ type: 'array', required: true, message: '请选择至少一项权限', trigger: 'change' }]
}
const rule = ref<DiskRule>({
  category: '',
  instrument: '',
  path: '',
  permissions: [],
  enabled: true,
  pathEditable: false
})

const loading = ref(false)
const query = ref('')
const categoryFilter = ref('')
const statusFilter = ref('all')
const rulePage = ref(1)
const categories = computed(() => [...new Set(rules.value.map((item) => item.category))])
const filteredRules = computed(() => {
  const keyword = query.value.toLowerCase()
  return rules.value.filter(
    (item) =>
      (!categoryFilter.value || item.category === categoryFilter.value) &&
      (statusFilter.value === 'all' || item.enabled === (statusFilter.value === 'enabled')) &&
      [item.category, item.instrument, item.path].some((value) =>
        value.toLowerCase().includes(keyword)
      )
  )
})
const visibleRules = computed(() =>
  filteredRules.value.slice((rulePage.value - 1) * 15, rulePage.value * 15)
)
watch([query, categoryFilter, statusFilter], () => {
  rulePage.value = 1
})
watch(
  () => filteredRules.value.length,
  (length) => {
    rulePage.value = Math.min(rulePage.value, Math.max(1, Math.ceil(length / 15)))
  }
)

async function load() {
  loading.value = true
  try {
    const [result, siteInfo] = await Promise.all([diskApi.settings(), diskApi.site()])
    site.value = siteInfo
    rules.value = result.rules
    numbering.value = result.numbering
    instrumentOptions.value = result.instruments
  } finally {
    loading.value = false
  }
}
async function saveInstrument(option: InstrumentOption) {
  if (busy.value) return
  busy.value = true
  try {
    await diskApi.saveInstrumentOption(option)
    message.success('仪器显示设置已保存')
  } finally {
    busy.value = false
  }
}
async function toggle(item: DiskRule) {
  busy.value = true
  try {
    await diskApi.save({ ...item, enabled: !item.enabled })
    await load()
    message.success(item.enabled ? '规则已停用' : '规则已启用')
  } finally {
    busy.value = false
  }
}
async function remove(item: DiskRule) {
  if (!item.id) return
  try {
    await message.confirm(
      `删除「${item.category} / ${item.instrument}」的这条目录规则？已提交申请仍可查看和下载。`
    )
  } catch {
    return
  }
  busy.value = true
  try {
    await diskApi.remove(item.id)
    await load()
    message.success('规则已删除')
  } finally {
    busy.value = false
  }
}
watch(tab, (value) => {
  if (value === 'numbering') void load()
})
async function edit(value?: DiskRule) {
  rule.value = value
    ? { ...value, permissions: [...value.permissions] }
    : { category: '', instrument: '', path: '', permissions: [], enabled: true, pathEditable: false }
  visible.value = true
  await nextTick()
  ruleFormRef.value?.clearValidate()
}
async function save() {
  if (
    busy.value ||
    !ruleFormRef.value ||
    !(await ruleFormRef.value.validate().catch(() => false)) ||
    busy.value
  )
    return
  if (
    rule.value.enabled &&
    !rule.value.path.startsWith('\\\\')
  ) {
    message.warning('请填写完整的 UNC 目录后启用规则')
    return
  }
  if (rule.value.enabled && rule.value.path.includes('......') && !rule.value.pathEditable) {
    message.warning('含 ...... 的目录规则须开启「允许修改路径」')
    return
  }
  busy.value = true
  try {
    await diskApi.save(rule.value)
    visible.value = false
    message.success('规则已保存')
    await load()
  } finally {
    busy.value = false
  }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  busy.value = true
  try {
    const data = new FormData()
    data.append('file', file)
    await diskApi.upload(data)
    site.value = await diskApi.site()
    message.success('模板已通过生成验证并保存')
  } finally {
    input.value = ''
    busy.value = false
  }
}
onMounted(load)
</script>
