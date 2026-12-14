import request from '@/config/axios'

export interface BasApplicationDetails extends Record<string, string | number | boolean | undefined> {
  contractNo?: string
  platform?: string
  authority?: string
  methodNo?: string
  sponsorStudyNo?: string
  studyType?: string
  sponsor?: string
  analyte?: string
  studyTitle?: string
  studyDirector?: string
  studyDirectorId?: number
  compliant?: boolean
  studyNumber?: string
  matrixType?: string
  blind?: boolean
  geneticResources?: boolean
  notes?: string
}

export interface BasApplication {
  id: string
  documentNo: string
  basNo: string
  details: BasApplicationDetails
  createdAt: number
  revision: number
  designationVersion: number
  pendingChange: boolean
  applicantId: number
  applicantName: string
}

export interface BasApplicationChange {
  id: string
  applicationId: string
  documentNo: string
  beforeNo: string
  afterNo: string
  before: BasApplicationDetails
  after: BasApplicationDetails
  decision: 'APPLIED' | 'PENDING' | 'REJECTED'
  notifyCoordinator: boolean
  regenerate: boolean
  designationVersion?: number
  requestedAt: number
  requestedBy: string
  handledAt?: number
  handledBy?: string
  handlingNote?: string
}

export interface BasApplicationQuery {
  pageNo?: number
  pageSize?: number
  keyword?: string
  studyType?: string
  blind?: boolean
  pending?: boolean
  applicantId?: number
  director?: string
  createdFrom?: string
  createdTo?: string
}

export interface BasMailSettings {
  userIds: number[]
}

export interface BasMailRecipient {
  id: number
  name: string
  department?: string
}

export type BasChangeAction = 'APPROVE' | 'REJECT' | 'ACK'

const url = '/form/bas-application'

export const getPage = (params: BasApplicationQuery) =>
  request.get<{ list: BasApplication[]; total: number }>({ url: url + '/page', params })

export const exportExcel = (params: BasApplicationQuery, sortOrder: string) =>
  request.download<Blob>({ url: url + '/export', params: { ...params, sortOrder } })

export const submit = (requestId: string, details: BasApplicationDetails) =>
  request.post<BasApplication>({ url: url + '/submit', data: { requestId, details } })

export const change = (id: string, revision: number, details: BasApplicationDetails) =>
  request.post<boolean>({ url: url + '/change', data: { id, revision, details } })

export const replaceDirectors = (
  selected: { id: string; revision: number }[],
  newDirectorId: number
) =>
  request.post<boolean>({
    url: url + '/replace-directors',
    data: { selected, newDirectorId }
  })

export const getHistory = (id: string) =>
  request.get<BasApplicationChange[]>({ url: url + '/history', params: { id } })

export const getCoordination = (pageNo: number, pageSize: number) =>
  request.get<{ list: BasApplicationChange[]; total: number }>({
    url: url + '/coordination',
    params: { pageNo, pageSize }
  })

export const handleChange = (id: string, action: BasChangeAction, note?: string) =>
  request.post<boolean>({ url: url + '/handle', data: { id, action, note } })

export const downloadDesignation = (id: string) =>
  request.download<Blob>({ url: url + '/designation', params: { id } })

export const getMailSettings = () => request.get<BasMailSettings>({ url: url + '/mail-settings' })

export const getMailRecipients = () =>
  request.get<BasMailRecipient[]>({ url: url + '/mail-recipients' })

export const saveMailSettings = (data: BasMailSettings) =>
  request.put<boolean>({ url: url + '/mail-settings', data })
