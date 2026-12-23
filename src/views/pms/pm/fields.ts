import { computed, ref, watch } from 'vue'
import { getSimpleDeptList } from '@/api/system/dept'
import { getSimpleUserList } from '@/api/system/user'

export interface Option {
  id: string | number
  name: string
  disabled?: boolean
}
export interface Field {
  id: string
  name: string
  help?: string
  scope: 'project' | 'task'
  type: string
  managerOnly?: boolean
  selectedOnly?: boolean
  required: string
  options?: Option[]
  disabled?: boolean
  initial?: any
  searchable?: boolean
  exportable?: boolean
}
export interface Props {
  schema?: string
  scope: string
  keys?: string
}
export function useFields(props: Props, model: { value?: string }) {
  const fields = computed<Field[]>(() => {
    const keys = JSON.parse(props.keys || '[]')
    return JSON.parse(props.schema || '[]').filter(
      (f: Field) =>
        f.scope === props.scope &&
        (!f.selectedOnly || keys.includes(f.id)) &&
        (!f.disabled || data.value[f.id] != null)
    )
  })
  const data = computed(() => JSON.parse(model.value || '{}'))
  const users = ref<Option[]>([])
  const depts = ref<Option[]>([])
  watch(
    fields,
    async (list) => {
      if (list.some((f) => f.type === 'dept') && !depts.value.length)
        depts.value = (await getSimpleDeptList()).map((d) => ({ id: d.id, name: d.name }))
      if (list.some((f) => f.type === 'user') && !users.value.length)
        users.value = (await getSimpleUserList()).map((d) => ({ id: d.id, name: d.nickname }))
    },
    { immediate: true }
  )
  function options(f: Field): Option[] {
    if (f.type === 'dept') return depts.value
    if (f.type === 'user') return users.value
    return f.options || []
  }
  function value(f: Field) {
    return Object.prototype.hasOwnProperty.call(data.value, f.id) ? data.value[f.id] : f.initial
  }
  function set(f: Field, input: any) {
    if (f.disabled) return
    model.value = JSON.stringify({ ...data.value, [f.id]: input ?? null })
  }
  return { fields, options, value, set }
}
