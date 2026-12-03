<template>
  <ContentWrap>
    <div class="mb-4">
      <el-radio-group v-model="view" aria-label="申请范围" @change="changeView">
        <el-radio-button v-if="canApply" value="own">我的申请</el-radio-button>
        <el-radio-button v-if="canIssue" value="all">全部申请</el-radio-button>
      </el-radio-group>
    </div>
    <el-form :model="queryParams" inline @submit.prevent="handleQuery">
      <el-form-item label="关键词">
        <el-input
          v-model.trim="queryParams.keyword"
          clearable
          maxlength="80"
          placeholder="申请单 ID、项目号、表单号或账号"
          class="!w-64"
          @clear="handleQuery"
        />
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="queryParams.status" class="!w-32" @change="handleQuery">
          <el-option label="全部" value="ALL" />
          <el-option v-if="view === 'own'" label="草稿" value="DRAFT" />
          <el-option label="待确认" value="PENDING" />
          <el-option label="已确认" value="ISSUED" />
          <el-option label="作废或替换" value="VOIDED" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="submit"
          ><Icon icon="ep:search" class="mr-1" />查询</el-button
        >
        <el-button @click="resetQuery"><Icon icon="ep:refresh" class="mr-1" />重置</el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>

  <ContentWrap>
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <el-button v-if="canApply" type="primary" @click="open()">
        <Icon icon="ep:plus" class="mr-4px" />新建申请
      </el-button>
      <el-button v-if="canIssue" @click="exportVisible = true">
        <Icon icon="ep:download" class="mr-4px" />导出操作日志
      </el-button>
    </div>
    <el-table
      v-loading="loading"
      :data="rows"
      row-key="id"
      :empty-text="
        queryParams.keyword || queryParams.status !== 'ALL'
          ? '没有符合查询条件的申请'
          : view === 'own'
            ? '暂无申请，可点击新建申请'
            : '暂无申请记录'
      "
    >
      <el-table-column label="申请单 ID" width="115">
        <template #default="{ row }"
          ><span class="select-all tabular-nums">{{ row.id }}</span></template
        >
      </el-table-column>
      <el-table-column label="正式表单号" min-width="180">
        <template #default="{ row }"
          ><span class="select-all">{{ row.form_no || '—' }}</span></template
        >
      </el-table-column>
      <el-table-column label="状态" width="105">
        <template #default="{ row }">
          <el-tooltip :disabled="!row.void_reason" :content="row.void_reason">
            <el-tag :type="row.voided_at ? 'info' : row.form_no ? 'success' : 'warning'">
              {{
                row.replaced_by
                  ? '已替换'
                  : row.voided_at
                    ? '已作废'
                    : row.form_no
                      ? '已确认'
                      : row.submitted_at
                        ? '待确认'
                        : '草稿'
              }}
            </el-tag>
          </el-tooltip>
        </template>
      </el-table-column>
      <el-table-column prop="project" label="项目号" min-width="140" />
      <el-table-column label="提交人" min-width="115">
        <template #default="{ row }">{{
          row.submitted_at ? row.applicant_name || '—' : '—'
        }}</template>
      </el-table-column>
      <el-table-column label="预约人" min-width="155" show-overflow-tooltip>
        <template #default="{ row }">{{ participantDisplay(row) }}</template>
      </el-table-column>
      <el-table-column label="批准人" min-width="115">
        <template #default="{ row }">{{ row.approver_name || '—' }}</template>
      </el-table-column>
      <el-table-column prop="instrument" label="仪器或用途" min-width="140" />
      <el-table-column prop="path" label="目录" min-width="200" show-overflow-tooltip />
      <el-table-column :label="view === 'all' ? '确认时间' : '生成时间'" width="170">
        <template #default="{ row }">{{
          displayTime(view === 'all' ? row.issued_at : row.created_at)
        }}</template>
      </el-table-column>
      <el-table-column label="操作" :width="canIssue ? 310 : 255" fixed="right">
        <template #default="{ row }">
          <template v-if="!row.voided_at && !loading">
            <el-button
              v-if="canIssue && row.submitted_at && !row.form_no"
              link
              type="primary"
              :disabled="actionBusy"
              @click="confirmForm(row)"
            >
              确认表单
            </el-button>
            <el-button
              v-if="canIssue && view === 'all' && row.form_no"
              link
              type="primary"
              @click="showNumber(row.form_no)"
            >
              查看号码
            </el-button>
            <template v-if="view === 'all' ? canIssue : canApply">
              <el-button
                link
                type="primary"
                :disabled="actionBusy"
                @click="openApplicationPdf(row, false)"
                >下载 PDF</el-button
              >
              <el-button
                link
                type="primary"
                :disabled="actionBusy"
                @click="openApplicationPdf(row, true)"
                >打印</el-button
              >
            </template>
            <template v-if="view === 'own' && canApply">
              <el-button
                v-if="!row.submitted_at"
                link
                type="primary"
                :disabled="actionBusy"
                @click="submitDraft(row)"
                >提交</el-button
              >
              <el-button v-if="!row.form_no" link type="primary" @click="open(row)">修改</el-button>
            </template>
            <el-button
              v-if="(canIssue && view === 'all') || (view === 'own' && !row.form_no)"
              link
              type="danger"
              :disabled="actionBusy"
              @click="discard(row)"
              >作废</el-button
            >
          </template>
          <el-button v-else-if="!loading && view === 'own' && canApply" link type="primary" @click="open(row)"
            >用此记录重开</el-button
          >
        </template>
      </el-table-column>
    </el-table>
    <Pagination
      v-model:page="queryParams.pageNo"
      v-model:limit="queryParams.pageSize"
      :total="total"
      @pagination="load"
    />
  </ContentWrap>
  <Dialog
    v-model="visible"
    :title="`${changeId ? '修改' : '新建'}${site?.siteName || ''}安全盘申请`"
    width="760px"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="formRules"
      label-position="top"
      :disabled="submitting"
      @submit.prevent
    >
      <div class="grid gap-x-4 sm:grid-cols-2">
        <el-form-item label="共享分类" prop="category">
          <template #label>
            <FieldHelp
              label="共享分类"
              text="按用途选择分类。存放仪器产生的项目数据时选择 Study。"
            />
          </template>
          <el-select
            v-model="category"
            filterable
            class="w-full"
            placeholder="选择共享分类"
            @change="changeCategory"
          >
            <el-option v-for="item in categories" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="仪器或用途" prop="instrument">
          <template #label>
            <FieldHelp label="仪器或用途" text="列表随共享分类变化，选择实际使用的仪器或用途。" />
          </template>
          <el-select
            v-model="instrument"
            filterable
            class="w-full"
            :disabled="!category"
            :placeholder="category ? '选择仪器或用途' : '先选择共享分类'"
            @change="changeInstrument"
          >
            <el-option v-for="item in instruments" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
      </div>
      <el-form-item v-if="isOther" label="其他仪器名称" prop="otherInstrument">
        <el-input v-model.trim="otherInstrument" maxlength="121" placeholder="填写表单上要显示的仪器名称" />
      </el-form-item>
      <el-form-item label="项目号" prop="project" :required="requiresProject">
        <template #label>
          <FieldHelp
            label="项目号"
            text="项目目录需填写实际项目号。固定目录可留空，PDF 会填 NA。"
          />
        </template>
        <el-input
          v-model.trim="project"
          maxlength="40"
          :placeholder="requiresProject ? '例如 SH26BAS0001' : '非项目目录可留空'"
        />
      </el-form-item>
      <el-form-item :label="isOther ? '目录范围' : '申请目录'" prop="ruleIds">
        <template #label>
          <FieldHelp
            :label="isOther ? '目录范围' : '申请目录'"
            :text="isOther ? '请选择管理员配置的目录范围，权限会按该规则带出。' : '一张表最多选择两个权限相同的目录。缺少目录时请联系管理员维护。'"
          />
        </template>
        <el-select
          v-model="ruleIds"
          multiple
          filterable
          class="w-full"
          :disabled="!instrument"
          :placeholder="instrument ? (isOther ? '选择一条目录规则' : '选择目录，最多两项') : '先选择仪器或用途'"
          :multiple-limit="isOther ? 1 : 2"
        >
          <el-option
            v-for="item in matchingRules"
            :key="item.id"
            :value="item.id!"
            :label="resolvePath(item.path)"
          />
        </el-select>
      </el-form-item>
      <el-form-item v-if="isOther" label="实际目录" prop="otherPath">
        <el-input v-model.trim="otherPath" maxlength="512" :placeholder="selected[0] ? resolvePath(selected[0].path) : '填写完整 UNC 路径'" />
      </el-form-item>
      <el-form-item label="预约人" prop="participantIds">
        <el-select
          v-model="participantIds"
          multiple
          filterable
          collapse-tags
          collapse-tags-tooltip
          :max-collapse-tags="3"
          :multiple-limit="20"
          class="w-full"
          placeholder="输入姓名或拼音搜索"
          :filter-method="filterPeople"
          :loading="peopleLoading"
          @visible-change="onPeopleVisible"
        >
          <el-option
            v-for="person in filteredPeople"
            :key="person.id"
            :label="person.nickname"
            :value="person.id"
          />
        </el-select>
        <div class="text-xs text-[var(--el-text-color-secondary)]"
          >打印表单使用所选预约人的系统用户名。</div
        >
      </el-form-item>
    </el-form>

    <div
      v-if="selected.length"
      class="rounded border border-solid border-[var(--el-border-color-light)] p-4"
    >
      <div class="mb-2 font-medium">表单预览</div>
      <ul class="m-0 list-none space-y-1 p-0 text-sm text-[var(--el-text-color-regular)]">
        <li v-for="item in selected" :key="item.id" class="break-all">{{
          isOther ? (otherPath || '待填写实际目录') : resolvePath(item.path)
        }}</li>
      </ul>
      <el-alert
        v-if="mixedPermissions"
        class="mt-3"
        title="两个目录的权限不同，请分开申请。"
        type="warning"
        :closable="false"
        show-icon
      />
      <div v-else-if="choices.length" class="mt-3 flex flex-wrap items-center gap-2">
        <span class="text-sm text-[var(--el-text-color-secondary)]">目录权限</span>
        <el-tooltip
          v-for="code in choices"
          :key="code"
          :content="permissionLabel(code)"
          placement="top"
        >
          <el-tag size="small" effect="plain" :type="code.startsWith('R') ? 'info' : 'success'">{{
            permissionName(code)
          }}</el-tag>
        </el-tooltip>
      </div>
    </div>

    <template #footer>
      <el-button :disabled="submitting" @click="visible = false">取消</el-button>
      <el-button
        v-if="!editingSubmitted"
        :disabled="submitting || mixedPermissions"
        @click="submit(false)"
        >保存草稿</el-button
      >
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="mixedPermissions"
        @click="submit(true)"
        >保存并提交</el-button
      >
    </template>
  </Dialog>
  <Dialog v-model="confirmVisible" title="确认表单" width="460px">
    <el-form v-if="confirmPreview" label-position="top" @submit.prevent="confirmSelected">
      <el-form-item label="流水号" required>
        <el-input-number
          v-model="confirmSequence"
          :min="confirmPreview.nextSequence"
          :max="999999999"
          :precision="0"
          :disabled="actionBusy"
        />
      </el-form-item>
      <div class="text-sm">正式表单号：{{ previewNumber }}</div>
      <el-alert
        v-if="confirmSequence && confirmSequence > confirmPreview.nextSequence"
        class="mt-3"
        type="warning"
        :closable="false"
        title="使用较大的流水号会跳过中间号码，操作日志会记录建议流水。"
      />
    </el-form>
    <template #footer>
      <el-button :disabled="actionBusy" @click="confirmVisible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="actionBusy"
        :disabled="!confirmSequence"
        @click="confirmSelected"
        >确认</el-button
      >
    </template>
  </Dialog>
  <Dialog v-model="exportVisible" title="导出操作日志" width="480px">
    <el-form label-position="top" @submit.prevent="exportIssues">
      <el-form-item label="确认日期范围" required>
        <el-date-picker
          v-model="exportRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="exporting" @click="exportVisible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="exporting"
        :disabled="!exportRange?.length"
        @click="exportIssues"
        >导出 Excel</el-button
      >
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import download from '@/utils/download'
import type { FormInstance, FormRules } from 'element-plus'
import { formatDate } from '@/utils/formatTime'
import { permissionLabel, permissionName } from './permissions'
import FieldHelp from './FieldHelp.vue'
import { generateUUID } from '@/utils'
import { getSimpleUserList } from '@/api/system/user'
import { createPersonSearch, normalizePersonKeyword } from '@/utils/personSearch'
import { checkPermi } from '@/utils/permission'
import { downloadPdf, openPrintPreview } from './pdf'
import { ElMessageBox } from 'element-plus'
import {
  diskApi,
  type Application,
  type ConfirmationPreview,
  type SecureDiskSite,
  type DiskRule,
  type Person,
  type ApplicationQuery
} from '@/api/form/secureDisk'

