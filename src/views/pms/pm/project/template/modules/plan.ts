export interface PlanRow {
  name: string
  priority?: number
  description?: string
  fieldKeys?: string
  fieldValues?: string
  phase?: string
  role?: string
  handlerRoles?: Record<string, string>
  handlers?: Record<string, number>
  reviewRole?: string
  days?: number
  fixedDate?: string
  parentNo?: number
  assignee?: number
  reviewer?: number
}

export function readPlan(
  text?: string,
  states?: { code: string; review?: boolean; handlerRole?: string }[]
): PlanRow[] {
  const rows = JSON.parse(text || '[]')
  if (!Array.isArray(rows)) throw new Error('任务计划格式无效')
  const first = states?.find((x) => x.review && !x.handlerRole)?.code
  for (const row of rows) {
    if (first && row.reviewRole) {
      row.handlerRoles = { ...row.handlerRoles, [first]: row.reviewRole }
      delete row.reviewRole
    }
  }
  return rows
}
export function checkPlan(rows: PlanRow[], creating = false, _uid?: number) {
  if (rows.length > 500) return '每个模板最多包含 500 条任务'
  for (const [index, row] of rows.entries()) {
    const prefix = '第 ' + (index + 1) + ' 行'
    if (!row.name?.trim()) return prefix + '请填写任务名称'
    if (row.days != null && (!Number.isInteger(row.days) || row.days < 0 || row.days > 36500))
      return prefix + '请检查截止日期'
    if (
      row.parentNo != null &&
      (!Number.isInteger(row.parentNo) ||
        row.parentNo < 1 ||
        row.parentNo > index ||
        rows[row.parentNo - 1].parentNo)
    )
      return prefix + '请选择前面的一级任务作为父任务'
    if (row.parentNo) {
      const parent = rows[row.parentNo - 1]
      if (
        Object.values(parent.handlerRoles || {}).some(Boolean) ||
        Object.values(parent.handlers || {}).some(Boolean)
      )
        return '请将主任务「' + parent.name + '」的状态处理人移到子任务'
    }
    if (
      creating &&
      Object.keys(row.handlerRoles || {}).some((k) => row.handlerRoles?.[k] && !row.handlers?.[k])
    )
      return prefix + '请选择状态处理人'
  }
}
