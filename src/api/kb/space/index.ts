import request from '@/config/axios'

export type KbVisibility = 'ORGANIZATION' | 'GRANTED' | 'INTERNAL'
export type KbSubjectType = 'ORG' | 'DEPT' | 'USER'
export const KB_ACTIONS = [
  'DISCOVER',
  'VIEW',
  'PREVIEW',
  'DOWNLOAD',
  'UPLOAD',
  'EDIT',
  'PUBLISH',
  'DELETE',
  'MOVE',
  'GRANT',
  'ARCHIVE',
  'SHARE',
  'COMMENT'
] as const
export type KbAction = (typeof KB_ACTIONS)[number]

export interface KbOrganization {
  id: number
  name: string
  virtualOrg?: boolean
}

export type KbCover = 'BLUE' | 'GREEN' | 'AMBER' | 'SLATE' | `#${string}`

export interface KbSpace {
  id: number
  orgId: number
  name: string
  description: string
  visibility: KbVisibility
  revision: number
  actions: KbAction[]
  canManage: boolean
  cover: KbCover
  coverImage?: string | null
  watermarkEnabled?: boolean
  fullTextEnabled?: boolean
  createdAt: string | null
}

export interface KbSpaceStatistics {
  id: number
  documents: number
  folders: number
  files: number
  administrators: number
}

export interface KbGrant {
  subjectType: KbSubjectType
  subjectId: number
  subjectName?: string | null
  includeDescendants: boolean
  actions: KbAction[]
  expiresAt?: string | null
}

type KbSpaceDetails = Pick<KbSpace, 'name' | 'description' | 'visibility' | 'cover' | 'coverImage' | 'watermarkEnabled'>

export const listSpaces = () => request.get<KbSpace[]>({ url: '/kb/space/list' })
export const listSpaceStatistics = (ids: number[]) =>
  request.get<KbSpaceStatistics[]>({
    url: '/kb/space/statistics',
    params: { ids: ids.join(',') }
  })
export const getSpace = (id: number) =>
  request.get<KbSpace>({ url: '/kb/space/get', params: { id } })
export const listCreationOrganizations = () =>
  request.get<KbOrganization[]>({ url: '/kb/space/creation-organizations' })
export const listOrganizations = () => request.get<KbOrganization[]>({ url: '/kb/org/options' })
export const createSpace = (
  data: KbSpaceDetails & { orgId?: number; requestId: string; admins: number[]; grants: KbGrant[] }
) => request.post<number>({ url: '/kb/space/create', data })
export const updateSpace = (
  id: number,
  data: KbSpaceDetails & { revision: number; revokePublicLinks?: boolean }
) => request.put({ url: '/kb/space/update', params: { id }, data })
export const listGrants = (id: number) =>
  request.get<KbGrant[]>({ url: '/kb/space/grants', params: { id } })
export const saveGrants = (
  id: number,
  revision: number,
  grants: KbGrant[],
  revokePublicLinks?: boolean
) =>
  request.put({
    url: '/kb/space/grants',
    params: { id },
    data: { revision, grants, revokePublicLinks }
  })
export const listAdministratorOptions = (id: number) =>
  request.get<{ id: number; name: string | null }[]>({
    url: '/kb/space/administrator-options',
    params: { id }
  })
export const saveAdministrators = (id: number, revision: number, admins: number[]) =>
  request.put({ url: '/kb/space/administrators', params: { id }, data: { revision, admins } })
export const publicShareCount = (id: number) =>
  request.get<number>({ url: '/kb/space/public-share-count', params: { id } })

export interface DeletedKbSpace {
  id: number
  orgId: number
  name: string
  revision: number
  deletedAt: string
}

export const listDeletedSpaces = () => request.get<DeletedKbSpace[]>({ url: '/kb/space/recycled' })
export const recycleSpace = (id: number, revision: number, name: string) =>
  request.post({ url: '/kb/space/recycle', params: { id }, data: { revision, name } })
export const restoreSpace = (id: number, revision: number) =>
  request.put({ url: '/kb/space/restore', params: { id, revision } })
