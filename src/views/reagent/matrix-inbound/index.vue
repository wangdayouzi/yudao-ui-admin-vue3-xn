<template>
  <ContentWrap>
    <div class="matrix-toolbar">
      <el-radio-group v-model="filter.view" @change="search">
        <el-radio-button value="all">全部预约</el-radio-button>
        <el-radio-button value="mine">我的预约</el-radio-button>
        <el-radio-button value="today">今日到期</el-radio-button>
        <el-radio-button value="urgent">加急预约</el-radio-button>
      </el-radio-group>
      <el-form inline class="matrix-date-filter">
        <el-form-item label="入库截止时间">
          <el-date-picker
            v-model="dates"
            class="!w-300px"
            type="daterange"
            :shortcuts="dateShortcuts"
            value-format="YYYY-MM-DD"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            @change="search"
          />
        </el-form-item>
      </el-form>
    </div>
    <el-form inline class="matrix-search" @submit.prevent="search">
      <el-form-item label="地区">
        <el-select v-model="filter.site" clearable class="!w-100px">
          <el-option v-for="(name, site) in sites" :key="site" :value="site" :label="name" />
        </el-select>
      </el-form-item>
      <el-form-item label="BAS 号"
        ><el-input
          class="!w-155px"
          v-model="filter.basNo"
          maxlength="12"
          placeholder="请输入 BAS 号"
          clearable
      /></el-form-item>
      <el-form-item label="预约人">
        <el-autocomplete
          class="!w-135px"
          v-model="filter.applicantName"
          placeholder="姓名或拼音"
          :fetch-suggestions="suggestPeople"
          :trigger-on-focus="false"
          @select="search"
          maxlength="200"
          clearable
        />
      </el-form-item>
      <el-form-item label="基质类型">
        <el-select v-model="filter.matrixKind" clearable class="!w-130px"
          ><el-option label="个体基质" value="B" /><el-option label="混合基质" value="P"
        /></el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="filter.result" class="!w-110px">
          <el-option v-for="(label, value) in results" :key="value" :value="value" :label="label" />
        </el-select>
      </el-form-item>
      <el-form-item class="matrix-search-actions">
        <el-button type="primary" native-type="submit" :loading="loading"
          ><Icon icon="ep:search" class="mr-4px" />查询</el-button
        >
        <el-button :disabled="loading" @click="reset">重置</el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>
  <ContentWrap>
    <div class="matrix-list-actions">
      <el-button v-hasPermi="['reagent:matrix-inbound:create']" type="primary" @click="openCreate">
        <Icon icon="ep:plus" class="mr-4px" />新建预约
      </el-button>
      <div class="matrix-header-actions">
        <el-button
          v-hasPermi="['reagent:matrix-inbound:export']"
          :loading="exporting"
          @click="exportExcel"
          >导出 Excel</el-button
        >
        <el-button
          v-hasPermi="['reagent:matrix-inbound:export']"
          :loading="exportingBas"
          @click="exportBas"
          >导出 BAS 号</el-button
        >
      </div>
    </div>
    <el-table
      v-loading="loading"
      :data="rows"
      row-key="id"
      stripe
      :row-class-name="
        ({ row }: { row: Row }) => (row.urgent && row.inboundStatus < 2 ? 'matrix-urgent-row' : '')
      "
      @sort-change="sortDate"
      ref="tableRef"
      :empty-text="
        loadFailed ? '加载失败，请点击查询重试' : '暂无匹配记录，请调整筛选条件或新建预约'
      "
    >
      <el-table-column label="单据编号" prop="id" width="110" />
      <el-table-column label="地区" width="72"
        ><template #default="{ row }">{{ sites[row.site] }}</template></el-table-column
      >
      <el-table-column label="BAS 号" prop="basNo" width="155" />
      <el-table-column label="基质类型" width="130"
        ><template #default="{ row }">{{
          row.matrixKind === 'B' ? '个体基质' : '混合基质'
        }}</template></el-table-column
      >
      <el-table-column label="入库截止时间" prop="appointmentDate" min-width="210" sortable="custom"
        ><template #default="{ row }">{{
          displayTime(row.appointmentDate)
        }}</template></el-table-column
      >
      <el-table-column label="预约人" prop="applicantName" min-width="110" show-overflow-tooltip />
      <el-table-column label="是否加急" width="155"
        ><template #default="{ row }"
          ><el-tag v-if="row.urgent" type="danger">加急</el-tag><span v-else>否</span></template
        ></el-table-column
      >
      <el-table-column
        label="LIMS/线粒 是否design"
        min-width="185"
        label-class-name="matrix-design-header"
        ><template #default="{ row }">{{ yesNo(row.limsDesigned) }}</template></el-table-column
      >
      <el-table-column label="状态" min-width="130">
        <template #default="{ row }"
          ><el-tag :type="statusType(row.inboundStatus)">{{ status(row) }}</el-tag></template
        >
      </el-table-column>
      <el-table-column
        label="异常备注"
        prop="exceptionRemark"
        min-width="130"
        show-overflow-tooltip
      />
      <el-table-column label="提交人" min-width="110" show-overflow-tooltip>
        <template #default="{ row }">{{ row.submitterName || '—' }}</template>
      </el-table-column>
      <el-table-column label="提交时间" min-width="170">
        <template #default="{ row }">{{ displayTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="285" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openDetail(row.id)">详情</el-button>
          <template v-if="row.inboundStatus < 2 && canManageAppointment(row)">
            <el-button
              v-hasPermi="['reagent:matrix-inbound:update']"
              link
              type="primary"
              @click="openEdit(row)"
              >修改</el-button
            >
            <el-button
              v-hasPermi="['reagent:matrix-inbound:delete']"
              link
              type="danger"
              :loading="deletingId === row.id"
              @click="remove(row)"
              >删除</el-button
            >
          </template>
          <el-button
            v-if="managedSites.includes(row.site)"
            v-hasPermi="['reagent:matrix-inbound:register']"
            link
            type="primary"
            @click="openRegister(row)"
            >入库登记</el-button
          >
        </template>
      </el-table-column>
    </el-table>
    <Pagination v-model:page="pageNo" v-model:limit="pageSize" :total="total" @pagination="load" />
  </ContentWrap>
  <el-dialog
    v-model="creating"
    :title="editingId ? '修改基质入库预约' : '新建基质入库预约'"
    width="min(720px, 94vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
  >
    <el-alert
      :title="
        editingId
          ? '修改预约信息，BAS 号保持不变。'
          : '请至少提前三天填写。BAS 号在提交成功后自动生成。'
      "
      type="info"
      :closable="false"
    />
    <el-form
      ref="createForm"
      :model="draft"
      :rules="createRules"
      :disabled="saving"
      class="mt-16px"
      label-width="180px"
    >
      <el-form-item label="地区" prop="site"
        ><el-select v-model="draft.site" :disabled="!!editingId"
          ><el-option
            v-for="(name, site) in sites"
            :key="site"
            :value="site"
            :label="name" /></el-select
      ></el-form-item>
      <el-form-item label="基质类型" prop="matrixKind"
        ><el-radio-group v-model="draft.matrixKind" :disabled="!!editingId"
          ><el-radio value="B">个体基质</el-radio
          ><el-radio value="P">混合基质</el-radio></el-radio-group
        ></el-form-item
      >
      <el-form-item label="是否加急">
        <el-radio-group v-model="draft.urgent">
          <el-radio :value="true">是</el-radio>
          <el-radio :value="false">否</el-radio>
        </el-radio-group>
        <el-tooltip content="默认 RT 和 2–8℃ 当天入库，干冰 5 个工作日。" placement="top">
          <el-icon class="ml-8px cursor-help" tabindex="0" aria-label="入库时限说明"
            ><QuestionFilled
          /></el-icon>
        </el-tooltip>
      </el-form-item>
      <el-form-item label="预约人" prop="appointmentUserIds">
        <el-select
          v-model="draft.appointmentUserIds"
          multiple
          filterable
          :multiple-limit="20"
          class="!w-full"
          placeholder="输入姓名或拼音搜索预约人"
          :filter-method="filterPeople"
          :loading="peopleLoading"
          @visible-change="loadPeople($event, true)"
        >
          <el-option
            v-for="person in filteredPeopleOptions"
            :key="person.id"
            :label="person.nickname"
            :value="person.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="入库截止时间" prop="appointmentDate"
        ><el-date-picker
          v-model="draft.appointmentDate"
          type="datetime"
          value-format="YYYY-MM-DD HH:mm:ss"
          format="YYYY-MM-DD HH:mm"
          placeholder="选择具体日期和时分"
          class="!w-full"
        />
        <div class="mt-8px flex flex-wrap gap-8px w-full">
          <el-button
            v-for="shortcut in appointmentShortcuts"
            :key="shortcut.label"
            size="small"
            @click="selectAppointmentTime(shortcut)"
            >{{ shortcut.label }}</el-button
          >
        </div>
      </el-form-item>
      <el-form-item label="LIMS/线粒 是否design"
        ><el-radio-group v-model="draft.limsDesigned"
          ><el-radio :value="true">是</el-radio
          ><el-radio :value="false">否</el-radio></el-radio-group
        ></el-form-item
      >
    </el-form>
    <template #footer
      ><el-button :disabled="saving" @click="creating = false">取消</el-button
      ><el-button type="primary" :loading="saving" @click="create">{{
        editingId ? '保存修改' : '提交预约'
      }}</el-button></template
    >
  </el-dialog>
  <el-dialog v-model="showDetail" title="基质预约详情" width="min(940px, 94vw)">
    <el-descriptions v-if="selected" :column="1" border>
      <el-descriptions-item label="单据编号">{{ selected.id }}</el-descriptions-item>
      <el-descriptions-item label="地区 / BAS 号"
        >{{ sites[selected.site] }} / {{ selected.basNo }}</el-descriptions-item
      >
      <el-descriptions-item label="预约人">{{ selected.applicantName }}</el-descriptions-item>
      <el-descriptions-item label="提交时间">{{
        displayTime(selected.createdAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="入库截止时间">{{
        displayTime(selected.appointmentDate)
      }}</el-descriptions-item>
      <el-descriptions-item label="LIMS/线粒 是否design">{{
        yesNo(selected.limsDesigned)
      }}</el-descriptions-item>
      <el-descriptions-item label="入库结果">{{ status(selected) }}</el-descriptions-item>
      <el-descriptions-item label="是否加急">{{ yesNo(selected.urgent) }}</el-descriptions-item>
      <el-descriptions-item label="登记时间">{{
        selected.registeredAt || '—'
      }}</el-descriptions-item>
      <el-descriptions-item label="异常备注">{{
        selected.exceptionRemark || '—'
      }}</el-descriptions-item>
    </el-descriptions>
    <el-divider content-position="left">状态变更记录</el-divider>
    <el-table :data="operationLogs" size="small" empty-text="暂无登记记录">
      <el-table-column prop="operatorName" label="操作人" width="90" />
      <el-table-column label="状态变化" min-width="155"
        ><template #default="{ row }"
          >{{ statusNames[row.fromStatus] }} → {{ statusNames[row.toStatus] }}</template
        ></el-table-column
      >
      <el-table-column prop="remark" label="原因／备注" min-width="160" show-overflow-tooltip />
      <el-table-column prop="createdAt" label="操作时间" width="170" />
    </el-table>
  </el-dialog>
  <el-dialog
    v-model="registering"
    title="入库登记"
    width="min(880px, 94vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving"
    :show-close="!saving"
  >
    <div v-if="selected" class="registration-summary">
      <div class="registration-heading"
        ><strong>{{ selected.basNo }}</strong
        ><el-tag :type="selected.urgent ? 'danger' : 'info'">{{
          selected.urgent ? '加急入库' : '普通入库'
        }}</el-tag></div
      >
      <el-descriptions :column="2" border class="registration-info">
        <el-descriptions-item label="地区">{{ sites[selected.site] }}</el-descriptions-item>
        <el-descriptions-item label="基质类型">{{
          selected.matrixKind === 'B' ? '个体基质' : '混合基质'
        }}</el-descriptions-item>
        <el-descriptions-item label="预约人" :span="2">{{
          selected.applicantName
        }}</el-descriptions-item>
        <el-descriptions-item label="入库截止时间" :span="2">{{
          displayTime(selected.appointmentDate)
        }}</el-descriptions-item>
        <el-descriptions-item label="LIMS/线粒 是否design" :span="2">{{
          yesNo(selected.limsDesigned)
        }}</el-descriptions-item>
      </el-descriptions>
    </div>
    <el-divider content-position="left">登记结果</el-divider>
    <el-form :disabled="saving" label-width="180px">
      <el-form-item label="入库状态" required>
        <el-radio-group v-model="registration.inboundStatus">
          <el-radio :value="1">未入库</el-radio>
          <el-radio :value="2">部分入库</el-radio><el-radio :value="3">已入库</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="异常备注"
        ><el-input
          v-model="registration.exceptionRemark"
          type="textarea"
          :rows="4"
          placeholder="填写异常情况或需说明的事项"
          maxlength="2000"
          show-word-limit
      /></el-form-item>
    </el-form>
    <template #footer
      ><el-button :disabled="saving" @click="registering = false">取消</el-button
      ><el-button type="primary" :loading="saving" @click="register">保存</el-button></template
    >
  </el-dialog>
</template>

<script setup lang="ts">
import { QuestionFilled } from '@element-plus/icons-vue'
import * as MatrixInboundApi from '@/api/reagent/matrixInbound'
import type {
  MatrixInboundRecord as Row,
  MatrixInboundSite as Site,
  MatrixInboundLog
} from '@/api/reagent/matrixInbound'
import download from '@/utils/download'
import { useUserStore } from '@/store/modules/user'
import type { FormInstance, FormRules } from 'element-plus'
import type { TableInstance } from 'element-plus'
import dayjs from 'dayjs'
import { getSharedReagentPeople } from '@/api/reagent'
import { createPersonSearch, normalizePersonKeyword } from '@/utils/personSearch'
import { getDefaultReagentSite } from '@/utils/reagentSite'

defineOptions({ name: 'ReagentMatrixInbound' })

const message = useMessage()
const userStore = useUserStore()
const canManageAppointment = (row: Row) =>
  userStore.getRoles.includes('super_admin') ||
  row.applicantId === userStore.getUser.id ||
  row.appointmentUserIds?.includes(userStore.getUser.id)
const sites = { NINGBO: '宁波', SHANGHAI: '上海' }
const results = {
  all: '全部',
  unregistered: '已预约',
  pending: '未入库',
  partial: '部分入库',
  yes: '已入库'
}
const managedSites = ref<Site[]>([])
const filter = reactive({
  site: getDefaultReagentSite() ?? '',
  basNo: '',
  applicantName: '',
  view: 'all',
  dateOrder: '',
  matrixKind: '',
  result: 'all'
})
const dates = ref<string[]>([])
const tableRef = ref<TableInstance>()
const dateShortcuts = [
  { text: '今天', value: () => [dayjs().toDate(), dayjs().toDate()] },
  { text: '明天', value: () => [dayjs().add(1, 'day').toDate(), dayjs().add(1, 'day').toDate()] },
  { text: '未来七天', value: () => [dayjs().toDate(), dayjs().add(6, 'day').toDate()] },
  { text: '最近七天', value: () => [dayjs().subtract(6, 'day').toDate(), dayjs().toDate()] },
  {
    text: '本月',
    value: () => [dayjs().startOf('month').toDate(), dayjs().endOf('month').toDate()]
  }
]
const appointmentShortcuts = [
  { label: '今天下班前', days: 0, hour: 17, minute: 30 },
  { label: '明天中午', days: 1, hour: 12, minute: 0 },
  { label: '明天下班前', days: 1, hour: 17, minute: 30 },
  { label: '后天下班前', days: 2, hour: 17, minute: 30 }
]
const selectAppointmentTime = (shortcut: (typeof appointmentShortcuts)[number]) => {
  const value = dayjs()
    .add(shortcut.days, 'day')
    .hour(shortcut.hour)
    .minute(shortcut.minute)
    .second(0)
    .millisecond(0)
  if (!value.isAfter(dayjs())) {
    message.warning('该时间已过，请选择其他时间')
    return
  }
  draft.appointmentDate = value.format('YYYY-MM-DD HH:mm:ss')
  createForm.value?.validateField('appointmentDate')
}
const pageNo = ref(1)
const pageSize = ref(20)
const total = ref(0)
const rows = ref<Row[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const createForm = ref<FormInstance>()
const createRules: FormRules = {
  site: [{ required: true, message: '请选择地区', trigger: 'change' }],
  matrixKind: [{ required: true, message: '请选择基质类型', trigger: 'change' }],
  appointmentUserIds: [
    { type: 'array', required: true, min: 1, message: '请选择预约人', trigger: 'change' }
  ],
  appointmentDate: [{ required: true, message: '请选择入库截止时间', trigger: 'change' }]
}
const displayTime = (value: string | null) => (value ? value.replace('T', ' ').slice(0, 19) : '—')
const exporting = ref(false)
const exportingBas = ref(false)
const creating = ref(false)
const editingId = ref<number>()
const editingVersion = ref(0)
const deletingId = ref<number>()
const registering = ref(false)
const showDetail = ref(false)
const saving = ref(false)
const selected = ref<Row>()
const draft = reactive({
  appointmentUserIds: [] as number[],
  urgent: false,
  applicantName: '',
  requestId: '',
  site: '',
  matrixKind: '',
  appointmentDate: '',
  limsDesigned: undefined as boolean | undefined
})
const registration = reactive({
  inboundStatus: undefined as number | undefined,
  exceptionRemark: ''
})
const yesNo = (value: boolean | null) => (value == null ? '—' : value ? '是' : '否')
const statusNames = ['已预约', '未入库', '部分入库', '已入库']
const status = (row: Row) => statusNames[row.inboundStatus] ?? '已预约'
const statusType = (value: number) =>
  (['info', 'warning', 'primary', 'success'] as const)[value] ?? 'info'
const operationLogs = ref<MatrixInboundLog[]>([])
const params = () => ({
  ...Object.fromEntries(
    Object.entries(filter).filter(([, value]) => value !== '' && value != null)
  ),
  from: dates.value?.[0],
  to: dates.value?.[1]
})
let loadVersion = 0
const load = async () => {
  const version = ++loadVersion
  loading.value = true
  loadFailed.value = false
  try {
    const data = await MatrixInboundApi.getPage({
      ...params(),
      pageNo: pageNo.value,
      pageSize: pageSize.value
    })
    if (version === loadVersion) {
      rows.value = data.list
      total.value = data.total
    }
  } catch (error) {
    if (version === loadVersion) {
      rows.value = []
      total.value = 0
      loadFailed.value = true
    }
    throw error
  } finally {
    if (version === loadVersion) loading.value = false
  }
}
const search = () => {
  pageNo.value = 1
  return load()
}
const reset = () => {
  Object.assign(filter, {
    site: getDefaultReagentSite() ?? '',
    basNo: '',
    applicantName: '',
    view: 'all',
    dateOrder: '',
    matrixKind: '',
    result: 'all'
  })
  dates.value = []
  tableRef.value?.clearSort()
  return search()
}
const sortDate = ({ prop, order }: { prop: string | null; order: string | null }) => {
  filter.dateOrder =
    prop === 'appointmentDate' && order ? (order === 'ascending' ? 'asc' : 'desc') : ''
  return search()
}
const openCreate = () => {
  editingId.value = undefined
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  Object.assign(draft, {
    urgent: false,
    applicantName: userStore.getUser.nickname,
    appointmentUserIds: [userStore.getUser.id],
    requestId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    site: '',
    matrixKind: '',
    appointmentDate: '',
    limsDesigned: undefined
  })
  creating.value = true
  nextTick(() => createForm.value?.clearValidate())
}
const openEdit = async (row: Row) => {
  const current = await MatrixInboundApi.getRecord(row.id)
  if (current.inboundStatus >= 2) {
    message.warning('该记录已入库或不可修改，请刷新列表')
    return
  }
  editingId.value = current.id
  editingVersion.value = current.version
  Object.assign(draft, {
    site: current.site,
    matrixKind: current.matrixKind,
    applicantName: current.applicantName,
    appointmentUserIds: [...current.appointmentUserIds],
    appointmentDate: current.appointmentDate ? displayTime(current.appointmentDate) : '',
    limsDesigned: current.limsDesigned ?? undefined,
    urgent: current.urgent
  })
  creating.value = true
  nextTick(() => createForm.value?.clearValidate())
}
const remove = async (row: Row) => {
  if (deletingId.value) return
  try {
    await message.delConfirm(
      `确认删除 ${sites[row.site]} ${row.basNo} 的预约？已生成的 BAS 号不会回收。`
    )
  } catch {
    return
  }
  deletingId.value = row.id
  try {
    await MatrixInboundApi.remove(row.id, row.version)
    message.success('预约已删除')
    if (rows.value.length === 1 && pageNo.value > 1) pageNo.value--
    await load()
  } finally {
    deletingId.value = undefined
  }
}
const create = async () => {
  if (saving.value) return
  if (!(await createForm.value?.validate().catch(() => false))) return
  saving.value = true
  try {
    if (editingId.value) {
      await MatrixInboundApi.update({
        id: editingId.value,
        version: editingVersion.value,
        appointmentUserIds: draft.appointmentUserIds,
        appointmentDate: draft.appointmentDate,
        limsDesigned: draft.limsDesigned,
        urgent: draft.urgent
      })
      creating.value = false
      message.success('预约已修改')
      await load()
      return
    }
    const row = await MatrixInboundApi.create({
      requestId: draft.requestId,
      site: draft.site,
      matrixKind: draft.matrixKind,
      appointmentDate: draft.appointmentDate,
      limsDesigned: draft.limsDesigned,
      urgent: draft.urgent,
      appointmentUserIds: draft.appointmentUserIds
    })
    creating.value = false
    message.success(`预约已提交，BAS 号：${row.basNo}`)
    await search()
  } finally {
    saving.value = false
  }
}
const openDetail = async (id: number) => {
  selected.value = await MatrixInboundApi.getRecord(id)
  operationLogs.value = await MatrixInboundApi.getLogs(id)
  showDetail.value = true
}
const openRegister = async (row: Row) => {
  const current = await MatrixInboundApi.getRecord(row.id)
  selected.value = current
  registration.inboundStatus = current.inboundStatus === 0 ? undefined : current.inboundStatus
  registration.exceptionRemark = current.exceptionRemark ?? ''
  registering.value = true
}
const register = async () => {
  if (saving.value || !selected.value) return
  if (registration.inboundStatus == null) return message.warning('请选择入库状态')
  saving.value = true
  try {
    await MatrixInboundApi.register({
      id: selected.value.id,
      version: selected.value.version,
      inboundStatus: registration.inboundStatus,
      exceptionRemark: registration.exceptionRemark
    })
    registering.value = false
    message.success('登记已保存')
    await load()
  } finally {
    saving.value = false
  }
}
const exportExcel = async () => {
  if (exporting.value) return
  if (!total.value) {
    message.warning('当前没有可导出的记录')
    return
  }
  exporting.value = true
  try {
    const data = await MatrixInboundApi.exportExcel(params())
    download.excel(data, '基质入库登记.xlsx')
  } finally {
    exporting.value = false
  }
}
const route = useRoute()
const people = ref<{ id: number; nickname: string }[]>()
const peopleLoading = ref(false)
const peopleKeyword = ref('')
let peopleRequest: Promise<void> | undefined
const filterPeople = (keyword: string) => {
  peopleKeyword.value = normalizePersonKeyword(keyword)
}
const peopleOptions = computed(() => {
  const names = draft.applicantName.split('、')
  const selectedPeople = draft.appointmentUserIds.map((id, index) => ({
    id,
    nickname: id === userStore.getUser.id ? userStore.getUser.nickname : names[index] || String(id)
  }))
  return [
    ...new Map(
      [...selectedPeople, ...(people.value || [])].map((person) => [person.id, person])
    ).values()
  ]
})
const peopleSearchEntries = computed(() =>
  peopleOptions.value.map((person) => ({
    person,
    matches: createPersonSearch(person.nickname)
  }))
)
const filteredPeopleOptions = computed(() =>
  peopleSearchEntries.value
    .filter(({ matches }) => matches(peopleKeyword.value))
    .map(({ person }) => person)
)
const loadPeople = async (visible: boolean, refresh = false) => {
  if (!visible) {
    filterPeople('')
    return
  }
  if (people.value && !refresh) return
  if (!peopleRequest) {
    peopleLoading.value = true
    peopleRequest = getSharedReagentPeople()
      .then((users) => {
        people.value = users
      })
      .finally(() => {
        peopleLoading.value = false
        peopleRequest = undefined
      })
  }
  await peopleRequest
}
const suggestPeople = async (input: string) => {
  const keyword = normalizePersonKeyword(input)
  if (!keyword) return []
  try {
    await loadPeople(true)
  } catch {
    return []
  }
  const names = peopleSearchEntries.value
    .filter(({ matches }) => matches(keyword))
    .map(({ person }) => person.nickname)
  return [...new Set(names)].slice(0, 20).map((value) => ({ value }))
}
const exportBas = async () => {
  if (exportingBas.value) return
  exportingBas.value = true
  try {
    const data = await MatrixInboundApi.exportBas(params())
    download.excel(data, '基质编号数据.xlsx')
  } finally {
    exportingBas.value = false
  }
}
onMounted(async () => {
  managedSites.value = await MatrixInboundApi.getScope()
  const id = Number(route.query.id)
  await load()
  if (Number.isSafeInteger(id) && id > 0) await openDetail(id)
})
</script>

<style scoped>
.matrix-search {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 10px 12px;
  margin-bottom: 0;
}

.matrix-search :deep(.el-form-item) {
  margin-right: 0;
  margin-bottom: 0;
}

.matrix-search-actions {
  flex-shrink: 0;
}

.matrix-header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.matrix-header-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.matrix-toolbar {
  display: flex;
  justify-content: flex-start;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 12px;
}

.matrix-date-filter :deep(.el-form-item) {
  margin-right: 0;
  margin-bottom: 0;
}

.matrix-list-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.registration-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
  font-size: 18px;
}

:deep(.el-table .matrix-urgent-row) {
  --el-table-tr-bg-color: var(--el-color-danger-light-9);
}

:deep(.el-table .matrix-urgent-row > td.el-table__cell) {
  background-color: var(--el-color-danger-light-9) !important;
}

.registration-info :deep(.el-descriptions__label) {
  width: 180px;
  white-space: nowrap;
}

.registration-info :deep(.el-descriptions__content) {
  overflow-wrap: anywhere;
}

:deep(.matrix-design-header),
:deep(.matrix-design-header .cell) {
  white-space: nowrap;
}
</style>
