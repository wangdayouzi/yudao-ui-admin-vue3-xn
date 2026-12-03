import request from '@/config/axios'
import type { KbCover, KbOrganization } from './space'

export type PersonalKind = 'FAVORITE' | 'RECENT'
export interface Label {
  id: number
  name: string
  color: string | null
}
export interface TemplateItem {
  id: number
  name: string
  description: string
  enabled: boolean
  sortOrder: number
  cover: KbCover
}
export interface TemplateStarter {
  title: string
  body: string
}
export type TemplateInput = Omit<TemplateItem, 'id'> & { documents: TemplateStarter[] }

export const listLabels = (spaceId: number) =>
  request.get<Label[]>({ url: '/kb/label', params: { spaceId } })
export const saveLabel = (spaceId: number, data: Pick<Label, 'name' | 'color'>, id?: number) =>
  request.put({ url: '/kb/label', params: { spaceId, id }, data })
export const deleteLabel = (spaceId: number, id: number) =>
  request.delete({ url: '/kb/label', params: { spaceId, id } })
export const listTemplateOrganizations = () => request.get<KbOrganization[]>({ url: '/kb/template/organizations' })
export const listTemplates = (orgId: number, onlyEnabled = false) =>
  request.get<TemplateItem[]>({ url: '/kb/template', params: { orgId, onlyEnabled } })
export const getTemplate = (orgId: number, id: number) =>
  request.get<{ template: TemplateItem; documents: TemplateStarter[] }>({
    url: '/kb/template/get',
    params: { orgId, id }
  })
export const saveTemplate = (orgId: number, data: TemplateInput, id?: number) =>
  request.put<number>({ url: '/kb/template/save', params: { orgId, id }, data })
export const deleteTemplate = (orgId: number, id: number) =>
  request.delete({ url: '/kb/template', params: { orgId, id } })
export const snapshotTemplate = (spaceId: number, name: string) =>
  request.post<number>({ url: '/kb/template/snapshot', params: { spaceId, name } })

export type PersonalType = 'SPACE' | 'FOLDER' | 'DOCUMENT'
export type PersonalTarget = 'SPACE' | 'NODE'
export interface PersonalItem {
  id: number
  spaceId: number
  type: PersonalType
  title: string
  time: string
}

export const pagePersonal = (params: {
  kind: PersonalKind
  type?: PersonalType
  spaceId?: number
  keyword?: string
  pageNo: number
  pageSize: number
}) => request.get<{ list: PersonalItem[]; total: number }>({ url: '/kb/personal/page', params })
export const isFavorite = (target: PersonalTarget, id: number) =>
  request.get<boolean>({ url: '/kb/personal/favorite', params: { target, id } })
export const markPersonal = (
  target: PersonalTarget,
  id: number,
  kind: PersonalKind,
  selected: boolean
) => request.put({ url: '/kb/personal', params: { target, id, kind, selected } })
