<script setup lang="ts">
import type { FormInstance, FormRules } from 'element-plus'
import type {
  MethodApplication as Application,
  MethodApplicationDetails as Details,
  MethodApplicationHistory
} from '@/api/form/method-application'
import { checkPermi } from '@/utils/permission'
import { getSimpleUserList } from '@/api/system/user'
import * as MethodApplicationApi from '@/api/form/method-application'
import download from '@/utils/download'
import { formatDate } from '@/utils/date'
import { generateUUID } from '@/utils'

defineOptions({ name: 'MethodApplication' })
const message = useMessage()
const rows = ref<Application[]>([])
const people = ref<{ id: number; nickname: string }[]>([])
const keyword = ref('')
const applicantId = ref<number>()
const applied = ref<{ keyword: string; applicantId?: number }>({ keyword: '' })
const page = ref(1)
const size = ref(20)
const total = ref(0)
const loading = ref(false)
const exporting = ref(false)
const saving = ref(false)
const visible = ref(false)
const editing = ref<Application>()
const formRef = ref<FormInstance>()
const form = ref<Details>({ sponsor: '', analyte: '', methodTitle: '' })
let requestId = ''
const historyVisible = ref(false)
const historyNumber = ref('')
const historyLoading = ref(false)
const historyRows = ref<MethodApplicationHistory[]>([])

const rules = computed<FormRules>(() => ({
  platform: [{ required: true, message: '请选择所属平台', trigger: 'change' }],
  sponsor: [{ required: !editing.value, message: '请填写申办方' }],
  analyte: [{ required: !editing.value, message: '请填写分析物' }],
  methodTitle: [{ required: true, message: '请填写方法名称' }],
  directorId: [{ required: true, message: '请选择专题负责人' }]
}))
const load = async () => {
  loading.value = true
  try {
    const result = await MethodApplicationApi.getPage({
      ...applied.value,
      pageNo: page.value,
      pageSize: size.value
    })
    rows.value = result.list
    total.value = result.total
  } finally {
    loading.value = false
  }
}
const search = () => {
  applied.value = { keyword: keyword.value, applicantId: applicantId.value }
  page.value = 1
  return load()
}
const reset = () => {
  keyword.value = ''
  applicantId.value = undefined
  return search()
}
const exportRows = async (sortOrder: string) => {
  if (exporting.value) return
  exporting.value = true
  try {
    const file = await MethodApplicationApi.exportExcel(applied.value, sortOrder)
    download.excel(file, '方法号申请.xlsx')
  } finally {
    exporting.value = false
  }
}
const historyFields = (history: MethodApplicationHistory) => {
  const labels = {
    sponsor: '申办方',
    analyte: '分析物',
    methodTitle: '方法名称',
    directorName: '专题负责人'
  }
  return (Object.keys(labels) as (keyof typeof labels)[])
    .filter((key) => history.before[key] !== history.after[key])
    .map((key) => ({
      label: labels[key],
      before: history.before[key] || '—',
      after: history.after[key] || '—'
    }))
}

const openHistory = async (row: Application) => {
  historyNumber.value = row.methodNo
  historyRows.value = []
  historyVisible.value = true
  historyLoading.value = true
  try {
    historyRows.value = await MethodApplicationApi.getHistory(row.id)
  } finally {
    historyLoading.value = false
  }
}

const openCreate = () => {
  if (editing.value) {
    form.value = { sponsor: '', analyte: '', methodTitle: '' }
  }
  editing.value = undefined
  requestId ||= generateUUID()
  visible.value = true
}
const openEdit = (row: Application) => {
  editing.value = row
  form.value = {
    platform: row.platform,
    sponsor: row.sponsor,
    analyte: row.analyte,
    methodTitle: row.methodTitle,
    directorId: row.directorId
  }
  visible.value = true
}
const submit = async () => {
  if (saving.value || !formRef.value) return
  saving.value = true
  try {
    if (!(await formRef.value.validate().catch(() => false))) return
    if (editing.value) {
      await MethodApplicationApi.update(editing.value.id, editing.value.revision, form.value)
      message.success('方法资料已保存')
    } else {
      const result: Application = await MethodApplicationApi.create(requestId, form.value)
      requestId = ''
      message.success('已生成方法号 ' + result.methodNo)
    }
    visible.value = false
    editing.value = undefined
    form.value = { sponsor: '', analyte: '', methodTitle: '' }
    await reset()
  } finally {
    saving.value = false
  }
}
onMounted(async () => {
  await Promise.all([
    load(),
    getSimpleUserList().then((users) => {
      people.value = users.filter((user) => user.nickname?.trim())
    })
  ])
})
</script>

