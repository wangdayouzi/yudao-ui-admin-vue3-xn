import { ElMessage } from 'element-plus'
import request from '@/config/axios'
import { getTenantId, getVisitTenantId } from '@/utils/auth'
import download from '@/utils/download'
import dayjs from 'dayjs'

export type Row = Record<string, any>
export type OverdueMode = 'AUTO' | 'ON_TIME' | 'OVERDUE'
export interface FindingTiming {
  automaticOverdue: boolean
  overdue: boolean
  expectedDatePassed: boolean
  missingDelay?: boolean
}
export interface ReportForm extends Row {
  baseId?: string
  sdUserId?: number
  qcUserId?: number
  platformCode?: string
  hasFinding?: boolean
  response?: {
    required: boolean
    userIds: number[]
    submitted?: boolean
    names?: string
    author?: string
    answeredAt?: string
  }
  items: { itemKey: string; itemType: string; content: string }[]
  findings: {
    findingKey: string
    itemKey?: string
    findingType?: string
    description: string
    reply?: string
    replyAuthorId?: number
    replyAuthor?: string
    answeredAt?: string
    firstAnsweredAt?: string
    expectedDate?: string
    overdueReason?: string
    overdueMode?: OverdueMode
    adjustmentReason?: string
  }[]
}
export function isAnswered(row: ReportForm['findings'][number]) {
  return Boolean(row.reply?.trim() && row.replyAuthorId != null && row.answeredAt?.trim())
}
export const types: Record<string, string> = {
  DTS: 'DTS',
  REPORT: '报告',
  FOLDER: '研究记录本',
  OTHER: '其他'
}
export const overdueTypes: Record<string, string> = {
  OPEN: '未回复',
  ANSWERED: '已回复',
  PENDING: '逾期未回复',
  DEFERRING: '延期回复中',
  PAST_EXPECTED: '已超预计完成日期',
  DEFERRED: '已登记延期'
}
export interface QualityPlatform {
  value: string
  label: string
}
export const period = (date = dayjs(), unit: 'month' | 'year' = 'month') => ({
  startDate: date.startOf(unit).format('YYYY-MM-DD'),
  endDate: date.endOf(unit).format('YYYY-MM-DD')
})
// Also works on intranet HTTP where crypto.randomUUID may be absent.
export const uuid = () =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(
      16
    )
  )
// 访问租户切换只取消原租户的 QC 请求，不中断其他模块或新租户的请求。
export function qualityRequestKey() {
  const home = getTenantId()
  return `quality:${home}:${getVisitTenantId() || home}`
}
export const getReview = <T = Row>(path: string, params: Row = {}) =>
  request.get<T>({ url: '/quality/review/' + path, params, requestKey: qualityRequestKey() })
export const getPlatforms = () => getReview<QualityPlatform[]>('platform-options')
export const writeReview = (path: string, data: Row) =>
  request.post<Row>({
    url: '/quality/review/' + path,
    requestKey: qualityRequestKey(),
    data:
      path === 'answer' || path === 'adjust-overdue'
        ? data
        : { ...data, requestId: data.requestId ?? uuid() }
  })
export const stats = (path: string, params: Row) =>
  request.get<Row>({ url: '/quality/statistics/' + path, params, requestKey: qualityRequestKey() })

export interface OpeningNumber {
  baseId: string
  lastNo: number
  issued: boolean
  nextNo: string | null
}
const opening = '/quality/review/opening/'
export const getOpening = (baseId: string) =>
  request.get<OpeningNumber>({
    url: opening + 'get',
    params: { baseId },
    requestKey: qualityRequestKey()
  })
export const saveOpening = (
  data: Pick<OpeningNumber, 'baseId' | 'lastNo'> & { expectedLastNo: number }
) => request.post<OpeningNumber>({ url: opening + 'save', data, requestKey: qualityRequestKey() })

export interface OpeningAdjustment {
  baseId: string
  expectedLastNo: number
  lastNo: number
  mode: 'ADVANCE' | 'SHIFT'
}
export interface OpeningPreview {
  mode: OpeningAdjustment['mode']
  lastNo: number
  nextNo: string | null
  offset: number
  token: string
  changes: {
    reviewId: number
    oldNo: string
    newNo: string
    versionNo: number
    status: string
  }[]
}
export const previewOpening = (data: OpeningAdjustment) =>
  request.post<OpeningPreview>({ url: opening + 'preview', data, requestKey: qualityRequestKey() })
export const adjustOpening = (
  data: OpeningAdjustment & { token: string; reason: string; confirmReuse: boolean }
) => request.post<OpeningNumber>({ url: opening + 'adjust', data, requestKey: qualityRequestKey() })

