import type { FindingTiming, ReportForm } from '@/api/quality'
import { isAnswered, overdueTypes } from '@/api/quality'
import { hasDelayPlan } from './replyTiming'

export type ReplyScope = '' | 'OPEN' | 'PENDING' | 'DEFERRING' | 'PAST_EXPECTED' | 'DEFERRED'

// 报告进度按已回复条数划分。跟进范围按单条发现项匹配，一份报告可以落入多个范围。
export const replyMetrics = [
  { label: '待回复', key: 'pendingCount' },
  { label: '部分回复', key: 'partialCount' },
  { label: '已回复', key: 'answeredCount' },
  { label: '无需回复', key: 'exemptCount' }
]
export const scopeMetrics = [
  { scope: 'OPEN', key: 'openReportCount', label: '未全部回复' },
  { scope: 'PENDING', key: 'overdueCount', label: overdueTypes.PENDING },
  { scope: 'DEFERRING', key: 'deferringReportCount', label: overdueTypes.DEFERRING },
  { scope: 'PAST_EXPECTED', key: 'pastExpectedReportCount', label: overdueTypes.PAST_EXPECTED },
  { scope: 'DEFERRED', key: 'deferredReportCount', label: '已登记延期（含已回复）' }
] as const

export function incompatibleProgress(scope?: ReplyScope, status?: string) {
  if (!scope || !status) return false
  return status === '无需回复' || (status === '已回复' && scope !== 'DEFERRED')
}

// 用已保存的回复和服务端判定定位，避免刚选择延期或正在输入回复的发现项突然消失。
export function matchesFinding(
  scope: ReplyScope,
  row: ReportForm['findings'][number],
  timing?: FindingTiming
) {
  if (!scope) return true
  if (scope === 'DEFERRED') return hasDelayPlan(row)
  if (isAnswered(row)) return false
  if (scope === 'OPEN') return true
  if (scope === 'PENDING') return !hasDelayPlan(row) && !!timing?.overdue
  return hasDelayPlan(row) && (scope === 'DEFERRING' || !!timing?.expectedDatePassed)
}

export function matchingNumbers(
  scope: ReplyScope | undefined,
  form: ReportForm | undefined,
  timings: Record<string, FindingTiming> = {}
) {
  if (!scope || !form) return []
  return form.findings.flatMap((row, index) =>
    matchesFinding(scope, row, timings[row.findingKey]) ? [index + 1] : []
  )
}