<template>
  <ContentWrap>
    <el-form inline @submit.prevent="search">
      <el-form-item>
        <el-input
          v-model.trim="keyword"
          class="!w-300px"
          clearable
          maxlength="200"
          placeholder="方法号、草案号、申办方、分析物、方法名称或负责人"
          @clear="search"
        />
      </el-form-item>
      <el-form-item label="申请人">
        <el-select v-model="applicantId" filterable clearable class="!w-150px">
          <el-option
            v-for="person in people"
            :key="person.id"
            :value="person.id"
            :label="person.nickname"
          />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" native-type="submit" :loading="loading">搜索</el-button>
        <el-button @click="reset">重置</el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>
  <ContentWrap>
    <div class="mb-16px flex flex-wrap items-center gap-12px">
      <el-button v-hasPermi="['form:method:create']" type="primary" @click="openCreate">申请方法号</el-button>
      <el-dropdown v-if="checkPermi(['form:method:export'])" class="ml-auto" trigger="click" @command="exportRows">
        <el-button :loading="exporting" :disabled="exporting">
          导出 Excel <Icon icon="ep:arrow-down" class="ml-4px" />
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="TIME_DESC">申请时间 · 从新到旧</el-dropdown-item>
            <el-dropdown-item command="TIME_ASC">申请时间 · 从旧到新</el-dropdown-item>
            <el-dropdown-item command="NUMBER_ASC">方法号 · 升序</el-dropdown-item>
            <el-dropdown-item command="NUMBER_DESC">方法号 · 降序</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
    <el-table v-loading="loading" :data="rows" empty-text="暂无方法号申请">
      <el-table-column prop="platform" label="所属平台" width="115" />
      <el-table-column prop="methodNo" label="方法号" min-width="145" />
      <el-table-column prop="draftNo" label="第一版本方法草案号" min-width="190" />
      <el-table-column prop="sponsor" label="申办方" min-width="150" show-overflow-tooltip />
      <el-table-column prop="analyte" label="分析物" min-width="140" show-overflow-tooltip />
      <el-table-column prop="methodTitle" label="方法名称" min-width="200" show-overflow-tooltip />
      <el-table-column prop="directorName" label="专题负责人" width="120" />
      <el-table-column prop="applicantName" label="申请人" width="110" />
      <el-table-column label="申请时间" width="170">
        <template #default="{ row }">{{ formatDate(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="135" fixed="right">
        <template #default="{ row }">
          <el-button v-hasPermi="['form:method:update']" link type="primary" @click="openEdit(row)">修改</el-button>
          <el-button link type="primary" @click="openHistory(row)">修改记录</el-button>
        </template>
      </el-table-column>
    </el-table>
    <Pagination v-model:page="page" v-model:limit="size" :total="total" @pagination="load" />
  </ContentWrap>
  <Dialog
    v-model="visible"
    :title="editing ? '修改方法资料' : '申请方法号'"
    width="min(640px, 95vw)"
    :close-on-click-modal="false"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-width="155px" :disabled="saving">
      <el-form-item label="所属平台" prop="platform">
        <el-select v-model="form.platform" :disabled="!!editing" class="w-full" placeholder="请选择所属平台">
          <el-option label="生物分析部" value="生物分析部" />
          <el-option label="生化平台" value="生化平台" />
        </el-select>
      </el-form-item>
      <template v-if="editing">
        <el-form-item label="方法号"
          ><el-input :model-value="editing.methodNo" disabled
        /></el-form-item>
        <el-form-item label="第一版本方法草案号"
          ><el-input :model-value="editing.draftNo" disabled
        /></el-form-item>
      </template>
      <el-form-item label="申办方" prop="sponsor"
        ><el-input v-model.trim="form.sponsor" maxlength="200"
      /></el-form-item>
      <el-form-item label="分析物" prop="analyte"
        ><el-input v-model.trim="form.analyte" maxlength="200"
      /></el-form-item>
      <el-form-item label="方法名称" prop="methodTitle"
        ><el-input v-model.trim="form.methodTitle" maxlength="300"
      /></el-form-item>
      <el-form-item label="专题负责人" prop="directorId">
        <el-select v-model="form.directorId" filterable class="w-full" placeholder="搜索并选择姓名">
          <el-option
            v-for="person in people"
            :key="person.id"
            :value="person.id"
            :label="person.nickname"
          />
        </el-select>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">关闭</el-button>
      <el-button type="primary" :loading="saving" @click="submit">{{
        editing ? '保存' : '提交并发号'
      }}</el-button>
    </template>
  </Dialog>
  <Dialog v-model="historyVisible" :title="'修改记录 · ' + historyNumber" width="min(850px, 95vw)">
    <el-table v-loading="historyLoading" :data="historyRows" empty-text="暂无修改记录">
      <el-table-column type="expand">
        <template #default="{ row }">
          <el-table :data="historyFields(row)" size="small">
            <el-table-column prop="label" label="字段" width="120" />
            <el-table-column prop="before" label="修改前" />
            <el-table-column prop="after" label="修改后" />
          </el-table>
        </template>
      </el-table-column>
      <el-table-column prop="operator" label="修改人" width="150" />
      <el-table-column label="修改时间" min-width="180">
        <template #default="{ row }">{{ formatDate(row.changedAt) }}</template>
      </el-table-column>
    </el-table>
  </Dialog>
</template>
