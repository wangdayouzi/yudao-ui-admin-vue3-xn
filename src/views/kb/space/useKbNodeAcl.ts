import { ref } from 'vue'
import { getAcl, getDefaultAcl, saveAcl, saveDefaultAcl } from '@/api/kb/node'
import type { KbAclMode, KbNode } from '@/api/kb/node'
import type { KbGrant } from '@/api/kb/space'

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
    setEntries(await getDefaultAcl(spaceId))
    revokePublicLinks.value = false
  }

  function saveSpaceDefaultAcl(spaceId: number, revision: number) {
    const revokeOnly = revokePublicLinks.value && JSON.stringify(aclEntries.value) === initialAcl
    return saveDefaultAcl(
      spaceId,
      revision,
      revokeOnly ? null : aclEntries.value,
      revokePublicLinks.value
    )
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
    await saveAcl(node.id, {
      revision: node.revision,
      mode: aclMode.value,
      grants: aclMode.value === 'EXPLICIT' && !unchanged ? aclEntries.value : null,
      retainVisitor: aclMode.value === 'EXPLICIT' && retainVisitor.value,
      revokePublicLinks: revoke
    })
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