export interface ReportTemplate {
  version: string
  filename: string
  builtin: boolean
  updatedAt?: string | number
}
const templateUrl = '/quality/review/template/'
export const getReportTemplate = () =>
  request.get<ReportTemplate>({
    url: templateUrl + 'get',
    requestKey: qualityRequestKey(),
    silent: true
  })
export async function downloadReportTemplate(template: ReportTemplate | 'example') {
  const requestKey = qualityRequestKey()
  const example = template === 'example'
  const data = await request.download<Blob>({
    url: templateUrl + (example ? 'example' : 'download'),
    params: example ? undefined : { version: template.version },
    requestKey,
    silent: true
  })
  if ((await data.slice(0, 2).text()) !== 'PK') throw new Error('模板下载失败，请刷新后重试')
  if (requestKey !== qualityRequestKey()) return
  download.file(data, example ? 'QC项目审核报告-占位符模板.docx' : template.filename, data.type)
}
export async function uploadReportTemplate(file: File, expectedVersion: string) {
  const data = new FormData()
  data.append('file', file)
  data.append('expectedVersion', expectedVersion)
  const result = await request.upload<{ data: ReportTemplate }>({
    url: templateUrl + 'upload',
    requestKey: qualityRequestKey(),
    data,
    silent: true
  })
  return result.data
}
export const resetReportTemplate = (expectedVersion: string) =>
  request.post<ReportTemplate>({
    url: templateUrl + 'reset',
    params: { expectedVersion },
    requestKey: qualityRequestKey(),
    silent: true
  })

export type ReportFormat = 'docx' | 'pdf'
export interface ArchiveItem {
  reviewId: number
  versionId: number
  versionNo: number
  reportNo: string
  directory: string[]
  filename: string
}
export interface ArchiveManifest {
  items: ArchiveItem[]
  skipped: number
  incomplete: number
}
export const archiveManifest = (data: Row) =>
  request.post<ArchiveManifest>({
    url: '/quality/review/archive/manifest',
    data,
    silent: true,
    requestKey: qualityRequestKey()
  })
export const archiveFile = (
  { reviewId, versionId, reportNo }: ArchiveItem,
  format: ReportFormat,
  signal: AbortSignal
) =>
  request.download<Blob>({
    url: '/quality/review/archive/file',
    params: { reviewId, versionId, expectedReportNo: reportNo, format },
    signal,
    silent: true,
    silentCancel: true,
    timeout: 120000
  })

export async function downloadReport(
  format: ReportFormat,
  r: Row,
  versionId?: number,
  versionNo?: number
) {
  const version = versionNo || r.versionNo
  const requestKey = qualityRequestKey()
  // 浏览器跨域时可能读不到附件头，普通项目号仍可直接按正式编号和版本下载。
  const number = r.reportNo.trim().replace(/\s*\/QC\/(P\d{3})$/, '-QC-$1')
  let filename = `${number}-V${version}${r.status === 'VOID' ? '-已作废' : ''}.${format}`
  const data = await request.download<Blob>({
    url: '/quality/review/download',
    requestKey,
    params: {
      reviewId: r.reviewId,
      versionId,
      expectedVersionNo: version,
      expectedReportNo: r.reportNo,
      format
    },
    // 复用服务端和批量归档一致的文件名，包括 Windows 保留名和非法字符的防重处理。
    transformResponse: (body: Blob, headers: Record<string, string>) => {
      const encoded = headers['content-disposition']?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
      if (encoded) {
        const name = decodeURIComponent(encoded)
        if (name.endsWith('.' + format) && !/[\\/:*?"<>|]/.test(name)) filename = name
      }
      return body
    }
  })
  if (format === 'docx' && (await data.slice(0, 2).text()) !== 'PK')
    return ElMessage.error('Word 下载失败，请刷新后重试')
  if (format === 'pdf' && (await data.slice(0, 5).text()) !== '%PDF-')
    return ElMessage.error('PDF 转换失败，请检查后端服务版本')
  if (requestKey === qualityRequestKey()) download.file(data, filename, data.type)
}
export async function excel(params: Row) {
  const requestKey = qualityRequestKey()
  const data = await request.download<Blob>({
    url: '/quality/statistics/export',
    requestKey,
    ...(params.selectedFindings ? { method: 'POST', data: params } : { params })
  })
  if ((await data.slice(0, 2).text()) !== 'PK')
    return ElMessage.error('Excel 导出失败，请刷新后重试')
  const overdueLabel = overdueTypes[params.overdueType || (params.overdue ? 'PENDING' : '')]
  const name =
    params.mode === 'FULL'
      ? 'QC质量指标'
      : overdueLabel
        ? `QC${overdueLabel}发现项`
        : 'QC发现项明细'
  if (requestKey === qualityRequestKey()) {
    download.file(data, name + '_' + params.startDate + '_' + params.endDate + '.xlsx', data.type)
  }
}
