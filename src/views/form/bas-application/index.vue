<script setup lang="ts">
import type { FormInstance, FormItemRule, FormRules } from 'element-plus'
import type {
  BasApplication as Application,
  BasApplicationDetails as Details,
  BasApplicationChange as Change,
  BasChangeAction,
  BasStudyType,
  BasMailSettings as MailSettings,
  BasMailRecipient,
  DesignationFormat
} from '@/api/form/bas-application'
import DesignationTemplateDialog from './DesignationTemplateDialog.vue'
import { ElMessageBox } from 'element-plus'
import { getSimpleUserList } from '@/api/system/user'
import { useUserStore } from '@/store/modules/user'
import { getTenantId, getVisitTenantId } from '@/utils/auth'
import * as BasApplicationApi from '@/api/form/bas-application'
import download from '@/utils/download'
import { formatDate } from '@/utils/date'
import { generateUUID } from '@/utils'
import { checkPermi } from '@/utils/permission'

defineOptions({ name: 'BasApplication' })

type Value = string | boolean
interface Field {
  key: string
  label: string
  max?: number
  wide?: boolean
  options?: { label: string; value: Value }[]
}
const yesNo = [
  { label: '是', value: true },
  { label: '否', value: false }
]
const studyTypes = ref<BasStudyType[]>([])
const platforms = ref<string[]>([])
const studyTypeOf = (code?: string) => studyTypes.value.find((type) => type.code === code)
const studyTypeOptions = computed(() =>
  studyTypes.value.map(({ code, name }) => ({ value: code, label: code + ' ' + name }))
)
const fields = computed<Field[]>(() => [
  { key: 'studyTitle', label: '项目名称', max: 300, wide: true },
  {
    key: 'studyType',
    label: '项目类型',
    options: studyTypeOptions.value
  },
  { key: 'sponsorStudyNo', label: '申办方项目号', max: 200 },
  {
    key: 'platform',
    label: '所属平台',
    options: platforms.value.map((value) => ({ label: value, value }))
  },
  { key: 'studyDirector', label: '专题负责人' },
  { key: 'blind', label: '是否涉盲', options: yesNo },
  { key: 'contractNo', label: '合同编号', max: 100 },
  { key: 'methodNo', label: '方法编号', max: 100 },
  {
    key: 'authority',
    label: '监管机构',
    options: ['FDA', 'NMPA', 'NA'].map((value) => ({ label: value, value }))
  },
  { key: 'sponsor', label: '申办方', max: 200 },
  { key: 'analyte', label: '分析物', max: 200 },
  { key: 'compliant', label: '是否依从法规', options: yesNo },
  { key: 'studyNumber', label: '研究编号', max: 100 },
  { key: 'matrixType', label: '基质类型', max: 100 },
  { key: 'geneticResources', label: '是否涉遗', options: yesNo },
  { key: 'notes', label: '备注', max: 2000, wide: true }
])