defineOptions({ name: 'SecureDiskApply' })
const message = useMessage()
const rows = ref<Application[]>([])
const rules = ref<DiskRule[]>([])
const queryParams = reactive<ApplicationQuery>({
  keyword: '',
  status: 'ALL',
  pageNo: 1,
  pageSize: 20
})
const total = ref(0)
const loading = ref(false)
const visible = ref(false)
const submitting = ref(false)
const requestId = ref('')
const form = reactive({
  project: '',
  participantIds: [] as number[],
  category: '',
  instrument: '',
  otherInstrument: '',
  otherPath: '',
  ruleIds: [] as number[]
})
const { project, category, instrument, ruleIds, participantIds, otherInstrument, otherPath } = toRefs(form)
const isOther = computed(() => instrument.value.toLowerCase() === 'other')
const otherPrefix = 'Other: '
const formRef = ref<FormInstance>()
const formRules: FormRules<typeof form> = {
  participantIds: [{ type: 'array', required: true, message: '请选择预约人', trigger: 'change' }],
  project: [
    {
      trigger: 'blur',
      validator: (_rule, value: string, callback) => {
        if (value && !/^[A-Za-z0-9_-]{1,40}$/.test(value)) {
          callback(new Error('项目号仅支持字母、数字、下划线和连字符'))
        } else if (requiresProject.value && (!value || /^NA$/i.test(value))) {
          callback(new Error('所选目录需要实际项目号'))
        } else {
          callback()
        }
      }
    }
  ],
  category: [{ required: true, message: '请选择共享分类', trigger: 'change' }],
  instrument: [{ required: true, message: '请选择仪器或用途', trigger: 'change' }],
  otherInstrument: [{ required: true, message: '请填写其他仪器名称', trigger: 'blur' }],
  otherPath: [{ required: true, message: '请填写实际目录', trigger: 'blur' }],
  ruleIds: [{ type: 'array', required: true, message: '请选择申请目录', trigger: 'change' }]
}
const identity = ref<Person>()
const site = ref<SecureDiskSite>()
const changeId = ref<number>()
const editingSubmitted = ref(false)
const peopleLoading = ref(false)
const peopleKeyword = ref('')
type PersonOption = { id: number; nickname: string }
const people = ref<PersonOption[]>([])
const selectedPeople = ref<PersonOption[]>([])
const peopleOptions = computed(() => [
  ...new Map(
    [...selectedPeople.value, ...people.value].map((person) => [person.id, person])
  ).values()
])
const peopleEntries = computed(() =>
  peopleOptions.value.map((person) => ({ person, matches: createPersonSearch(person.nickname) }))
)
const filteredPeople = computed(() =>
  peopleEntries.value
    .filter(({ matches }) => matches(peopleKeyword.value))
    .map(({ person }) => person)
)
const filterPeople = (keyword: string) => {
  peopleKeyword.value = normalizePersonKeyword(keyword)
}
async function onPeopleVisible(visible: boolean) {
  if (!visible) {
    filterPeople('')
    return
  }
  if (peopleLoading.value) return
  peopleLoading.value = true
  try {
    people.value = await getSimpleUserList()
  } finally {
    peopleLoading.value = false
  }
}

