import { getProject } from '@/api/pms/pm/project'
import { getWorkItem } from '@/api/pms/pm/workitem'
import type { Field } from './fields'
import FieldValues from './FieldValues.vue'
import { ElMessageBox } from 'element-plus'
import { h, ref } from 'vue'
export async function selectVersion(
  item: {
    projectId: number
    id?: number
    submittedBy?: number
    status?: number
  },
  target?: { handlerMode?: string; statusType: number }
) {
  if (!target || item.status === 3 || (!target.handlerMode && target.statusType !== 3)) return
  const stage = target.statusType === 3 ? 'done' : 'review'
  const project = await getProject(item.projectId)
  const evidence: { fieldValues?: string } = {}
  if (project.fieldSchema && item.id) {
    const current = await getWorkItem(item.id)
    const keys = JSON.parse(current.fieldKeys || '[]')
    const data = JSON.parse(current.fieldValues || '{}')
    const missing = (JSON.parse(project.fieldSchema) as Field[]).filter(
      (f) =>
        f.scope === 'task' &&
        !f.disabled &&
        f.required === stage &&
        (!f.selectedOnly || keys.includes(f.id)) &&
        (data[f.id] == null || String(data[f.id]).trim() === '')
    )
    if (missing.length) {
      const draft = ref(current.fieldValues || '{}')
      await ElMessageBox({
        title: '请补齐任务信息',
        showCancelButton: true,
        message: () =>
          h(FieldValues, {
            schema: JSON.stringify(missing),
            scope: 'task',
            keys: current.fieldKeys,
            modelValue: draft.value,
            'onUpdate:modelValue': (value?: string) => {
              draft.value = value || '{}'
            }
          })
      })
      evidence.fieldValues = draft.value
    }
  }
  return evidence
}
