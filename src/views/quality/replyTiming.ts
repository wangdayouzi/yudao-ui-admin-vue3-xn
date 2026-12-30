import type { FindingTiming, ReportForm } from '@/api/quality'
import { isAnswered, overdueTypes } from '@/api/quality'

// 列表优先使用服务端本次查询的业务日期。详情没有查询日期时按相同的上海时区显示。
const shanghai = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
export const today = () => shanghai.format(new Date())

// 只计算两个日期相隔的自然日。是否逾期和是否允许改为正常回复均以服务端为准。
function daysSince(date: string | undefined, asOf: string) {
  if (!date) return 0
  const elapsed = Date.parse(asOf.slice(0, 10)) - Date.parse(date.slice(0, 10))
  return elapsed > 0 ? Math.floor(elapsed / 86400000) : 0
}

export function hasDelayPlan(row: ReportForm['findings'][number]) {
  return !!(row.expectedDate && row.overdueReason?.trim())
}

export function canAllowNormalReply(row: ReportForm['findings'][number], timing?: FindingTiming) {
  return !!timing && !isAnswered(row) && (timing.overdue || hasDelayPlan(row))
}

// 逾期是未处理提醒。登记延期后仅按预计完成日期提示进度。
export function overdueLabel(due: string | undefined, asOf: string) {
  const days = daysSince(due, asOf)
  return days ? `逾期 ${days} 天` : '逾期'
}

// 状态标签只反映处理进度。逾期天数跟随截止日期展示，QC 操作原因保留在详情和修改记录。
export function findingReplyStatus({
  answered,
  registered,
  late
}: {
  answered: boolean
  registered: boolean
  late: boolean
}) {
  if (answered) return { text: overdueTypes.ANSWERED, tone: 'success' } as const
  if (registered) return { text: overdueTypes.DEFERRING, tone: 'warning' } as const
  if (late) return { text: overdueTypes.PENDING, tone: 'danger' } as const
  return { text: '待回复', tone: 'info' } as const
}

export function replyDueLabel(due: string | undefined, asOf: string, late: boolean) {
  if (!due) return ''
  const days = late ? daysSince(due, asOf) : 0
  return '回复截止 ' + due + (days ? ' · 逾期 ' + days + ' 天' : '')
}

export function expectedLabel(expected?: string, asOf = today()) {
  if (!expected) return '未填写预计完成日期'
  const days = daysSince(expected, asOf)
  if (days) return `已超过预计完成日期 ${days} 天`
  return expected === asOf ? '预计今天完成' : `预计完成 ${expected}`
}
