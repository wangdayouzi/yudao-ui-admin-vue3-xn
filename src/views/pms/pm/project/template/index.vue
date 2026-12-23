<!-- 项目模板列表页 -->
<script lang="ts" setup>
import type { FormInstance } from 'element-plus'

import type {
  PmsProjectTemplatePageReqVO,
  PmsProjectTemplateRespVO
} from '@/api/pms/pm/project/template'

import { deleteProjectTemplate, getProjectTemplatePage } from '@/api/pms/pm/project/template'
import { DICT_TYPE } from '@/utils/constants'
import { getIntDictOptions } from '@/utils/dict'
import { readPlan } from './modules/plan'
import ProjectForm from '../components/project-form.vue'
const projectForm = ref<InstanceType<typeof ProjectForm>>()
const preview = ref<PmsProjectTemplateRespVO>()
const show = ref(false)
function inspect(t: PmsProjectTemplateRespVO) {
  preview.value = t
  show.value = true
}
function useTemplate(t: PmsProjectTemplateRespVO) {
  show.value = false
  projectForm.value?.open(undefined, t)
}

import ProjectTemplateForm from './modules/form.vue'

defineOptions({ name: 'PmsProjectTemplate' })

const message = useMessage()
const { t } = useI18n()

const loading = ref(true)
const total = ref(0)
const list = ref<PmsProjectTemplateRespVO[]>([])
const queryParams = reactive<PmsProjectTemplatePageReqVO>({
  pageNo: 1,
  pageSize: 10,
  name: undefined,
  projectType: 1,
  status: undefined
})
const queryFormRef = ref<FormInstance>()
const formRef = ref<InstanceType<typeof ProjectTemplateForm>>()

/** 刷新列表 */
async function handleRefresh() {
  loading.value = true
  try {
    const data = await getProjectTemplatePage(queryParams)
    list.value = data.list
    total.value = data.total
  } finally {
    loading.value = false
  }
}

/** 搜索列表 */
async function handleQuery() {
  queryParams.pageNo = 1
  await handleRefresh()
}

/** 重置搜索条件 */
async function handleReset() {
  queryFormRef.value?.resetFields()
  await handleQuery()
}

/** 新增或编辑项目模板 */
function handleForm(id?: number) {
  return formRef.value?.open(id)
}

/** 删除项目模板 */
async function handleDelete(id: number) {
  try {
    await message.delConfirm()
    // 发起删除
    await deleteProjectTemplate(id)
    message.success(t('common.delSuccess'))
    // 刷新列表
    await handleRefresh()
  } catch {}
}

/** 初始化 */
onMounted(handleRefresh)
</script>

