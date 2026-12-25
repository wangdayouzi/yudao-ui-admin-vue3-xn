import type { KbAction, KbGrant } from '@/api/kb/space'
import request from '@/config/axios'

export type KbAclMode = 'INHERIT' | 'EXPLICIT'
export interface KbNode {
  id: number
  spaceId: number
  parentId: number | null
  type: 'FOLDER' | 'DOCUMENT'
  title: string
  aclMode: KbAclMode
  revision: number
  draft?: boolean
  actions: KbAction[]
}
export interface KbTree {
  rootActions: KbAction[]
  nodes: KbNode[]
}
export interface KbNodeAcl {
  mode: KbAclMode
  inheritsFrom: number | null
  grants: KbGrant[]
}

export const getTree = (spaceId: number) =>
  request.get<KbTree>({ url: '/kb/node/tree', params: { spaceId } })
export const createFolder = (data: {
  spaceId: number
  parentId: number | null
  title: string
  requestId: string
}) => request.post<number>({ url: '/kb/node/folder', data })
export const rename = (id: number, revision: number, title: string) =>
  request.put({ url: '/kb/node/rename', params: { id }, data: { revision, title } })
export const getRecycleImpact = (id: number, revision: number) =>
  request.get<{ folders: number; documents: number }>({
    url: '/kb/node/recycle-impact',
    params: { id, revision }
  })
export const recycle = (id: number, revision: number, expectedCount?: number) =>
  request.delete({ url: '/kb/node/recycle', params: { id, revision, expectedCount } })
export const restoreRecycled = (
  id: number,
  spaceId: number,
  revision: number,
  parentId: number | null
) =>
  request.post({
    url: '/kb/operation/recycle/restore',
    params: { id },
    data: { spaceId, revision, targetParentId: parentId }
  })
export const getMoveSpaces = (id: number) =>
  request.get<Array<{ id: number; name: string }>>({ url: '/kb/node/move-spaces', params: { id } })
export const move = (
  id: number,
  data: { revision: number; spaceId: number; parentId: number | null; expectedVersion?: string }
) => request.put({ url: '/kb/node/move', params: { id }, data })
export const reorder = (
  id: number,
  data: { revision: number; anchorId: number; before: boolean }
) => request.put<boolean>({ url: '/kb/node/reorder', params: { id }, data })
export const getAcl = (id: number) =>
  request.get<KbNodeAcl>({ url: '/kb/node/acl', params: { id } })
export const saveAcl = (
  id: number,
  data: {
    revision: number
    mode: KbAclMode
    grants: KbGrant[] | null
    retainVisitor?: boolean
    revokePublicLinks?: boolean
  }
) => request.put({ url: '/kb/node/acl', params: { id }, data })
export const getDefaultAcl = (spaceId: number) =>
  request.get<KbGrant[]>({ url: '/kb/node/default-acl', params: { spaceId } })
export const saveDefaultAcl = (
  spaceId: number,
  revision: number,
  grants: KbGrant[] | null,
  revokePublicLinks?: boolean,
  inherit = false
) =>
  request.put({
    url: '/kb/node/default-acl',
    params: { spaceId },
    data: { revision, grants, revokePublicLinks, inherit }
  })
