<script lang="ts" setup>
import type { PmsWorkItemImportRespVO } from '@/api/pms/pm/workitem'

import { getWorkItemImportTemplate, importWorkItemList } from '@/api/pms/pm/workitem'
import { ExcelImportForm } from '@/components/excel-import-form'
import { DICT_TYPE, PmsWorkItemType } from '@/utils/constants'
import { getDictLabel } from '@/utils/dict'

defineOptions({ name: 'PmsWorkItemImportForm' })
const emit = defineEmits<{ success: [] }>()

const importFormRef = ref<InstanceType<typeof ExcelImportForm>>()
const projectId = ref(0)
const workItemType = ref<number>(PmsWorkItemType.TASK)
const workItemTypeName = computed(() =>
  getDictLabel(DICT_TYPE.PMS_WORK_ITEM_TYPE, workItemType.value)
)

/** 打开弹窗 */
function open(currentProjectId: number, currentWorkItemType: number) {
  projectId.value = currentProjectId
  workItemType.value = currentWorkItemType
  importFormRef.value?.open()
}

/** 导入工作项：按当前项目和工作项类型导入 */
async function handleImport(file: File) {
  const check = await importWorkItemList(projectId.value, workItemType.value, file, undefined, true)
  const errors = Object.entries(check.data.failureReasons)
  if (errors.length) {
    await ElMessageBox.alert(
      errors.map(([row, reason]) => '第 ' + row + ' 行 ' + reason).join('；'),
      '校验未通过，未写入任务'
    )
    throw new Error('请修正导入数据')
  }
  await ElMessageBox.confirm(
    '本次将新增 ' + check.data.successCount + ' 条任务，确认导入？',
    '导入预览'
  )
  return importWorkItemList(projectId.value, workItemType.value, file)
}

/** 拼接导入结果：成功数量、失败数量各占一行，失败原因每条一行 */
function formatResult(response: IResponse<PmsWorkItemImportRespVO>) {
  const failureEntries = Object.entries(response.data.failureReasons)
  let text = `导入成功数量：${response.data.successCount}`
  text += `\n导入失败数量：${failureEntries.length}`
  for (const [row, reason] of failureEntries) {
    text += `\n第 ${row} 行：${reason}`
  }
  return text
}

/** 供父组件打开表单弹窗 */
defineExpose({ open })
</script>

<template>
  <ExcelImportForm
    ref="importFormRef"
    :title="`${workItemTypeName}导入`"
    :import-api="handleImport"
    :template-api="getWorkItemImportTemplate"
    template-file-name="工作项导入模板.xlsx"
    :format-result="formatResult"
    @success="emit('success')"
  >
    <div class="mb-8px text-12px text-[var(--el-text-color-regular)]">
      处理人填用户编号。业务字段每行填写一项，如「证书编号：ABC123」，多选用顿号分隔。提交前会逐行校验。
    </div>
  </ExcelImportForm>
</template>
