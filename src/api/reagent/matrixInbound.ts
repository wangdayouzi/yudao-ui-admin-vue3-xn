import request from '@/config/axios'

export type MatrixInboundSite = 'NINGBO' | 'SHANGHAI'
export interface MatrixInboundRecord {
  id: number
  site: MatrixInboundSite
  basNo: string
  matrixKind: 'B' | 'P'
  applicantId?: number
  submitterName?: string
  applicantName: string
  appointmentUserIds: number[]
  createdAt: string
  appointmentDate: string | null
  limsDesigned: boolean | null
  limsInbound: boolean | null
  inboundStatus: number
  exceptionRemark: string | null
  registeredAt: string | null
  registeredName: string | null
  version: number
  urgent: boolean
}
export interface MatrixInboundLog {
  action: string
  operatorName: string
  fromStatus: number
  toStatus: number
  remark: string
  createdAt: string
}
export interface MatrixInboundQuery {
  pageNo?: number
  pageSize?: number
  site?: string
  basNo?: string
  applicantName?: string
  matrixKind?: string
  result?: string
  view?: string
  dateOrder?: string
  from?: string
  to?: string
}
export interface MatrixInboundSave {
  site: string
  matrixKind: string
  appointmentDate: string
  limsDesigned?: boolean
  urgent: boolean
  appointmentUserIds: number[]
}
const url = '/reagent/matrix-inbound'
export const getPage = (params: MatrixInboundQuery) =>
  request.get<{ list: MatrixInboundRecord[]; total: number }>({ url: `${url}/page`, params })
export const getRecord = (id: number) =>
  request.get<MatrixInboundRecord>({ url: `${url}/get`, params: { id } })
export const getScope = () => request.get<MatrixInboundSite[]>({ url: `${url}/scope` })
export const getLogs = (id: number) =>
  request.get<MatrixInboundLog[]>({ url: `${url}/logs`, params: { id } })
export const create = (data: MatrixInboundSave & { requestId: string }) =>
  request.post<MatrixInboundRecord>({ url: `${url}/create`, data })
export const update = (
  data: Omit<MatrixInboundSave, 'site' | 'matrixKind'> & { id: number; version: number }
) => request.put({ url: `${url}/update`, data })
export const register = (data: {
  id: number
  version: number
  inboundStatus: number
  exceptionRemark: string
}) => request.put({ url: `${url}/register`, data })
export const remove = (id: number, version: number) =>
  request.delete({ url: `${url}/delete`, params: { id, version } })
export const exportExcel = (params: MatrixInboundQuery) =>
  request.download({ url: `${url}/export-excel`, params })
export const exportBas = (params: MatrixInboundQuery) =>
  request.download({ url: `${url}/export-bas`, params })
