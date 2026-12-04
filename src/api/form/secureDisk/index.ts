import request from '@/config/axios'

export interface DiskRule {
  id?: number
  category: string
  instrument: string
  path: string
  permissions: string[]
  enabled: boolean
  pathEditable: boolean
}
export interface Application {
  id: number
  form_no?: string | null
  has_pdf: boolean
  submitted_at?: string
  applicant_name?: string
  participant_names?: string
  approver_name?: string
  voided_at?: string
  void_reason?: string
  replaced_by?: number
  issued_at?: string
  category: string
  path: string
  people_ids?: string
  rule_ids?: string
  project: string
  accounts: string
  instrument: string
  created_at: string
}
export interface Person {
  id: number
  nickname: string
  username: string
  can_select_self?: boolean
}
export interface Numbering {
  issue_year: number
  next_no: number
  version: number
  source: string
}
export interface InstrumentOption {
  instrument: string
  label: string
  sortOrder: number
}
export interface SecureDiskSite {
  site: 'SHANGHAI' | 'NINGBO'
  siteName: string
  numberPrefix: string
  templateReady: boolean
}

export interface ConfirmationPreview {
  year: number
  version: number
  nextSequence: number
  numberPrefix: string
}

export interface ApplicationQuery {
  keyword: string
  status: 'ALL' | 'DRAFT' | 'PENDING' | 'ISSUED' | 'VOIDED'
  pageNo: number
  pageSize: number
}
const base = '/form/secure-disk'
export const diskApi = {
  site: () => request.get<SecureDiskSite>({ url: base + '/site' }),
  rules: () => request.get<DiskRule[]>({ url: base + '/rules' }),
  settings: () =>
    request.get<{ rules: DiskRule[]; numbering: Numbering[]; instruments: InstrumentOption[] }>({
      url: base + '/settings'
    }),
  saveInstrumentOption: (data: InstrumentOption) =>
    request.post({ url: base + '/instrument-option', data }),
  remove: (id: number) => request.delete({ url: base + '/rule', params: { id } }),
  save: (data: DiskRule) => request.post({ url: base + '/rule', data }),
  identity: () => request.get<Person>({ url: base + '/identity' }),
  confirmationPreview: () =>
    request.get<ConfirmationPreview>({ url: base + '/confirmation-preview' }),
  confirm: (data: { id: number; year: number; expectedSequence: number; sequence: number }) =>
    request.post<{ id: number; formNo: string }>({ url: base + '/confirm', data }),
  submitDraft: (id: number) => request.post({ url: base + '/submit-draft', params: { id } }),
  generatePdf: (id: number, issuedView: boolean) =>
    request.post({ url: base + '/generate-pdf', params: { id, issuedView } }),
  void: (id: number, reason: string, issuer = false) =>
    request.post({ url: base + (issuer ? '/void-issued' : '/void-own'), data: { id, reason } }),
  exportIssues: (startDate: string, endDate: string) =>
    request.download({ url: base + '/issue-export', params: { startDate, endDate } }),
  upload: (data: FormData) => request.upload({ url: base + '/template', data }),
  submit: (data: {
    requestId: string
    ruleIds: number[]
    project: string
    changeId?: number
    submit: boolean
    participantAccounts: string
    otherInstrument?: string
    otherPath?: string
  }) => request.post<{ id: number; formNo: string | null }>({ url: base + '/submit', data }),
  page: (params: ApplicationQuery, issue: boolean) =>
    request.get<{ list: Application[]; total: number }>({
      url: base + (issue ? '/issued' : '/mine'),
      params
    }),
  pdf: (id: number, issuedView: boolean) =>
    request.download({ url: base + '/pdf', params: { id, issuedView } })
}
