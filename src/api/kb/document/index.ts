import request from '@/config/axios'
import type { KbNode } from '@/api/kb/node'

export type DocumentType = 'RICH_TEXT' | 'FILE'
export interface KbAttachment {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
}
export interface KbDocument {
  canManageDraftCollaborators: boolean
  node: KbNode
  type: DocumentType
  versionNo: number
  number: string | null
  publishedAt: string | null
  creatorId?: number
  creatorName?: string | null
  createdAt?: string
  body: string | null
  attachment: KbAttachment | null
}
export interface KbVersionHeader {
  versionNo: number
  title: string
  editorId: number
  editedAt: string
}
export interface KbVersion extends KbVersionHeader {
  body: string | null
  attachment: KbAttachment | null
}
type Content = { title: string; body: string | null; attachmentId: string | null; publish: boolean }
export const getDocument = (id: number) =>
  request.get<KbDocument>({ url: '/kb/document/get', params: { id } })
export const createDocument = (
  data: Content & {
    spaceId: number
    parentId: number | null
    type: DocumentType
    requestId: string
  }
) => request.post<number>({ url: '/kb/document/create', data })
export const updateDocument = (id: number, data: Content & { expectedVersion: number }) =>
  request.put<number>({ url: '/kb/document/update', params: { id }, data })
export const stageAttachment = (spaceId: number, parentId: number | null, file: File) =>
  request.post<KbAttachment>({
    url: '/kb/document/attachment/stage',
    headersType: 'application/octet-stream',
    params: { spaceId, parentId, filename: file.name },
    data: file
  })
export const getAttachment = (id: number, versionNo: number, preview: boolean) =>
  request.download<Blob>({ url: '/kb/document/attachment', params: { id, versionNo, preview } })
export const getOfficePreview = (id: number, versionNo: number) =>
  request.get<{ docServerUrl: string; config: Record<string, unknown> }>({
    url: '/kb/document/office-preview',
    params: { id, versionNo }
  })
export const getImage = (id: number, versionNo: number, imageId: string) =>
  request.download<Blob>({ url: '/kb/document/image', params: { id, versionNo, imageId } })
export const listVersions = (id: number) =>
  request.get<KbVersionHeader[]>({ url: '/kb/document/versions', params: { id } })
export const getVersion = (id: number, versionNo: number) =>
  request.get<KbVersion>({ url: '/kb/document/version', params: { id, versionNo } })
export const restoreVersion = (id: number, versionNo: number, expectedVersion: number) =>
  request.put<number>({
    url: '/kb/document/restore',
    params: { id },
    data: { versionNo, expectedVersion }
  })
export interface KbSharedNumberRule {
  folderId: number | null
  ruleId: number | null
}
export interface KbSharedNumberRuleOption {
  id: number
  tenantId: number
  name: string
  code: string
}
export const listSharedNumberRuleOptions = (spaceId: number) =>
  request.get<KbSharedNumberRuleOption[]>({
    url: '/kb/document/shared-number-rule-options',
    params: { spaceId }
  })
export const listSharedNumberRules = (spaceId: number) =>
  request.get<KbSharedNumberRule[]>({ url: '/kb/document/shared-number-rules', params: { spaceId } })
export const saveSharedNumberRule = (spaceId: number, data: KbSharedNumberRule) =>
  request.put({ url: '/kb/document/shared-number-rule', params: { spaceId }, data })

export const renameDocument = (id: number, revision: number, title: string) =>
  request.put<number>({ url: '/kb/document/rename', params: { id }, data: { revision, title } })