<template>
  <!-- 搜索 -->
  <ContentWrap>
    <el-form
      ref="queryFormRef"
      :inline="true"
      :model="queryParams"
      class="-mb-15px"
      label-width="68px"
    >
      <el-form-item label="模板名称" prop="name">
        <el-input
          v-model="queryParams.name"
          class="!w-240px"
          clearable
          placeholder="请输入模板名称"
          @keyup.enter="handleQuery"
        />
      </el-form-item>
      <el-form-item label="状态" prop="status">
        <el-select v-model="queryParams.status" class="!w-240px" clearable placeholder="请选择状态">
          <el-option
            v-for="dict in getIntDictOptions(DICT_TYPE.COMMON_STATUS)"
            :key="dict.value"
            :label="dict.label"
            :value="dict.value"
          />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button @click="handleQuery"><Icon icon="ep:search" />搜索</el-button>
        <el-button @click="handleReset"><Icon icon="ep:refresh" />重置</el-button>
        <el-button
          v-hasPermi="['pms:pm:project-template:create']"
          plain
          type="primary"
          @click="handleForm()"
        >
          <Icon icon="ep:plus" />新增
        </el-button>
      </el-form-item>
    </el-form>
  </ContentWrap>

  <!-- 列表 -->
  <ContentWrap>
    <el-table v-loading="loading" :data="list">
      <el-table-column label="模板名称" min-width="220"
        ><template #default="{ row }">
          <el-button link type="primary" @click="inspect(row)">{{ row.name }}</el-button>
          <div v-if="row.description" class="text-12px text-gray-500 mt-4px">{{
            row.description
          }}</div>
        </template></el-table-column
      >
      <el-table-column label="模板内容" min-width="210"
        ><template #default="{ row }">
          {{ readPlan(row.taskPlan).length }} 项任务 · {{ row.statuses?.length || 0 }} 个状态 ·
          {{ JSON.parse(row.fieldSchema || '[]').length }} 个字段
        </template></el-table-column
      >
      <el-table-column align="center" label="状态" prop="status" width="90">
        <template #default="scope">
          <DictTag :type="DICT_TYPE.COMMON_STATUS" :value="scope.row.status" />
        </template>
      </el-table-column>
      <el-table-column align="center" fixed="right" label="操作" width="260">
        <template #default="scope">
          <el-button
            link
            v-hasPermi="['pms:pm:project-template:create']"
            @click="formRef?.open(scope.row.id, undefined, true)"
            >复制</el-button
          >

          <el-button
            v-if="scope.row.status === 0"
            v-hasPermi="['pms:pm:project:create']"
            link
            type="primary"
            @click="useTemplate(scope.row)"
            >用模板建项目</el-button
          >
          <el-button
            v-hasPermi="['pms:pm:project-template:update']"
            link
            type="primary"
            @click="handleForm(scope.row.id)"
          >
            编辑
          </el-button>
          <el-button
            v-hasPermi="['pms:pm:project-template:delete']"
            link
            type="danger"
            @click="handleDelete(scope.row.id)"
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <!-- 分页 -->
    <Pagination
      v-model:limit="queryParams.pageSize"
      v-model:page="queryParams.pageNo"
      :total="total"
      @pagination="handleRefresh"
    />
  </ContentWrap>

  <!-- 表单弹窗 -->
  <ProjectForm ref="projectForm" />
  <Dialog v-model="show" :title="preview?.name + ' · 计划预览'" width="min(920px,95vw)">
    <p class="mb-12px"
      >版本 {{ preview?.versionNo }}　任务状态　{{
        preview?.statuses
          .map((s) => s.name + (s.review ? '（' + (s.handlerRole || '按任务指定') + '）' : ''))
          .join('、')
      }}</p
    >
    <p v-for="f in JSON.parse(preview?.fieldSchema || '[]')" :key="f.id"
      >{{ f.scope === 'project' ? '项目' : '任务' }} · {{ f.name }}
      {{ f.required === 'optional' ? '' : '（必填）' }}</p
    >
    <el-table
      class="mt-12px"
      max-height="42vh"
      :data="readPlan(preview?.taskPlan)"
      empty-text="此模板仅复用项目设置"
    >
      <el-table-column label="分类" prop="phase" />
      <el-table-column label="任务" min-width="175"
        ><template #default="{ row }"
          >{{ row.parentNo ? '↳ ' : '' }}{{ row.name }}</template
        ></el-table-column
      >
      <el-table-column label="执行角色" prop="role" />
      <el-table-column label="处理角色"
        ><template #default="{ row }">{{
          Object.values(row.handlerRoles || {}).join('、') || row.reviewRole || '—'
        }}</template></el-table-column
      >
      <el-table-column label="截止"
        ><template #default="{ row }">{{
          row.days == null ? '不排期' : row.days === 0 ? '开始当天' : '开始后 ' + row.days + ' 天'
        }}</template></el-table-column
      >
    </el-table>
    <template #footer
      ><el-button @click="show = false">关闭</el-button>
      <el-button
        v-if="preview && preview.status === 0"
        v-hasPermi="['pms:pm:project:create']"
        type="primary"
        @click="useTemplate(preview)"
        >用模板建项目</el-button
      ></template
    >
  </Dialog>
  <ProjectTemplateForm ref="formRef" @success="handleRefresh" />
</template>
