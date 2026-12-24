import request from '@/config/axios'
import { config } from '@/config/axios/config'
import type { KbNode } from '@/api/kb/node'

export type DocumentType = 'RICH_TEXT' | 'FILE'
export interface KbAttachment {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
}
export interface KbDocument {
  watermarkEnabled?: boolean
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
type DraftMetadata = { values: Record<string, string>; labels: string[] }
type Content = { title: string; body: string | null; attachmentId: string | null; publish: boolean; metadata?: DraftMetadata }
export interface KbWorkingDraft {
  id: string | null
  revision: number
  versionNo: number
  title: string
  body: string | null
  attachment: KbAttachment | null
  metadata: DraftMetadata | null
}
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
export const getWorkingDraft = (id: number) =>
  request.get<KbWorkingDraft>({ url: '/kb/document/draft', params: { id } })
export const updateDocument = (id: number, data: Content & { expectedVersion: number; expectedRevision: number }) =>
  request.put<number>({ url: '/kb/document/update', params: { id }, data })
export const stageAttachment = (spaceId: number, parentId: number | null, file: File) =>
  request.post<KbAttachment>({
    url: '/kb/document/attachment/stage',
    headersType: 'application/octet-stream',
    params: { spaceId, parentId, filename: file.name },
    data: file
  })
export interface KbVideoUpload {
  spaceId: number
  parentId: number | null
  filename: string
  size: number
  uploadId: string
  fingerprint: string
}
export const getVideoUploadLimits = () =>
  request.get<{ chunkBytes: number; maxBytes: number }>({ url: '/kb/document/video-upload/limits' })
export const getVideoUploadStatus = (data: KbVideoUpload) =>
  request.post<{ received: number[]; attachment: KbAttachment | null }>({
    url: '/kb/document/video-upload/status', data
  })
export const uploadVideoChunk = (upload: KbVideoUpload, index: number, sha256: string, data: Blob) =>
  request.put<boolean>({
    url: '/kb/document/video-upload/chunk',
    headersType: 'application/octet-stream',
    params: { ...upload, index, sha256 },
    data
  })
export const completeVideoUpload = (data: KbVideoUpload) =>
  request.post<KbAttachment>({ url: '/kb/document/video-upload/complete', data, timeout: 600_000 })
export const getVideoSource = async (id: number, versionNo: number, preview = true) => {
  const ticket = await request.post<string>({ url: '/kb/document/video-ticket', params: { id, versionNo, preview } })
  return `${config.base_url.replace(/\/$/, '')}/kb/document/video-source?ticket=${encodeURIComponent(ticket)}`
}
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
export const listLegacyDrafts = (id: number) =>
  request.get<KbVersionHeader[]>({ url: '/kb/document/legacy-drafts', params: { id } })
export const getVersion = (id: number, versionNo: number) =>
  request.get<KbVersion>({ url: '/kb/document/version', params: { id, versionNo } })
export const restoreVersion = (id: number, versionNo: number, expectedVersion: number, expectedRevision: number) =>
  request.put<number>({
    url: '/kb/document/restore',
    params: { id },
    data: { versionNo, expectedVersion, expectedRevision }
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
