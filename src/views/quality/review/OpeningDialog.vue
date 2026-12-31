<script setup lang="ts">
import type { OpeningAdjustment, OpeningNumber, OpeningPreview } from '@/api/quality'
import { projectNumberError } from '../projectNumber'
import { watch } from 'vue'
import { ElMessage } from 'element-plus'
import { adjustOpening, getOpening, previewOpening, saveOpening } from '@/api/quality'
import ProjectSelect from '../ProjectSelect.vue'
import { useQualityTenant } from '../useQualityTenant'
const isCurrent = useQualityTenant()
const emit = defineEmits(['changed'])

const visible = ref(false)
const saving = ref(false)
const baseId = ref('')
const projectError = ref('')
const current = ref<OpeningNumber>()
const loading = ref(false)
const lastNo = ref('')
const mode = ref<OpeningAdjustment['mode']>('ADVANCE')
const preview = shallowRef<OpeningPreview>()
const previewing = ref(false)
const reason = ref('')
const confirmReuse = ref(false)
const issued = computed(() => !!current.value?.issued)
const shift = computed(() => issued.value && mode.value === 'SHIFT')
const cannotAdjustNext = computed(() => {
  const state = current.value
  return (
    !!state?.issued && state.lastNo >= 998 && (state.maxIssuedNo ?? state.lastNo) >= state.lastNo
  )
})
const minimum = computed(() => {
  if (!current.value?.issued || shift.value) return 0
  return current.value.maxIssuedNo ?? current.value.lastNo
})
const range = computed(() => (minimum.value === 998 ? '998' : minimum.value + ' 至 998'))
const numberError = computed(() => {
  if (!lastNo.value) return ''
  const value = Number(lastNo.value)
  if (!/^\d{1,3}$/.test(lastNo.value) || value < minimum.value || value > 998) {
    return '请输入整数，范围为 ' + range.value
  }
  if (current.value?.issued && !shift.value && value === current.value.lastNo) {
    return '与当前末号相同，无需调整'
  }
  return ''
})
const valid = computed(() => !!lastNo.value && !numberError.value)
const target = computed(() => {
  if (!current.value || current.value.baseId !== baseId.value) return undefined
  return {
    baseId: baseId.value,
    expectedLastNo: current.value.lastNo,
    lastNo: Number(lastNo.value)
  }
})
const canSave = computed(
  () => !!target.value && valid.value && !saving.value && !previewing.value && !preview.value
)
const canApply = computed(
  () =>
    !!target.value &&
    !!preview.value?.token &&
    !saving.value &&
    (!shift.value || confirmReuse.value) &&
    !!reason.value.trim() &&
    reason.value.trim().length <= 300
)
const reuseWarning = computed(() => {
  const plan = preview.value
  if (!plan || !shift.value) return ''
  // 旧报告可能仍是斜杠编号。同一项目只需比较末尾的三位流水号。
  const old = new Set(plan.changes.map((row) => row.oldNo.slice(-3)))
  const reused = plan.changes.filter((row) => old.has(row.newNo.slice(-3)))
  if (reused.length) {
    return reused.length + ' 个旧编号将对应其他报告，例如 ' + reused[0].newNo + '。'
  }
  if (plan.nextNo && old.has(plan.nextNo.slice(-3))) {
    return '下一份报告将重新使用旧编号 ' + plan.nextNo + '。'
  }
  return plan.offset < 0 ? '后续发号可能重新使用旧编号。' : '请核对新编号是否已被线下报告占用。'
})
const nextNo = computed(() => {
  if (shift.value) return ''
  return valid.value && target.value
    ? target.value.baseId + '-QC-P' + String(Number(lastNo.value) + 1).padStart(3, '0')
    : ''
})
let sequence = 0
let previewSequence = 0
function invalidatePreview() {
  previewSequence++
  previewing.value = false
  preview.value = undefined
  reason.value = ''
  confirmReuse.value = false
}
watch(
  mode,
  () => {
    lastNo.value = ''
  },
  { flush: 'sync' }
)
watch([current, lastNo, mode], invalidatePreview, { flush: 'sync' })

