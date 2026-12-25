import type { KbAclMode, KbNodeAcl } from './index'
import type { KbAction, KbGrant } from '@/api/kb/space'
import request from '@/config/axios'

export interface PermissionTarget {
  spaceId: number
  nodeId?: number
}

export interface PermissionChange {
  library?: boolean
  mode: KbAclMode
  grants: KbGrant[] | null
  retainVisitor?: boolean
}

export type Subject = Pick<KbGrant, 'subjectType' | 'subjectId' | 'includeDescendants'>
export interface GrantLimit {
  subject: Subject
  members: number | null
  eligible: Partial<Record<KbAction, number>>
  delegable: KbAction[]
}

export interface Access {
  limit: KbAction[]
  effective: KbAction[]
  source: string
  reason?: string
  libraryGrants: KbGrant[]
  contentGrants: KbGrant[]
}

export interface PermissionImpact {
  moveVersion?: string
  previousSource: string
  nextSource: string
  publicLinks: number | null
  changes: {
    members: number
    folders: number
    documents: number
    independent: number
    locations: string[]
    examples: { id: number; name: string; lost: KbAction[]; gained: KbAction[] }[]
  } | null
}

export type MoveInput = { spaceId: number; parentId: number | null; revision: number }

export const getDefaultSettings = (spaceId: number) =>
  request.get<KbNodeAcl>({ url: '/kb/node/default-settings', params: { spaceId } })

export const getGrantLimits = (params: PermissionTarget, rows: Subject[]) =>
  request.post<GrantLimit[]>({ url: '/kb/node/grant-limits', params, data: { rows } })

export const compareAccess = (target: PermissionTarget, userId: number, data: PermissionChange) =>
  request.post<{ current: Access; proposed: Access }>({
    url: '/kb/node/permission-preview',
    params: { ...target, userId },
    data
  })

export const getPermissionImpact = (params: PermissionTarget, data: PermissionChange) =>
  request.post<PermissionImpact>({ url: '/kb/node/permission-impact', params, data })

export const getMoveImpact = (id: number, data: MoveInput) =>
  request.post<PermissionImpact>({ url: '/kb/node/move-impact', params: { id }, data })
