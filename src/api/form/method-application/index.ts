import request from '@/config/axios'

export interface MethodApplicationDetails {
  platform?: '生物分析部' | '生化平台' | null
  sponsor: string
  analyte: string
  methodTitle: string
  directorId?: number
  remark?: string
}

export interface MethodApplication extends MethodApplicationDetails {
  id: string
  methodNo: string
  draftNo: string
  directorName: string
  applicantId?: number | null
  applicantName?: string | null
  createdAt?: number | null
  revision: number
}

export interface MethodApplicationQuery {
  pageNo?: number
  pageSize?: number
  keyword?: string
  applicantId?: number
  createdFrom?: string
  createdTo?: string
}

const url = '/form/method-application'

export const getPage = (params: MethodApplicationQuery) =>
  request.get<{ list: MethodApplication[]; total: number }>({ url: url + '/page', params })

export const exportExcel = (params: MethodApplicationQuery, sortOrder: string) =>
  request.download<Blob>({ url: url + '/export', params: { ...params, sortOrder } })

export const create = (requestId: string, details: MethodApplicationDetails) =>
  request.post<MethodApplication>({ url: url + '/create', data: { requestId, details } })

export const update = (id: string, revision: number, details: MethodApplicationDetails) =>
  request.put<boolean>({ url: url + '/update', data: { id, revision, details } })

export interface MethodApplicationHistory {
  operator: string
  changedAt: number
  before: MethodApplicationDetails & { directorName: string }
  after: MethodApplicationDetails & { directorName: string }
}

export const getHistory = (id: string) =>
  request.get<MethodApplicationHistory[]>({ url: url + '/history', params: { id } })
