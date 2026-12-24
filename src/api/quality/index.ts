import { ElMessage } from 'element-plus'
import request from '@/config/axios'
import download from '@/utils/download'
import dayjs from 'dayjs'
import { getStringDictOptions } from '@/utils/dict'

export type Row = Record<string, any>
export interface ReportForm extends Row {
  projectId?: number
  sdUserId?: number
  qcUserId?: number
  platformCode?: string
  hasFinding?: boolean
  response?: {
    required: boolean
    userIds: number[]
    text?: string
    submitted: boolean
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
  }[]
}
export const types: Record<string, string> = {
  DTS: 'DTS',
  REPORT: '报告',
  FOLDER: '研究记录本',
  OTHER: '其他'
}
export const platforms = () => getStringDictOptions('quality_platform')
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
export const getReview = <T = Row>(path: string, params: Row = {}) =>
  request.get<T>({ url: '/quality/review/' + path, params })
export const writeReview = (path: string, data: Row) =>
  request.post<Row>({ url: '/quality/review/' + path, data: { requestId: uuid(), ...data } })
export const stats = (path: string, params: Row) =>
  request.get<Row>({ url: '/quality/statistics/' + path, params })
export async function downloadReport(
  format: 'docx' | 'pdf',
  r: Row,
  versionId?: number,
  versionNo?: number
) {
  const data = await request.download<Blob>({
    url: '/quality/review/download',
    params: { reviewId: r.reviewId, versionId, format }
  })
  if (format === 'docx' && (await data.slice(0, 2).text()) !== 'PK')
    return ElMessage.error('Word 下载失败，请刷新后重试')
  const version = versionNo || r.versionNo
  const name =
    r.reportNo.replace('/QC/', '-QC项目审核报告-') +
    (version > 1 ? '-V' + version : '') +
    (r.status === 'VOID' ? '-已作废' : '')
  if (format === 'pdf' && (await data.slice(0, 5).text()) !== '%PDF-')
    return ElMessage.error('PDF 转换失败，请检查后端服务版本')
  download.file(data, name + '.' + format, data.type)
}
export async function excel(params: Row) {
  const data = await request.download<Blob>({
    url: '/quality/statistics/export',
    ...(params.selectedFindings ? { method: 'POST', data: params } : { params })
  })
  if ((await data.slice(0, 2).text()) !== 'PK')
    return ElMessage.error('Excel 导出失败，请刷新后重试')
  const name = params.mode === 'FULL' ? 'QC质量指标' : 'QC发现项明细'
  download.file(data, name + '_' + params.startDate + '_' + params.endDate + '.xlsx', data.type)
}
