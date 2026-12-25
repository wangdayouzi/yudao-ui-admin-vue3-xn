import request from '@/config/axios'

export interface KbSearchResult {
  id: number
  spaceId: number
  versionNo: number
  title: string
  number: string | null
  summary: string
  highlightWords?: string[]
  labels: string[]
  /** 属性 code → 值；多选值仍是 JSON 数组字符串，空值为 null。 */
  attributes?: Record<string, string | null>
  reviewStatus?: string
  type: 'RICH_TEXT' | 'FILE'
  creatorUserId: number
  creatorName?: string | null
  updatedAt: string
}
export interface KbSearchQuery {
  spaceId?: number
  folderId?: number
  keyword?: string
  documentCode?: string
  exactNumber?: string
  creatorUserId?: number
  updatedFrom?: string
  updatedTo?: string
  attributeFilters?: string
  label?: string
  attributeCode?: string
  attributeValue?: string
  reviewStatuses?: string[]
  pageNo: number
  pageSize: number
}
export const search = ({ reviewStatuses, ...params }: KbSearchQuery) =>
  request.get<{ list: KbSearchResult[]; total: number }>({
    url: '/kb/search/page',
    params: { ...params, reviewStatus: reviewStatuses?.join(',') || undefined }
  })
export const reindex = (spaceId: number) =>
  request.post<number>({ url: '/kb/search/reindex-space', params: { spaceId } })
export const rebuild = () => request.post<number>({ url: '/kb/search/rebuild', timeout: 0 })

export const searchLabels = (spaceId?: number) =>
  request.get<string[]>({ url: '/kb/search/labels', params: { spaceId } })
