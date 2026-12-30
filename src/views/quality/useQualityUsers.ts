import type { InjectionKey } from 'vue'
import { ElMessage } from 'element-plus'
import { getReview } from '@/api/quality'
import { getSimpleUserList } from '@/api/system/user'

type Option = { value: number; label: string; search: string }
export const qualityUsersKey: InjectionKey<ReturnType<typeof provideQualityUsers>> =
  Symbol('quality-users')

// Share one request between the filters and the editor. No global directory survives a page change.
export function provideQualityUsers(isCurrent: () => boolean) {
  const options = shallowRef<Option[]>([])
  const loading = ref(false)
  let pending: Promise<void> | undefined
  function load() {
    if (!isCurrent()) return
    if (pending) return pending
    loading.value = true
    pending = getSimpleUserList()
      .then((users) => {
        if (!isCurrent()) return
        options.value = users.map(({ id, nickname, deptName }) => ({
          value: id,
          label: nickname,
          search: [nickname, deptName].join(' ').toLowerCase()
        }))
      })
      .finally(() => {
        pending = undefined
        loading.value = false
      })
    return pending
  }

  // 仅在编辑审核报告时加载权限，SD、QC 和查询条件仍使用完整人员目录。
  const responderIds = shallowRef<Set<number>>()
  const loadingResponders = ref(false)
  const canRespond = (id?: number) => id != null && responderIds.value?.has(id) === true
  async function loadResponders() {
    if (loadingResponders.value || !isCurrent()) return false
    loadingResponders.value = true
    responderIds.value = undefined
    try {
      const [ids] = await Promise.all([getReview<number[]>('responder-ids'), load()])
      if (!isCurrent()) return false
      responderIds.value = new Set(ids)
      return true
    } catch {
      if (isCurrent()) ElMessage.warning('无法加载可回复人员，请重新打开选择框重试')
      return false
    } finally {
      loadingResponders.value = false
    }
  }
  const directory = {
    options,
    loading,
    load,
    responderIds,
    loadingResponders,
    loadResponders,
    canRespond
  }
  provide(qualityUsersKey, directory)
  onMounted(load)
  return directory
}

export function useQualityResponders() {
  return inject(qualityUsersKey)!
}
