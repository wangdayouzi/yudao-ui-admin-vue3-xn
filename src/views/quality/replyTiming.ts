import type { OverdueMode, ReportForm } from '@/api/quality'

// 列表优先使用服务端本次查询的业务日期。详情没有查询日期时按相同的上海时区显示。
const shanghai = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
export const today = () => shanghai.format(new Date())

// 只计算两个日期相隔的自然日。逾期判定始终来自服务端，允许 QC 单独调整。
function daysSince(date: string | undefined, asOf: string) {
  if (!date) return 0
  const elapsed = Date.parse(asOf.slice(0, 10)) - Date.parse(date.slice(0, 10))
  return elapsed > 0 ? Math.floor(elapsed / 86400000) : 0
}

export function hasDelayPlan(row: ReportForm['findings'][number]) {
  return !!(row.expectedDate && row.overdueReason?.trim())
}

// 逾期是未处理提醒。登记延期后仅按预计完成日期提示进度。
export function overdueLabel(due: string | undefined, asOf: string) {
  const days = daysSince(due, asOf)
  return days ? `逾期 ${days} 天` : '逾期'
}

export function findingReplyStatus({
  answered,
  registered,
  late,
  dueDate,
  asOf,
  mode
}: {
  answered: boolean
  registered: boolean
  late: boolean
  dueDate?: string
  asOf: string
  mode?: OverdueMode
}) {
  if (answered) return { text: '已回复', tone: 'success' } as const
  if (registered) return { text: '延期回复中', tone: 'warning' } as const
  if (late) {
    const delay = mode === 'OVERDUE' ? 'QC 判定逾期' : overdueLabel(dueDate, asOf)
    return { text: `未回复 · ${delay}`, tone: 'danger' } as const
  }
  return { text: mode === 'ON_TIME' ? '待回复 · QC 判定未逾期' : '待回复', tone: 'info' } as const
}

export function expectedLabel(expected?: string, asOf = today()) {
  if (!expected) return '未填写预计完成日期'
  const days = daysSince(expected, asOf)
  if (days) return `已超过预计完成日期 ${days} 天`
  return expected === asOf ? '预计今天完成' : `预计完成 ${expected}`
}
