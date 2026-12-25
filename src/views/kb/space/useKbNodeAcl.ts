import type { KbAclMode, KbNode } from '@/api/kb/node'
import type { PermissionChange } from '@/api/kb/node/permission'
import type { KbGrant } from '@/api/kb/space'
import { ref } from 'vue'
import { getAcl, saveAcl, saveDefaultAcl } from '@/api/kb/node'
import { getDefaultSettings } from '@/api/kb/node/permission'
import { confirmPermissionChange } from './permissionImpact'

export function useKbNodeAcl() {
  const aclMode = ref<KbAclMode>('INHERIT')
  const originalMode = ref<KbAclMode>('INHERIT')
  const inheritedFrom = ref<number | null>(null)
  const aclEntries = ref<KbGrant[]>([])
  const revokePublicLinks = ref(false)
  const hasPublicSnapshot = ref(false)
  const retainVisitor = ref(false)
  let initialAcl = ''

  function setEntries(entries: KbGrant[]) {
    hasPublicSnapshot.value = entries.some((entry) => entry.subjectId === 0)
    retainVisitor.value = hasPublicSnapshot.value
    aclEntries.value = entries.filter((entry) => entry.subjectId > 0)
    initialAcl = JSON.stringify(aclEntries.value)
  }

  async function loadNodeAcl(id: number) {
    const config = await getAcl(id)
    revokePublicLinks.value = false
    aclMode.value = config.mode
    originalMode.value = config.mode
    inheritedFrom.value = config.inheritsFrom
    setEntries(config.grants)
  }

  async function loadDefaultAcl(spaceId: number) {
    const config = await getDefaultSettings(spaceId)
    setEntries(config.grants)
    originalMode.value = aclMode.value = config.mode
    revokePublicLinks.value = false
  }

  async function saveSpaceDefaultAcl(spaceId: number, revision: number) {
    const mode = aclMode.value
    const revoke = revokePublicLinks.value
    const inherit = mode === 'INHERIT'
    const unchanged =
      mode === originalMode.value && (inherit || JSON.stringify(aclEntries.value) === initialAcl)
    if (unchanged && !revoke) return false
    const grants: KbGrant[] | null =
      inherit || unchanged ? null : JSON.parse(JSON.stringify(aclEntries.value))
    if (!(await confirmPermissionChange({ spaceId }, { mode, grants }, revoke))) return
    await saveDefaultAcl(spaceId, revision, grants, revoke, inherit && !unchanged)
    return true
  }

  async function saveNodeAcl(node: KbNode, canManage: boolean) {
    const unchanged =
      JSON.stringify(aclEntries.value) === initialAcl &&
      retainVisitor.value === hasPublicSnapshot.value
    const revoke = canManage && revokePublicLinks.value
    if (
      !revoke &&
      aclMode.value === originalMode.value &&
      (unchanged || aclMode.value === 'INHERIT')
    ) {
      return false
    }
    const change: PermissionChange = {
      mode: aclMode.value,
      grants:
        aclMode.value === 'EXPLICIT' && !unchanged
          ? JSON.parse(JSON.stringify(aclEntries.value))
          : null,
      retainVisitor: aclMode.value === 'EXPLICIT' && retainVisitor.value
    }
    if (
      canManage &&
      !(await confirmPermissionChange({ spaceId: node.spaceId, nodeId: node.id }, change, revoke))
    )
      return
    await saveAcl(node.id, { revision: node.revision, ...change, revokePublicLinks: revoke })
    return true
  }

  return {
    aclMode,
    originalMode,
    inheritedFrom,
    aclEntries,
    revokePublicLinks,
    hasPublicSnapshot,
    retainVisitor,
    loadNodeAcl,
    loadDefaultAcl,
    saveSpaceDefaultAcl,
    saveNodeAcl
  }
}
