<template>
  <ContentWrap>
    <div class="mb-4">
      <h2 class="m-0 text-lg font-semibold">上海安全盘配置</h2>
      <p class="mb-0 mt-1 text-sm text-gray-500"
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
      <el-tab-pane label="表单模板" name="template">
        <p>系统内置上海 FORM-SOP-IT-001A V2 原模板。需要替换时上传带原占位符的同版 DOCX。</p>
        <input type="file" accept=".docx" :disabled="busy" @change="upload" />
      </el-tab-pane>
      <el-tab-pane label="人员" name="accounts">
        <p class="text-gray-500"
          >绑定人员的 NAS 安全盘账号和域账号。申请页显示绑定信息，并用 NAS 账号填表。</p
        >
        <el-form label-width="120px" class="max-w-2xl">
          <el-form-item label="人员">
            <el-select
              v-model="accountUserId"
              filterable
              remote
              :remote-method="searchAccounts"
              :loading="accountLoading"
              placeholder="搜索姓名或芋道账号"
              class="w-full"
              @change="selectAccount"
            >
              <el-option
                v-for="person in accountOptions"
                :key="person.id"
                :value="person.id"
                :label="`${person.nickname}（${person.username}）`"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="NAS 安全盘账号">
            <el-input v-model.trim="nasAccount" maxlength="100" />
          </el-form-item>
          <el-form-item label="域账号">
            <el-input v-model.trim="domainAccount" maxlength="100" />
          </el-form-item>
          <el-form-item>
            <el-button
              type="primary"
              :loading="busy"
              :disabled="!accountUserId || !nasAccount"
              @click="saveAccount"
              >保存绑定</el-button
            >
          </el-form-item>
        </el-form>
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
      /></el-form-item>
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
import { diskApi, type Person, type DiskRule, type Numbering } from '@/api/form/secureDisk'

defineOptions({ name: 'SecureDiskManage' })
const message = useMessage()
const tab = ref('rules')
const rules = ref<DiskRule[]>([])
const numbering = ref<Numbering[]>([])
const busy = ref(false)
const visible = ref(false)
const preview = ref('SH25BAS0664')
const accountUserId = ref<number>()
const nasAccount = ref('')
const domainAccount = ref('')
const accountOptions = ref<Person[]>([])
const accountLoading = ref(false)
let accountSearchVersion = 0

async function searchAccounts(keyword: string) {
  const version = ++accountSearchVersion
  accountLoading.value = true
  try {
    const people = await diskApi.accountPeople(keyword)
    if (version === accountSearchVersion) {
      const selected = accountOptions.value.filter((person) => person.id === accountUserId.value)
      accountOptions.value = [
        ...new Map([...selected, ...people].map((person) => [person.id, person])).values()
      ]
    }
  } finally {
    if (version === accountSearchVersion) accountLoading.value = false
  }
}

function selectAccount(id: number) {
  const person = accountOptions.value.find((item) => item.id === id)
  nasAccount.value = person?.nas_account ?? ''
  domainAccount.value = person?.domain_account ?? ''
}

async function saveAccount() {
  if (busy.value || !accountUserId.value || !nasAccount.value) return
  if (!/^[a-zA-Z0-9._@-]{1,100}$/.test(nasAccount.value)) {
    message.warning('NAS 账号仅支持字母、数字和 . _ @ -')
    return
  }
  busy.value = true
  try {
    await diskApi.bind({
      userId: accountUserId.value,
      nasAccount: nasAccount.value,
      domainAccount: domainAccount.value
    })
    const person = accountOptions.value.find((item) => item.id === accountUserId.value)
    if (person) {
      person.nas_account = nasAccount.value
      person.domain_account = domainAccount.value
    }
    message.success('账号绑定已保存')
  } finally {
    busy.value = false
  }
}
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
  enabled: true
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
    const result = await diskApi.settings()
    rules.value = result.rules
    numbering.value = result.numbering
  } finally {
    loading.value = false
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
  if (value === 'accounts') void searchAccounts('')
  if (value === 'numbering') void load()
})
async function edit(value?: DiskRule) {
  rule.value = value
    ? { ...value, permissions: [...value.permissions] }
    : { category: '', instrument: '', path: '', permissions: [], enabled: true }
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
    (!rule.value.path.startsWith('\\\\') || rule.value.path.includes('......'))
  ) {
    message.warning('请填写完整的 UNC 目录后启用规则')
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
    message.success('模板已通过生成验证并保存')
  } finally {
    input.value = ''
    busy.value = false
  }
}
onMounted(load)
</script>