const message = useMessage()
const formRef = ref<FormInstance>()
const form = ref<Details>({})
const editing = ref<Application>()
const requiresApproval = computed(() => {
  const before = editing.value?.details
  if (!before) return false
  return (
    before.studyType !== form.value.studyType ||
    before.sponsor !== form.value.sponsor ||
    before.sponsorStudyNo !== form.value.sponsorStudyNo ||
    before.blind !== form.value.blind ||
    before.studyDirector !== form.value.studyDirector ||
    before.studyDirectorId !== form.value.studyDirectorId
  )
})
const rows = ref<Application[]>([])
const selected = ref<Application>()
const loading = ref(false)
const submitting = ref(false)
const visible = ref(false)
const directors = ref<{ id: number; name: string }[]>([])
const directorId = ref<number>()
const loadingDirectors = ref(false)
const templateDialog = ref<InstanceType<typeof DesignationTemplateDialog>>()
const designationRequiresSponsor = ref(false)
const designationVisible = ref(false)
const designationRow = ref<Application>()
const designationFormat = ref<DesignationFormat>()
const userStore = useUserStore()
const reviewerName = ref('')
const downloading = ref(false)
const pageNo = ref(1)
const pageSize = ref(20)
const total = ref(0)
interface Filters {
  keyword: string
  studyType?: string
  blind?: boolean
  pending?: boolean
  dateRange?: [string, string]
  applicantId?: number
  director?: string
}
const filters = ref<Filters>({ keyword: '' })
const appliedFilters = ref<Filters>({ keyword: '' })
const canBatchUpdate = checkPermi(['form:bas:batch-update'])
const canCoordinate = computed(() => checkPermi(['form:bas:coordinate']))
const canConfigureMail = checkPermi(['form:bas:mail-config'])
const mailVisible = ref(false)
const mailLoading = ref(false)
const mailSaving = ref(false)
const mailSettings = ref<MailSettings>({ userIds: [] })
const mailPeople = ref<BasMailRecipient[]>([])
const historyVisible = ref(false)
const historyNumber = ref('')
const historyLoading = ref(false)
const historyRows = ref<Change[]>([])
const inboxVisible = ref(false)
const inboxLoading = ref(false)
const inboxRows = ref<Change[]>([])
const inboxPage = ref(1)
const inboxSize = ref(20)
const inboxTotal = ref(0)
const handlingIds = ref(new Set<Change['id']>())
const exporting = ref(false)
const people = ref<{ id: number; name: string }[]>([])
const directorNames = computed(() => [...new Set(people.value.map((person) => person.name))])
const checkedRows = ref<Application[]>([])
const batchRows = ref<Application[]>([])
const batchVisible = ref(false)
const batchSaving = ref(false)
const batchDirectorId = ref<number>()
let requestId = ''

const baseRules: Record<string, FormItemRule[]> = {
  studyTitle: [{ required: true, message: '请填写项目名称' }],
  studyType: [{ required: true, message: '请选择项目类型' }],
  platform: [{ required: true, message: '请选择所属平台' }],
  studyDirector: [{ required: true, message: '请选择专题负责人' }],
  blind: [{ required: true, type: 'boolean', message: '是否涉盲为必填项，请选择是或否' }],
  sponsorStudyNo: [
    {
      validator: (_rule, value, done) => {
        const type = studyTypeOf(form.value.studyType)
        if (type?.useSponsorNumber && (!value?.trim() || /^na$/i.test(value.trim()))) {
          done(new Error(type.name + '必须填写有效的申办方项目号'))
        } else {
          done()
        }
      }
    }
  ]
}

const rules = computed<FormRules>(() => {
  const result = { ...baseRules }
  for (const field of fields.value) {
    if (field.key !== 'notes') {
      const type = ['blind', 'compliant', 'geneticResources'].includes(field.key)
        ? 'boolean'
        : 'string'
      result[field.key] = [
        { required: true, type, message: '请填写或选择' + field.label },
        ...(baseRules[field.key] ?? [])
      ]
    }
  }
  return result
})

const loadPeople = async (opened = true) => {
  if (!opened || people.value.length) return
  people.value = (await getSimpleUserList())
    .filter((person) => person.nickname?.trim())
    .map((person) => ({ id: person.id, name: person.nickname.trim() }))
}

const queryParams = () => {
  const { dateRange, ...criteria } = appliedFilters.value
  return { ...criteria, createdFrom: dateRange?.[0], createdTo: dateRange?.[1] }
}

const exportRows = async (sortOrder: string) => {
  if (exporting.value) return
  exporting.value = true
  try {
    const file = await BasApplicationApi.exportExcel(queryParams(), sortOrder)
    download.excel(file, '项目BAS号申请.xlsx')
  } finally {
    exporting.value = false
  }
}

const openBatch = async () => {
  batchRows.value = checkedRows.value.slice()
  batchDirectorId.value = undefined
  await loadPeople()
  batchVisible.value = true
}

const batchTargets = computed(() =>
  batchRows.value.filter((row) => row.details.studyDirectorId !== batchDirectorId.value)
)

const submitBatch = async () => {
  if (batchTargets.value.length > 200) {
    message.warning('每次最多修改 200 条')
    return
  }
  if (!batchDirectorId.value || batchSaving.value || !batchTargets.value.length) return
  batchSaving.value = true
  try {
    await BasApplicationApi.replaceDirectors(
      batchTargets.value.map((row) => ({ id: row.id, revision: row.revision })),
      batchDirectorId.value
    )
    batchVisible.value = false
    checkedRows.value = []
    message.success('已提交，等待 SOP 协调员审批')
    await Promise.all([load(), refreshInbox()])
  } finally {
    batchSaving.value = false
  }
}

