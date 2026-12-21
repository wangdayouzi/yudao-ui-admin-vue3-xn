<!-- 定时任务新增和编辑表单 -->
<script lang="ts" setup>
import type { FormInstance, FormRules } from 'element-plus'

import type { JobSaveReqVO } from '@/api/infra/job'

import { createJob, getJob, updateJob } from '@/api/infra/job'
import { CronTab } from '@/components/cron-tab'

defineOptions({ name: 'JobForm' })
const emit = defineEmits<{ success: [] }>()

const { t } = useI18n()
const message = useMessage()

const dialogVisible = ref(false)
const title = computed(() => `${formData.value.id ? '编辑' : '新增'}定时任务`)
const formLoading = ref(false)
const defaultData: Partial<JobSaveReqVO> = {
  name: '',
  handlerName: '',
  handlerParam: '',
  cronExpression: '',
  retryCount: undefined,
  retryInterval: undefined,
  monitorTimeout: undefined
}
const formData = ref<Partial<JobSaveReqVO>>({ ...defaultData })
const formRules = reactive<FormRules<JobSaveReqVO>>({
  name: [{ required: true, message: '任务名称不能为空', trigger: 'blur' }],
  handlerName: [{ required: true, message: '处理器的名字不能为空', trigger: 'blur' }],
  cronExpression: [{ required: true, message: 'CRON 表达式不能为空', trigger: 'blur' }],
  retryCount: [{ required: true, message: '重试次数不能为空', trigger: 'blur' }],
  retryInterval: [{ required: true, message: '重试间隔不能为空', trigger: 'blur' }]
})
const formRef = ref<FormInstance>()

/** 打开表单 */
async function open(id?: number) {
  resetForm()
  dialogVisible.value = true
  if (!id) {
    return
  }
  formData.value.id = id
  formLoading.value = true
  try {
    formData.value = await getJob(id)
  } catch (error) {
    dialogVisible.value = false
    throw error
  } finally {
    formLoading.value = false
  }
}

/** 提交表单 */
async function submitForm() {
  // 校验表单
  const valid = await formRef.value?.validate(() => undefined)
  if (!valid) {
    return
  }
  formLoading.value = true
  try {
    // 提交请求
    const data = formData.value as JobSaveReqVO
    if (data.id) {
      await updateJob(data)
      message.success(t('common.updateSuccess'))
    } else {
      await createJob(data)
      message.success(t('common.createSuccess'))
    }
    dialogVisible.value = false
    // 发送操作成功的事件
    emit('success')
  } finally {
    formLoading.value = false
  }
}

/** 重置表单 */
function resetForm() {
  formData.value = { ...defaultData }
  formRef.value?.clearValidate()
}

/** 供父组件打开表单弹窗 */
defineExpose({ open })
/**
 * ERP 同步/推送任务的参数提示（按处理器名字动态切换）
 */
const handlerParamPlaceholder = computed(() => {
  const h = formData.value.handlerName
  if (h === 'erpSyncJob') return '如 60:60（分段回填）或 2023-04-01~2023-08-31（日期范围）'
  if (h === 'erpPushJob') return '如 5000（每类处理行数，可留空用默认 1000）'
  return '请输入处理器的参数'
})
const handlerParamHint = computed(() => {
  const h = formData.value.handlerName
  if (h === 'erpSyncJob') {
    return 'erpSyncJob 参数格式：\n' +
      '· N —— 回溯 N 天（默认 1，只拉今天）\n' +
      '· N:offset —— 分段回填：每段 N 天，终点=今天往前 offset 天。如 60:0=最近60天，60:60=往前第2段，逐段往前可覆盖全部历史（老库脆时最稳）\n' +
      '· begin~end —— 显式日期范围，如 2023-04-01~2023-08-31\n' +
      '每次同步会自动把 入库/领料/退料/退货/分类 一起拉取。'
  }
  if (h === 'erpPushJob') {
    return 'erpPushJob 参数：每类处理行数（默认 1000，0=1000）。\n' +
      '每次按 分类/入库/领料/退料/退货 各处理一批，多跑几轮，直到 staging 各表未推送数=0。'
  }
  return ''
})
</script>

<template>
  <Dialog :title="title" v-model="dialogVisible">
    <el-form
      ref="formRef"
      :model="formData"
      :rules="formRules"
      label-width="120px"
      v-loading="formLoading"
    >
      <el-form-item label="任务名称" prop="name">
        <el-input v-model="formData.name" placeholder="请输入任务名称" />
      </el-form-item>
      <el-form-item label="处理器的名字" prop="handlerName">
        <el-input
          :readonly="formData.id !== undefined"
          v-model="formData.handlerName"
          placeholder="请输入处理器的名字"
        />
      </el-form-item>
      <el-form-item label="处理器的参数" prop="handlerParam">
        <el-input v-model="formData.handlerParam" :placeholder="handlerParamPlaceholder" />
        <div v-if="handlerParamHint" class="param-hint">{{ handlerParamHint }}</div>
      </el-form-item>
      <el-form-item label="CRON 表达式" prop="cronExpression">
        <CronTab v-model="formData.cronExpression" placeholder="请输入 CRON 表达式" />
      </el-form-item>
      <el-form-item label="重试次数" prop="retryCount">
        <el-input
          v-model="formData.retryCount"
          placeholder="请输入重试次数。设置为 0 时，不进行重试"
        />
      </el-form-item>
      <el-form-item label="重试间隔" prop="retryInterval">
        <el-input
          v-model="formData.retryInterval"
          placeholder="请输入重试间隔，单位：毫秒。设置为 0 时，无需间隔"
        />
      </el-form-item>
      <el-form-item label="监控超时时间" prop="monitorTimeout">
        <el-input v-model="formData.monitorTimeout" placeholder="请输入监控超时时间，单位：毫秒" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button type="primary" @click="submitForm" :loading="formLoading">确 定</el-button>
      <el-button @click="dialogVisible = false">取 消</el-button>
    </template>
  </Dialog>
</template>
<style scoped>
.param-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.7;
  margin-top: 4px;
  white-space: pre-line;
}
</style>