function participantDisplay(row: Application) {
  const names: string[] = JSON.parse(row.participant_names || '[]')
  return names.length ? names.join('、') : row.accounts || '—'
}
const canIssue = computed(() => checkPermi(['form:secure-disk:issue']))
const canApply = computed(() => checkPermi(['form:secure-disk:apply']))
const view = ref<'own' | 'all'>(canIssue.value ? 'all' : 'own')
const exportVisible = ref(false)
const exportRange = ref<[string, string] | null>(null)
const confirmVisible = ref(false)
const confirmRow = ref<Application>()
const confirmPreview = ref<ConfirmationPreview>()
const confirmSequence = ref<number>()
const previewNumber = computed(() => {
  const preview = confirmPreview.value
  return preview && confirmSequence.value
    ? `${preview.numberPrefix}-V${preview.version}-${preview.year}-${String(confirmSequence.value).padStart(3, '0')}`
    : '—'
})
const actionBusy = ref(false)
const exporting = ref(false)

const categories = computed(() => [...new Set(rules.value.map((rule) => rule.category))])
const instruments = computed(() =>
  [...new Set(
    rules.value.filter((rule) => rule.category === category.value).map((rule) => rule.instrument)
  )].sort((a, b) => Number(a.toLowerCase() === 'other') - Number(b.toLowerCase() === 'other'))
)
const matchingRules = computed(() =>
  rules.value.filter(
    (rule) => rule.category === category.value && rule.instrument === instrument.value
  )
)
const selected = computed(() =>
  matchingRules.value.filter((rule) => ruleIds.value.includes(rule.id!))
)
const requiresProject = computed(() => {
  const candidates = selected.value.length ? selected.value : matchingRules.value
  return candidates.length > 0 && candidates.some((rule) => rule.path.includes('{project}'))
})
const choices = computed(() => selected.value[0]?.permissions ?? [])
const mixedPermissions = computed(() =>
  selected.value.some((rule) => {
    const permissions = rule.permissions
    return (
      permissions.length !== choices.value.length ||
      !choices.value.every((item) => permissions.includes(item))
    )
  })
)
const resolvePath = (path: string) =>
  path.replaceAll(
    '{project}',
    project.value && !/^NA$/i.test(project.value) ? project.value : '＜项目号＞'
  )