const load = async () => {
  loading.value = true
  try {
    const result = await BasApplicationApi.getPage({
      pageNo: pageNo.value,
      pageSize: pageSize.value,
      ...queryParams()
    })
    rows.value = result.list
    total.value = result.total
  } finally {
    loading.value = false
  }
}

const search = () => {
  appliedFilters.value = { ...filters.value }
  pageNo.value = 1
  return load()
}

const resetSearch = () => {
  filters.value = { keyword: '' }
  return search()
}

const openMailSettings = async () => {
  mailLoading.value = true
  try {
    const [settings, users] = await Promise.all([
      BasApplicationApi.getMailSettings(),
      BasApplicationApi.getMailRecipients()
    ])
    mailSettings.value = settings
    mailPeople.value = users
    mailVisible.value = true
  } finally {
    mailLoading.value = false
  }
}

const saveMailSettings = async () => {
  mailSaving.value = true
  try {
    await BasApplicationApi.saveMailSettings(mailSettings.value)
    message.success('邮件通知设置已保存')
    mailVisible.value = false
  } finally {
    mailSaving.value = false
  }
}

const selectDirector = (id: number) => {
  form.value.studyDirectorId = id
  form.value.studyDirector = directors.value.find((director) => director.id === id)?.name
  void formRef.value?.validateField('studyDirector').catch(() => false)
}

const loadDirectors = async () => {
  loadingDirectors.value = true
  try {
    const users = await getSimpleUserList()
    directors.value = users
      .filter((user) => user.nickname?.trim())
      .map((user) => ({ id: user.id, name: user.nickname.trim() }))
    directorId.value = directors.value.some((person) => person.id === form.value.studyDirectorId)
      ? form.value.studyDirectorId
      : undefined
  } finally {
    loadingDirectors.value = false
  }
}

const openApplication = async () => {
  if (editing.value) {
    editing.value = undefined
    form.value = {}
    directorId.value = undefined
  }
  requestId ||= generateUUID()
  visible.value = true
  await loadDirectors()
}

const editApplication = async (row: Application) => {
  editing.value = row
  form.value = { ...row.details }
  directorId.value = undefined
  visible.value = true
  await loadDirectors()
}

const submit = async () => {
  if (!formRef.value || submitting.value) return
  submitting.value = true
  try {
    if (!(await formRef.value.validate().catch(() => false))) return
    if (editing.value) {
      const needsApproval = requiresApproval.value
      await BasApplicationApi.change(editing.value.id, editing.value.revision, form.value)
      visible.value = false
      editing.value = undefined
      form.value = {}
      directorId.value = undefined
      message.success(needsApproval ? '已提交变更，等待 SOP 协调员审批' : '变更已保存')
      await Promise.all([load(), refreshInbox()])
      return
    }
    const result: Application = await BasApplicationApi.submit(requestId, form.value)
    requestId = ''
    form.value = {}
    directorId.value = undefined
    visible.value = false
    message.success('已发放 BAS 项目号 ' + result.basNo)
    await resetSearch()
  } finally {
    submitting.value = false
  }
}

const changedFields = (change: Change) => {
  const display = (field: Field, value: Details[string]) =>
    field.options?.find((option) => option.value === value)?.label || value || '—'
  const result = fields.value
    .filter((field) => (change.before[field.key] ?? null) !== (change.after[field.key] ?? null))
    .map((field) => ({
      label: field.label,
      before: display(field, change.before[field.key]),
      after: display(field, change.after[field.key])
    }))
  if (
    change.before.studyDirector === change.after.studyDirector &&
    change.before.studyDirectorId !== change.after.studyDirectorId
  ) {
    result.push({
      label: '专题负责人',
      before: change.before.studyDirector + (change.before.studyDirectorId == null ? '（历史姓名）' : '（原账号）'),
      after: change.after.studyDirector + '（新账号）'
    })
  }
  if (change.beforeNo !== change.afterNo) {
    result.unshift({ label: 'BAS 项目号', before: change.beforeNo, after: change.afterNo })
  }
  return result
}

