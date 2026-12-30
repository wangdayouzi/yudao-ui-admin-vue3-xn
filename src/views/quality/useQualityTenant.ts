import type { InjectionKey } from 'vue'
import { qualityRequestKey } from '@/api/quality'
import request from '@/config/axios'
import { useEmitt } from '@/hooks/web/useEmitt'
import { getTenantId, getVisitTenantId } from '@/utils/auth'

const tenantGuard: InjectionKey<() => boolean> = Symbol('quality-tenant')

export const isShanghaiTenant = () => Number(getVisitTenantId() || getTenantId()) === 123
export const recordSubmitDays = (shanghai = isShanghaiTenant()) => (shanghai ? 10 : 7)

// 站内切换会刷新路由。其他浏览器标签页共享访问租户，但不会自动刷新页面。
export function provideQualityTenant() {
  const owner = qualityRequestKey()
  const tenantActive = ref(true)
  function isCurrent() {
    if (tenantActive.value && owner !== qualityRequestKey()) {
      tenantActive.value = false
      request.cancelRequest(owner)
    }
    return tenantActive.value
  }
  provide(tenantGuard, isCurrent)
  useEmitt({ name: 'tenant:change', callback: isCurrent })
  window.addEventListener('storage', isCurrent)
  onActivated(isCurrent)
  onBeforeUnmount(() => {
    tenantActive.value = false
    window.removeEventListener('storage', isCurrent)
  })
  return { tenantActive, isCurrent }
}

// 首次进入和从其他菜单切回时读取最新进度。保留已提交的查询条件，不重新初始化表单。
export function onQualityList(load: () => void) {
  let left = false
  onMounted(load)
  onDeactivated(() => {
    left = true
  })
  onActivated(() => {
    if (!left) return
    left = false
    load()
  })
}

export function useQualityTenant() {
  return inject(tenantGuard)!
}
