import request from '@/config/axios'

export type AttributeType =
  | 'TEXT'
  | 'TEXTAREA'
  | 'NUMBER'
  | 'DATE'
  | 'SELECT'
  | 'MULTISELECT'
  | 'USER'
export interface AttributeDefinition {
  id?: number
  code: string
  name: string
  type: AttributeType
  options: string[]
  required: boolean
  enabled: boolean
  sortOrder: number
}
export interface KbMetadata {
  revision: number
  definitions: AttributeDefinition[]
  values: Record<string, string>
  labels: string[]
  labelColors?: Record<string, string>
}
export const listDefinitions = (spaceId: number) =>
  request.get<AttributeDefinition[]>({ url: '/kb/attribute/definitions', params: { spaceId } })
export const saveDefinition = (spaceId: number, data: AttributeDefinition) =>
  request.put({ url: '/kb/attribute/definition', params: { spaceId }, data })
export const getMetadata = (id: number) =>
  request.get<KbMetadata>({ url: '/kb/attribute/metadata', params: { id } })
export const saveMetadata = (
  id: number,
  data: Pick<KbMetadata, 'revision' | 'values' | 'labels'>
) => request.put({ url: '/kb/attribute/metadata', params: { id }, data })

export type ReviewResult = 'VALID' | 'PENDING' | 'REPLACED' | 'ABOLISHED'
export type KbCalendarDate = string | [year: number, month: number, day: number]
export interface ReviewSummary {
  spaceId?: number
  nodeId: number
  title: string
  number: string | null
  status: ReviewResult | null
  dueDate: KbCalendarDate | null
  overdue: boolean
  reminding: boolean
}
export interface ReviewRule {
  reminderUserId?: number | null
  reminderUserName?: string | null
  id?: number
  folderId: number | null
  intervalMonths: number
  remindDays: number
  enabled: boolean
}
export interface ReviewRecord {
  id: number
  result: ReviewResult
  remark: string
  reviewedBy: number
  reviewerName?: string
  reviewedOn: KbCalendarDate
}
export const reviewLabels: Record<ReviewResult, string> = {
  VALID: '有效',
  PENDING: '待确认',
  REPLACED: '已替代',
  ABOLISHED: '已作废'
}
export const getReviewSummary = (id: number) =>
  request.get<ReviewSummary>({ url: '/kb/review/summary', params: { id } })
export const listReviewHistory = (id: number) =>
  request.get<ReviewRecord[]>({ url: '/kb/review/history', params: { id } })
export const submitReview = (id: number, data: { result: ReviewResult; remark: string }) =>
  request.post({ url: '/kb/review/submit', params: { id }, data })
export const listReviewRules = (spaceId: number) =>
  request.get<ReviewRule[]>({ url: '/kb/review/rules', params: { spaceId } })
export const saveReviewRule = (spaceId: number, data: ReviewRule) =>
  request.put({ url: '/kb/review/rule', params: { spaceId }, data })
export const listReviewWorkbench = (spaceId: number | undefined, onlyDue: boolean) =>
  request.get<ReviewSummary[]>({ url: '/kb/review/workbench', params: { spaceId, onlyDue } })

export const listReviewReminders = (spaceId: number) =>
  request.get<ReviewSummary[]>({ url: '/kb/review/reminders', params: { spaceId } })
