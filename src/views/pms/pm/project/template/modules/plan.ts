export interface PlanRow {
  name: string
  phase?: string
  role?: string
  reviewRole?: string
  days?: number
  parentNo?: number
  milestone?: boolean
  requireFile?: boolean
  assignee?: number
  reviewer?: number
}

export function readPlan(text?: string): PlanRow[] {
  const rows = JSON.parse(text || '[]')
  if (!Array.isArray(rows)) throw new Error('任务计划格式无效')
  return rows
}
export function checkPlan(rows: PlanRow[], creating = false, uid?: number) {
  if (rows.length > 500) return '每个模板最多包含 500 条任务'
  for (const [index, row] of rows.entries()) {
    const prefix = '第 ' + (index + 1) + ' 行'
    if (!row.name?.trim()) return prefix + '请填写任务名称'
    if (row.days != null && (!Number.isInteger(row.days) || row.days < 0 || row.days > 36500))
      return prefix + '请检查截止日期'
    if (row.milestone && row.days == null) return prefix + '里程碑必须设置截止日期'
    if (
      row.parentNo != null &&
      (!Number.isInteger(row.parentNo) ||
        row.parentNo < 1 ||
        row.parentNo > index ||
        rows[row.parentNo - 1].parentNo)
    )
      return prefix + '请选择前面的一级任务作为父任务'
    if (creating && row.reviewRole?.trim() && !row.reviewer) return prefix + '请选择验收人'
    if (creating && row.reviewer && row.reviewer === (row.assignee || uid))
      return prefix + '执行人和验收人必须不同'
  }
}