watch(requiresProject, () => formRef.value?.clearValidate('project'))

function changeInstrument() {
  otherInstrument.value = ''
  otherPath.value = ''
  ruleIds.value = matchingRules.value.length === 1 ? [matchingRules.value[0].id!] : []
}
function changeCategory() {
  instrument.value = ''
  changeInstrument()
}
const displayTime = (value?: string) => (value ? formatDate(new Date(value)) : '—')
let listRequestVersion = 0
async function load() {
  const version = ++listRequestVersion
  loading.value = true
  try {
    const result = await diskApi.page({ ...queryParams }, view.value === 'all')
    if (version === listRequestVersion) {
      rows.value = result.list
      total.value = result.total
    }
  } finally {
    if (version === listRequestVersion) loading.value = false
  }
}
function handleQuery() {
  queryParams.pageNo = 1
  return load()
}
function changeView() {
  if (view.value === 'all' && queryParams.status === 'DRAFT') {
    queryParams.status = 'ALL'
  }
  return handleQuery()
}
function resetQuery() {
  queryParams.keyword = ''
  queryParams.status = 'ALL'
  return handleQuery()
}
async function open(row?: Application) {
  ;[rules.value, identity.value, site.value] = await Promise.all([
    diskApi.rules(),
    diskApi.identity(),
    diskApi.site()
  ])
  if (!rules.value.length) {
    message.warning('暂无可申请的目录，请联系管理员')
    return
  }
  requestId.value = generateUUID()
  changeId.value = row && !row.voided_at ? row.id : undefined
  project.value = row?.project === 'NA' ? '' : (row?.project ?? '')
  category.value = row?.category ?? ''
  const savedInstrument = row?.instrument ?? ''
  const customInstrument = savedInstrument.startsWith(otherPrefix)
  instrument.value = customInstrument
    ? (rules.value.find((rule) => rule.category === category.value && rule.instrument.toLowerCase() === 'other')?.instrument ?? 'Other')
    : savedInstrument
  otherInstrument.value = customInstrument ? savedInstrument.slice(otherPrefix.length) : ''
  otherPath.value = customInstrument ? (row?.path ?? '') : ''
  const previousRuleIds: number[] = JSON.parse(row?.rule_ids ?? '[]')
  ruleIds.value = matchingRulesWithIds(previousRuleIds)
  editingSubmitted.value = !!(changeId.value && row?.submitted_at)
  peopleKeyword.value = ''
  const previousIds: number[] = JSON.parse(row?.people_ids || '[]')
  const previousNames: string[] = JSON.parse(row?.participant_names || '[]')
  const current = identity.value
  participantIds.value = previousIds.length
    ? previousIds
    : current?.can_select_self && current.id
      ? [current.id]
      : []
  selectedPeople.value = participantIds.value.map((id, index) => ({
    id,
    nickname:
      previousNames[index] ||
      (id === current?.id ? current.nickname || current.username : String(id))
  }))
  visible.value = true
  await nextTick()
  formRef.value?.clearValidate()
}
function matchingRulesWithIds(ids: number[]) {
  return matchingRules.value
    .filter((rule) => rule.id && ids.includes(rule.id))
    .map((rule) => rule.id!)
}
async function printPdf(id: number, issuedView: boolean, preview?: Window | null) {
  if (!(await openPrintPreview(id, issuedView, preview))) {
    message.warning('浏览器已拦截弹窗，可先下载 PDF 再打印')
  }
}
async function showNumber(number: string) {
  await ElMessageBox.alert(
    h('input', {
      value: number,
      readonly: true,
      class: 'el-input__inner text-base',
      onFocus: (event: FocusEvent) => (event.target as HTMLInputElement).select()
    }),
    '表单已确认，请将编号填写到纸表',
    {
      confirmButtonText: '完成查看'
    }
  )
}
async function confirmForm(row: Application) {
  if (actionBusy.value) return
  actionBusy.value = true
  try {
    const preview = await diskApi.confirmationPreview()
    confirmRow.value = row
    confirmPreview.value = preview
    confirmSequence.value = preview.nextSequence
    confirmVisible.value = true
  } finally {
    actionBusy.value = false
  }
}