async function selectProject(value?: string) {
  if (saving.value) return
  const n = ++sequence
  const id = value?.trim() || ''
  baseId.value = id
  projectError.value = id ? projectNumberError(id) : ''
  current.value = undefined
  mode.value = 'ADVANCE'
  lastNo.value = ''
  loading.value = !!id && !projectError.value && isCurrent()
  if (!loading.value) return
  try {
    const result = await getOpening(id)
    if (n !== sequence || !isCurrent() || baseId.value !== id) return
    if (result.baseId !== id) {
      projectError.value = '返回的项目号与当前项目号不一致，请重新选择或输入'
      return
    }
    current.value = result
    if (cannotAdjustNext.value) mode.value = 'SHIFT'
    lastNo.value = result.issued ? '' : String(result.lastNo)
  } catch (error) {
    if (n === sequence && isCurrent()) throw error
  } finally {
    if (n === sequence) loading.value = false
  }
}
function open() {
  if (saving.value) return
  selectProject()
  visible.value = true
}
function close() {
  sequence++
  loading.value = false
  current.value = undefined
  invalidatePreview()
}
async function submit() {
  if (!isCurrent() || !target.value || !canSave.value) return
  if (issued.value) {
    const n = ++previewSequence
    previewing.value = true
    try {
      const result = await previewOpening({ ...target.value, mode: mode.value })
      if (n === previewSequence && isCurrent()) preview.value = result
    } catch (error) {
      if (n === previewSequence && isCurrent()) throw error
    } finally {
      if (n === previewSequence) previewing.value = false
    }
    return
  }
  saving.value = true
  try {
    const result = await saveOpening(target.value)
    if (!isCurrent()) return
    ElMessage.success('已保存，下一份报告编号为 ' + result.nextNo)
    visible.value = false
  } finally {
    saving.value = false
  }
}
async function applyAdjustment() {
  if (!isCurrent() || !target.value || !preview.value || !canApply.value) return
  saving.value = true
  try {
    const result = await adjustOpening({
      ...target.value,
      mode: mode.value,
      token: preview.value.token,
      confirmReuse: shift.value && confirmReuse.value,
      reason: reason.value.trim()
    })
    if (!isCurrent()) return
    ElMessage.success(
      result.nextNo ? '已调整，下一份报告编号为 ' + result.nextNo : '已调整，已达到编号上限'
    )
    visible.value = false
    emit('changed')
  } finally {
    saving.value = false
    invalidatePreview()
  }
}
defineExpose({ open })
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="preview ? '确认编号调整' : '编号设置'"
    width="min(660px, 95vw)"
    top="8vh"
    @close="close"
    :show-close="!saving"
    :close-on-press-escape="!saving"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <el-form v-if="!preview" label-width="120px" @submit.prevent>
      <el-form-item label="项目号" required :error="projectError">
        <ProjectSelect
          :model-value="baseId"
          :disabled="saving"
          @update:model-value="selectProject"
        />
      </el-form-item>
      <div v-loading="loading">
        <template v-if="current?.issued">
          <el-form-item label="当前末号">
            <b>P{{ String(current.lastNo).padStart(3, '0') }}</b>
            <span v-if="current.maxIssuedNo" class="ml-20px">
              已发最大号（含作废） P{{ String(current.maxIssuedNo).padStart(3, '0') }}
            </span>
          </el-form-item>
          <el-form-item label="调整方式">
            <el-radio-group v-model="mode" :disabled="saving">
              <el-radio-button value="ADVANCE" :disabled="cannotAdjustNext"
                >仅调整下一号</el-radio-button
              >
              <el-radio-button value="SHIFT">更正历史末号</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </template>
        <template v-if="current">
          <el-form-item
            :label="issued && !shift ? '调整后末号' : '历史最后序号'"
            required
            :error="numberError"
          >
            <el-input
              v-model="lastNo"
              :placeholder="range"
              :disabled="!target || saving"
              inputmode="numeric"
              @keydown.enter.prevent="submit"
            />
            <div class="project-tip" v-if="!lastNo || valid">
              <template v-if="shift"
                >填写系统外最后一份报告的序号。例如填 8，系统内首份改为
                P009。全部年份的已发报告（含作废）按相同差额前移或顺延，保留原有间隔。</template
              >
              <template v-else-if="issued"
                >末号可调高或调低，最低为已发最大号。已有报告编号保持不变。</template
              >
              <template v-else
                >尚未发号，可直接更正。历史末号为 P008 时填 8，下一份从 P009 开始。无历史编号填
                0。</template
              >
            </div>
          </el-form-item>
          <el-form-item v-if="!shift" label="下一份报告编号">
            <b class="next-number">{{ nextNo || '—' }}</b>
          </el-form-item>
        </template>
      </div>
    </el-form>
    <div v-else-if="current" class="preview">
      <p class="summary"
        ><b>{{ current.baseId }}</b> ·
        <template v-if="shift"
          >{{ preview.changes.length }} 份报告各{{ preview.offset < 0 ? '前移' : '顺延' }}
          {{ Math.abs(preview.offset) }} 号</template
        >
        <template v-else>仅调整下一号，已有报告编号不变</template>
      </p>
      <el-alert
        v-if="!shift && preview.lastNo < current.lastNo"
        type="warning"
        :closable="false"
        show-icon
        title="调低后将重新使用部分预留号，请确认这些号码未被线下报告占用。"
      />
      <template v-if="shift">
        <el-table :data="preview.changes" row-key="reviewId" max-height="30vh" border>
          <el-table-column label="当前编号" prop="oldNo" min-width="195" />
          <el-table-column label="调整后编号" prop="newNo" min-width="195" />
          <el-table-column label="版本" width="68">
            <template #default="{ row }">V{{ row.versionNo }}</template>
          </el-table-column>
          <el-table-column label="状态" width="78">
            <template #default="{ row }">{{
              row.status === 'VOID' ? '已作废' : '已确认'
            }}</template>
          </el-table-column>
        </el-table>
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          :title="reuseWarning"
          description="预留的空号也会一起移动。所有历史版本按新编号下载，版本号和作废状态不变。原邮件、纸质签字件及已归档文件不会自动更新，请核对并在空目录重新归档。"
        />
      </template>
      <el-form label-width="120px" @submit.prevent>
        <el-form-item label="下一份报告编号">
          <span class="next-number"
            >{{ current.nextNo || '已达到编号上限' }} →
            <b>{{ preview.nextNo || '已达到编号上限' }}</b></span
          >
        </el-form-item>
        <el-form-item label="调整原因" required>
          <el-input
            v-model="reason"
            type="textarea"
            :rows="2"
            maxlength="300"
            show-word-limit
            placeholder="填写调整原因，将保留在操作记录中"
            :disabled="saving"
          />
        </el-form-item>
        <el-form-item v-if="shift" label="风险确认" required>
          <el-checkbox v-model="confirmReuse" :disabled="saving" class="confirm-reuse">
            我已核对线下报告和预留号，确认旧编号可能对应其他报告
          </el-checkbox>
        </el-form-item>
      </el-form>
    </div>
    <template #footer>
      <template v-if="preview">
        <el-button :disabled="saving" @click="invalidatePreview">返回修改</el-button>
        <el-button type="primary" :loading="saving" :disabled="!canApply" @click="applyAdjustment"
          >确认应用</el-button
        >
      </template>
      <template v-else>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button
          type="primary"
          :loading="previewing || saving"
          :disabled="!canSave"
          @click="submit"
          >{{ issued ? '预览调整' : '保存' }}</el-button
        >
      </template>
    </template>
  </el-dialog>
</template>
<style scoped>
.preview {
  display: flex;
  max-height: 65vh;
  flex-direction: column;
  gap: 14px;
  overflow: auto;
}
.preview > * {
  flex-shrink: 0;
}
.summary {
  margin: 0;
  overflow-wrap: anywhere;
}

.project-tip {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.next-number {
  overflow-wrap: anywhere;
}

.confirm-reuse {
  height: auto;
  white-space: normal;
}

.confirm-reuse :deep(.el-checkbox__label) {
  white-space: normal;
  line-height: 1.6;
}
</style>