const changeStatus = (change: Change) => {
  if (change.decision === 'PENDING') return '待 SOP 审批'
  if (change.decision === 'REJECTED') return '已拒绝'
  if (change.designationVersion) return '已更新任命书 · V' + change.designationVersion
  return '已更新登记'
}

const openHistory = async (row: Application) => {
  historyNumber.value = row.basNo
  historyRows.value = []
  historyVisible.value = true
  historyLoading.value = true
  try {
    historyRows.value = await BasApplicationApi.getHistory(row.id)
  } finally {
    historyLoading.value = false
  }
}

const loadInbox = async () => {
  inboxLoading.value = true
  try {
    const result = await BasApplicationApi.getCoordination(inboxPage.value, inboxSize.value)
    inboxRows.value = result.list
    inboxTotal.value = result.total
  } finally {
    inboxLoading.value = false
  }
}

const refreshInbox = () => (canCoordinate.value ? loadInbox() : Promise.resolve())
const openInbox = () => {
  inboxPage.value = 1
  inboxVisible.value = true
  return loadInbox()
}

const handleChange = async (row: Change, action: BasChangeAction) => {
  if (!canCoordinate.value || row.decision !== 'PENDING' || handlingIds.value.has(row.id)) return
  let note: string | undefined
  if (action === 'REJECT') {
    const result = await ElMessageBox.prompt('请输入拒绝原因', '拒绝变更', {
      inputValidator: (value) =>
        (!!value?.trim() && value.trim().length <= 500) || '请填写 1 到 500 字的原因'
    }).catch(() => undefined)
    if (!result) return
    note = result.value.trim()
  } else {
    const type = studyTypeOf(row.after.studyType)
    if (!type) {
      message.warning('当前租户未找到该项目类型，请刷新后核对')
      return
    }
    const updates: string[] = []
    if (row.before.sponsor !== row.after.sponsor) updates.push('申办方变更为「' + row.after.sponsor + '」')
    if (row.before.sponsorStudyNo !== row.after.sponsorStudyNo) {
      updates.push('登记的申办方项目号变更为「' + row.after.sponsorStudyNo + '」')
    }
    const prompt = (updates.length ? updates.join('，') + '。' : '') + '确认通过变更并更新任命书？'
    const confirmed = await message.confirm(prompt).then(
      () => true,
      () => false
    )
    if (!confirmed) return
  }
  if (!canCoordinate.value || handlingIds.value.has(row.id)) return
  handlingIds.value.add(row.id)
  try {
    await BasApplicationApi.handleChange(row.id, action, note)
    inboxRows.value = inboxRows.value.filter((item) => item.id !== row.id)
    message.success('已处理')
  } finally {
    handlingIds.value.delete(row.id)
  }
  inboxPage.value = 1
  await Promise.all([loadInbox(), load()])
}

const designationBlock = (row: Application) => {
  if (row.pendingChange) return '变更待审批，暂不能下载任命书'
  const type = studyTypeOf(row.details.studyType)
  if (!type) return '请先补全项目类型'
  if (!row.details.studyDirector?.trim()) return '请先补全专题负责人'
  if (designationRequiresSponsor.value && !row.details.sponsor?.trim()) return '请先补全申办方'
  const sponsor = row.details.sponsorStudyNo?.trim()
  if (type.useSponsorNumber && (!sponsor || /^na$/i.test(sponsor))) return '请先补全申办方项目号'
  return ''
}

const reviewerStorageKey = () => {
  const tenant = getVisitTenantId() || getTenantId()
  const user = userStore.getUser.id
  return tenant && user ? 'bas:designation:reviewerName:' + tenant + ':' + user : undefined
}

const openDesignation = (row: Application) => {
  if (downloading.value || designationBlock(row)) return
  designationRow.value = row
  designationFormat.value = undefined
  reviewerName.value = ''
  const key = reviewerStorageKey()
  if (key) {
    try {
      reviewerName.value = window.localStorage.getItem(key) || ''
    } catch {
      // 浏览器禁用存储时仍可输入姓名。
    }
  }
  designationVisible.value = true
}