async function confirmSelected() {
  const row = confirmRow.value
  const preview = confirmPreview.value
  const sequence = confirmSequence.value
  if (actionBusy.value || !row || !preview || !sequence) return
  actionBusy.value = true
  try {
    const result = await diskApi.confirm({
      id: row.id,
      year: preview.year,
      expectedSequence: preview.nextSequence,
      sequence
    })
    row.form_no = result.formNo
    confirmVisible.value = false
    try {
      await showNumber(result.formNo)
    } finally {
      await load()
    }
  } finally {
    actionBusy.value = false
  }
}

async function submitDraft(row: Application) {
  if (actionBusy.value) return
  actionBusy.value = true
  try {
    await diskApi.submitDraft(row.id)
    message.success('申请已提交')
    await load()
  } finally {
    actionBusy.value = false
  }
}

async function openApplicationPdf(row: Application, print: boolean) {
  if (actionBusy.value) return
  const issuedView = view.value === 'all'
  const preview = print ? window.open('', '_blank') : null
  if (print && !preview) {
    message.warning('浏览器已拦截弹窗，可先下载 PDF 再打印')
    return
  }
  actionBusy.value = true
  try {
    if (!row.has_pdf) {
      await diskApi.generatePdf(row.id, issuedView)
      row.has_pdf = true
    }
    if (print) {
      await printPdf(row.id, issuedView, preview)
    } else {
      await downloadPdf(row.id, issuedView, row.form_no)
    }
  } catch (error) {
    preview?.close()
    throw error
  } finally {
    actionBusy.value = false
  }
}
async function discard(row: Application) {
  if (actionBusy.value) return
  let reason: string
  try {
    const result = await ElMessageBox.prompt('作废后停止使用已打印的纸件。', '作废申请', {
      inputValidator: (value) =>
        value?.trim().length && value.trim().length <= 200 ? true : '请填写 1–200 字的作废原因'
    })
    reason = result.value.trim()
  } catch {
    return
  }
  actionBusy.value = true
  try {
    await diskApi.void(row.id, reason, view.value === 'all')
    await load()
  } finally {
    actionBusy.value = false
  }
}
async function exportIssues() {
  if (exporting.value || !exportRange.value?.length) return
  const [start, end] = exportRange.value
  exporting.value = true
  try {
    download.excel(await diskApi.exportIssues(start, end), `安全盘操作日志-${start}_${end}.xlsx`)
    exportVisible.value = false
  } finally {
    exporting.value = false
  }
}
async function submit(submitNow: boolean) {
  if (submitting.value) return
  if (!formRef.value || !(await formRef.value.validate().catch(() => false)) || submitting.value)
    return
  if (mixedPermissions.value) {
    message.warning('所选目录的权限不同，请分开申请')
    return
  }
  submitting.value = true
  try {
    const issued = await diskApi.submit({
      requestId: requestId.value,
      ruleIds: ruleIds.value,
      project: project.value,
      changeId: changeId.value,
      submit: submitNow,
      participantIds: participantIds.value,
      otherInstrument: isOther.value ? otherInstrument.value : undefined,
      otherPath: isOther.value ? otherPath.value : undefined
    })
    visible.value = false
    message.success(`${submitNow ? '申请已提交' : '草稿已保存'}，申请单 ID：${issued.id}`)
    queryParams.pageNo = 1
    queryParams.status = 'ALL'
    queryParams.keyword = ''
    view.value = 'own'
    await load()
  } finally {
    submitting.value = false
  }
}
onMounted(load)
</script>