const suggestReviewers = async (input: string) => {
  try {
    await loadPeople()
  } catch {
    // 姓名建议不可用时仍可手填。
    return []
  }
  const keyword = input.trim().toLowerCase()
  return directorNames.value
    .filter((name) => name.toLowerCase().includes(keyword))
    .slice(0, 30)
    .map((value) => ({ value }))
}

const downloadDesignation = async () => {
  const row = designationRow.value
  const format = designationFormat.value
  const name = reviewerName.value.trim()
  if (!row || !format || !name || downloading.value) return
  const key = reviewerStorageKey()
  downloading.value = true
  try {
    const data = await BasApplicationApi.downloadDesignation(row.id, format, name)
    const filename = [row.basNo, '专题负责人的任命', name].join('-').replace(/[\\/:*?"<>|]/g, '_')
    download.file(data, filename + '.' + format, data.type)
    designationVisible.value = false
    if (key) {
      try {
        window.localStorage.setItem(key, name)
      } catch {
        // 存储失败不影响已下载的文件。
      }
    }
  } finally {
    downloading.value = false
  }
}

const loadOptions = async () => {
  const options = await BasApplicationApi.getOptions()
  designationRequiresSponsor.value = options.designationRequiresSponsor
  studyTypes.value = options.studyTypes
  platforms.value = options.platforms
}

onMounted(() => Promise.all([loadOptions(), load(), refreshInbox()]))
</script>

<template>
  <ContentWrap>
    <el-form inline @submit.prevent="search">
      <el-form-item>
        <el-input
          v-model.trim="filters.keyword"
          class="!w-320px"
          placeholder="单据 ID、BAS 号、项目、申办方等"
          maxlength="200"
          clearable
          @clear="search"
        />
      </el-form-item>
      <el-form-item label="项目类型">
        <el-select v-model="filters.studyType" clearable class="!w-120px">
          <el-option v-for="option in studyTypeOptions" :key="option.value" v-bind="option" />
        </el-select>
      </el-form-item>
      <el-form-item label="申请人">
        <el-select
          v-model="filters.applicantId"
          filterable
          clearable
          class="!w-150px"
          @visible-change="loadPeople"
        >
          <el-option
            v-for="person in people"
            :key="person.id"
            :value="person.id"
            :label="person.name"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="负责人">
        <el-select
          v-model="filters.director"
          filterable
          allow-create
          default-first-option
          placeholder="选择或输入姓名"
          clearable
          class="!w-150px"
          @visible-change="loadPeople"
        >
          <el-option v-for="name in directorNames" :key="name" :value="name" :label="name" />
        </el-select>
      </el-form-item>
      <el-form-item label="涉盲">
        <el-select v-model="filters.blind" clearable class="!w-90px">
          <el-option label="是" :value="true" />
          <el-option label="否" :value="false" />
        </el-select>
      </el-form-item>
      <el-form-item label="待审批">
        <el-select v-model="filters.pending" clearable class="!w-90px">
          <el-option label="是" :value="true" />
          <el-option label="否" :value="false" />
        </el-select>
      </el-form-item>
      <el-form-item label="申请日期">
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          value-format="YYYY-MM-DD"
        />
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="submit" :loading="loading">搜索</el-button>
        <el-button @click="resetSearch">重置</el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>

  <ContentWrap>
    <div class="mb-16px flex flex-wrap items-center justify-between gap-12px">
      <div class="flex flex-wrap items-center gap-8px [&_.el-button]:!ml-0">
        <el-button v-hasPermi="['form:bas:create']" type="primary" @click="openApplication">申请项目号</el-button>
        <el-dropdown v-if="checkPermi(['form:bas:export'])" trigger="click" @command="exportRows">
          <el-button :loading="exporting" :disabled="exporting">
            导出 Excel <Icon icon="ep:arrow-down" class="ml-4px" />
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="TIME_DESC">申请时间 · 从新到旧</el-dropdown-item>
              <el-dropdown-item command="TIME_ASC">申请时间 · 从旧到新</el-dropdown-item>
              <el-dropdown-item command="NUMBER_ASC">BAS 号 · 升序</el-dropdown-item>
              <el-dropdown-item command="NUMBER_DESC">BAS 号 · 降序</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
      <div class="flex flex-wrap items-center gap-8px [&_.el-button]:!ml-0">
        <el-badge v-if="canCoordinate" :value="inboxTotal" :hidden="!inboxTotal">
          <el-button @click="openInbox">SOP 协调待办</el-button>
        </el-badge>
        <el-button v-hasPermi="['form:bas:template']" @click="templateDialog?.open()">任命书模板</el-button>
        <el-button v-if="canConfigureMail" @click="openMailSettings"> 邮件通知设置 </el-button>
        <el-button v-hasPermi="['form:bas:batch-update']" :disabled="!checkedRows.length" @click="openBatch">
          批量更换负责人（{{ checkedRows.length }}）
        </el-button>
      </div>
    </div>
    <el-table
      v-loading="loading"
      :data="rows"
      empty-text="暂无申请记录"
      @selection-change="checkedRows = $event"
    >
      <el-table-column
        v-if="canBatchUpdate"
        type="selection"
        width="45"
        :selectable="(row: Application) => !row.pendingChange"
      />
      <el-table-column prop="documentNo" label="单据 ID" width="90" />
      <el-table-column label="申请时间" min-width="165">
        <template #default="{ row }">{{ row.createdAt == null ? '' : formatDate(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column prop="basNo" label="BAS 项目号" min-width="160" />
      <el-table-column
        prop="details.studyTitle"
        label="项目名称"
        min-width="200"
        show-overflow-tooltip
      />
      <el-table-column label="项目类型" width="110">
        <template #default="{ row }">{{
          studyTypeOf(row.details.studyType)?.name ?? row.details.studyType ?? '—'
        }}</template>
      </el-table-column>
      <el-table-column prop="details.sponsorStudyNo" label="申办方项目号" min-width="150" />
      <el-table-column prop="details.studyDirector" label="专题负责人" min-width="120" />
      <el-table-column prop="applicantName" label="申请人" min-width="110" />
      <el-table-column label="操作" width="310" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="selected = row">查看</el-button>
          <el-button
            v-hasPermi="['form:bas:update']"
            link
            type="primary"
            :disabled="row.pendingChange"
            @click="editApplication(row)"
          >
            {{ row.pendingChange ? '待审批' : '变更' }}
          </el-button>
          <el-button link type="primary" @click="openHistory(row)">历史变更</el-button>
          <el-button
            v-hasPermi="['form:bas:download']"
            link
            type="primary"
            :disabled="!!designationBlock(row)"
            :title="designationBlock(row)"
            @click="openDesignation(row)"
          >
            下载任命书
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <Pagination v-model:page="pageNo" v-model:limit="pageSize" :total="total" @pagination="load" />
  </ContentWrap>

  <DesignationTemplateDialog ref="templateDialog" />
  <Dialog
    v-model="designationVisible"
    title="下载任命书"
    width="min(420px, 94vw)"
    :fullscreen="false"
    :close-on-click-modal="false"
    :close-on-press-escape="!downloading"
    :before-close="(done: () => void) => !downloading && done()"
  >
    <el-form label-width="90px" :disabled="downloading">
      <el-form-item label="项目号">
        <span class="font-medium">{{ designationRow?.basNo }}</span>
      </el-form-item>
      <el-form-item label="文件格式" required>
        <el-radio-group v-model="designationFormat" aria-label="文件格式">
          <el-radio-button value="pdf">PDF</el-radio-button>
          <el-radio-button value="docx">Word</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="批注人" required>
        <el-autocomplete
          v-model="reviewerName"
          class="w-full"
          clearable
          :maxlength="100"
          :fetch-suggestions="suggestReviewers"
          :disabled="!designationFormat || downloading"
          placeholder="输入姓名或从建议中选择"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="downloading" @click="designationVisible = false">取消</el-button>
      <el-button
        type="primary"
        :disabled="!designationFormat || !reviewerName.trim()"
        :loading="downloading"
        @click="downloadDesignation"
      >
        下载
      </el-button>
    </template>
  </Dialog>

  <Dialog
    v-model="visible"
    :title="editing ? '变更项目号申请' : '申请项目号'"
    width="min(760px, 95vw)"
    :close-on-click-modal="false"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-width="132px" :disabled="submitting">
      <el-row :gutter="16">
        <el-col v-for="field in fields" :key="field.key" :xs="24" :sm="field.wide ? 24 : 12">
          <el-form-item
            :label="field.label"
            :prop="field.key"
            :required="field.key !== 'notes' ? true : undefined"
          >
            <el-select
              v-if="field.key === 'studyDirector'"
              v-model="directorId"
              :loading="loadingDirectors"
              class="w-full"
              filterable
              :placeholder="form.studyDirector ? String(form.studyDirector) + '（历史姓名）' : '搜索并选择姓名'"
              @change="selectDirector"
            >
              <el-option
                v-for="director in directors"
                :key="director.id"
                :value="director.id"
                :label="director.name"
              />
            </el-select>
            <el-select
              v-else-if="field.key === 'authority'"
              :model-value="
                String(form.authority || '')
                  .split(',')
                  .filter(Boolean)
              "
              multiple
              class="w-full"
              placeholder="请选择监管机构"
              @update:model-value="form.authority = $event.join(',')"
            >
              <el-option
                v-for="value in ['FDA', 'NMPA', 'NA']"
                :key="value"
                :value="value"
                :label="value"
              />
            </el-select>
            <el-input
              v-else-if="field.key === 'platform' && editing?.details.platform?.trim()"
              :model-value="editing?.details.platform"
              readonly
            />
            <el-select
              v-else-if="field.options"
              v-model="form[field.key]"
              class="w-full"
              :placeholder="field.key === 'blind' ? '请选择是或否' : '请选择'"
            >
              <el-option
                v-for="option in field.options"
                :key="String(option.value)"
                v-bind="option"
              />
            </el-select>
            <el-input
              v-else
              :model-value="String(form[field.key] ?? '')"
              :type="field.key === 'notes' ? 'textarea' : 'text'"
              :maxlength="field.max"
              @update:model-value="form[field.key] = $event.trim()"
            />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <span v-if="requiresApproval" class="mr-12px">
        本次变更需 SOP 审批，通过后更新任命书
      </span>
      <el-button :disabled="submitting" @click="visible = false">关闭</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">
        {{ editing ? '提交变更' : '提交并发号' }}
      </el-button>
    </template>
  </Dialog>

  <Dialog v-model="historyVisible" :title="'历史变更 · ' + historyNumber" width="min(950px, 96vw)">
    <el-table v-loading="historyLoading" :data="historyRows" empty-text="暂无变更">
      <el-table-column type="expand">
        <template #default="{ row }">
          <el-table :data="changedFields(row)" size="small">
            <el-table-column prop="label" label="变更字段" width="145" />
            <el-table-column prop="before" label="修改前" />
            <el-table-column prop="after" label="修改后" />
          </el-table>
        </template>
      </el-table-column>
      <el-table-column label="提交时间" width="165">
        <template #default="{ row }">{{ formatDate(row.requestedAt) }}</template>
      </el-table-column>
      <el-table-column prop="requestedBy" label="提交人" width="110" />
      <el-table-column label="状态及任命书" min-width="160">
        <template #default="{ row }">{{ changeStatus(row) }}</template>
      </el-table-column>
      <el-table-column label="协调处理" min-width="210">
        <template #default="{ row }">
          <template v-if="row.handledAt">
            {{ row.handledBy }} · {{ formatDate(row.handledAt) }}
            <div v-if="row.handlingNote">{{ row.handlingNote }}</div>
          </template>
          <span v-else>—</span>
        </template>
      </el-table-column>
    </el-table>
  </Dialog>

  <Dialog v-if="canCoordinate" v-model="inboxVisible" title="SOP 协调待办" width="min(1000px, 96vw)">
    <el-table v-loading="inboxLoading" :data="inboxRows" empty-text="暂无待办">
      <el-table-column type="expand">
        <template #default="{ row }">
          <el-table :data="changedFields(row)" size="small">
            <el-table-column prop="label" label="变更字段" width="145" />
            <el-table-column prop="before" label="修改前" />
            <el-table-column prop="after" label="修改后" />
          </el-table>
        </template>
      </el-table-column>
      <el-table-column prop="documentNo" label="单据 ID" width="90" />
      <el-table-column prop="beforeNo" label="BAS 项目号" min-width="155" />
      <el-table-column prop="after.studyTitle" label="项目名称" min-width="150" />
      <el-table-column prop="requestedBy" label="提交人" width="105" />
      <el-table-column label="变更内容" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">
          {{ changedFields(row).map((field) => field.label).join('、') }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150">
        <template #default="{ row }">
          <template v-if="row.decision === 'PENDING'">
            <el-button
              link
              type="primary"
              :disabled="handlingIds.has(row.id)"
              @click="handleChange(row, 'APPROVE')"
              >同意</el-button
            >
            <el-button
              link
              type="danger"
              :disabled="handlingIds.has(row.id)"
              @click="handleChange(row, 'REJECT')"
              >拒绝</el-button
            >
          </template>
        </template>
      </el-table-column>
    </el-table>
    <Pagination
      v-model:page="inboxPage"
      v-model:limit="inboxSize"
      :total="inboxTotal"
      @pagination="loadInbox"
    />
  </Dialog>

  <Dialog
    v-model="batchVisible"
    title="批量更换专题负责人"
    width="min(720px, 95vw)"
    :close-on-click-modal="false"
  >
    <el-form label-width="110px" :disabled="batchSaving">
      <el-form-item label="新负责人" required>
        <el-select
          v-model="batchDirectorId"
          filterable
          class="w-full"
          placeholder="选择当前租户的人员"
        >
          <el-option
            v-for="person in people"
            :key="person.id"
            :value="person.id"
            :label="person.name"
          />
        </el-select>
      </el-form-item>
    </el-form>
    <el-table :data="batchRows" max-height="280" empty-text="请在列表勾选单据">
      <el-table-column prop="documentNo" label="单据 ID" width="90" />
      <el-table-column prop="basNo" label="BAS 项目号" width="165" />
      <el-table-column prop="details.studyTitle" label="项目名称" />
      <el-table-column prop="details.studyDirector" label="原负责人" width="120" />
    </el-table>
    <template #footer>
      <span class="mr-12px">提交 {{ batchTargets.length }} 条，SOP 审批通过后更新任命书</span>
      <el-button :disabled="batchSaving" @click="batchVisible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="batchSaving"
        :disabled="!batchDirectorId || !batchTargets.length"
        @click="submitBatch"
        >提交审批</el-button
      >
    </template>
  </Dialog>

  <Dialog v-model="mailVisible" title="邮件通知设置" width="min(600px, 95vw)">
    <el-form v-loading="mailLoading" label-width="95px" :disabled="mailLoading || mailSaving">
      <el-form-item label="收件人员">
        <el-select
          v-model="mailSettings.userIds"
          multiple
          filterable
          clearable
          :multiple-limit="50"
          class="w-full"
          placeholder="选择当前租户的人员"
        >
          <el-option
            v-for="person in mailPeople"
            :key="person.id"
            :value="person.id"
            :label="person.department ? person.name + ' · ' + person.department : person.name"
          />
        </el-select>
      </el-form-item>
      <el-form-item>
        <span>选定收件人员后，需协调的 BAS 变更会发送邮件。收件人需在用户资料中设置邮箱。</span>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="mailVisible = false">关闭</el-button>
      <el-button
        type="primary"
        :loading="mailSaving"
        :disabled="mailLoading"
        @click="saveMailSettings"
        >保存</el-button
      >
    </template>
  </Dialog>

  <Dialog
    :model-value="!!selected"
    title="项目号申请详情"
    width="min(700px, 95vw)"
    @update:model-value="selected = undefined"
  >
    <el-descriptions v-if="selected" :column="1" border>
      <el-descriptions-item label="单据 ID">{{ selected.documentNo }}</el-descriptions-item>
      <el-descriptions-item label="申请人">{{ selected.applicantName }}</el-descriptions-item>
      <el-descriptions-item label="BAS 项目号">{{ selected.basNo }}</el-descriptions-item>
      <el-descriptions-item v-for="field in fields" :key="field.key" :label="field.label">
        {{
          field.options?.find((option) => option.value === selected?.details[field.key])?.label ??
          selected.details[field.key] ??
          '—'
        }}
      </el-descriptions-item>
    </el-descriptions>
  </Dialog>
</template>
