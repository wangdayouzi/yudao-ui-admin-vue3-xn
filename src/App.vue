<script lang="ts" setup>
import { isDark } from '@/utils'
import { isPublicRoute } from '@/router/publicRoutes'
import { useAppStore } from '@/store/modules/app'
import { useLockStore } from '@/store/modules/lock'
import { useUserStore } from '@/store/modules/user'
import { useDesign } from '@/hooks/web/useDesign'
import { CACHE_KEY, useCache } from '@/hooks/web/useCache'
import { RouterSearch as routerSearch } from '@/components/router-search'
import LockPage from '@/layout/components/user-info/components/lock-page.vue'
import BindEmailDialog from '@/views/profile/modules/bind-email-dialog.vue'

defineOptions({ name: 'APP' })

const { getPrefixCls } = useDesign()
const prefixCls = getPrefixCls('app')
const appStore = useAppStore()
const userStore = useUserStore()
const lockStore = useLockStore()
const route = useRoute()
// 保留原目标地址，邮箱保存成功后再挂载业务页面和全局搜索。
const canShowPage = computed(
  () =>
    isPublicRoute(route) ||
    (userStore.getIsSetUser &&
      (!userStore.getUser.requireEmailBinding || !!userStore.getUser.email?.trim()))
)
const currentSize = computed(() => appStore.getCurrentSize)
const greyMode = computed(() => appStore.getGreyMode)
const { wsCache } = useCache()

/** 根据浏览器当前主题设置系统主题色 */
function setDefaultTheme() {
  let isDarkTheme = wsCache.get(CACHE_KEY.IS_DARK)
  if (isDarkTheme === null) {
    isDarkTheme = isDark()
  }
  appStore.setIsDark(isDarkTheme)
}
setDefaultTheme()
</script>
<template>
  <ConfigGlobal :size="currentSize">
    <template v-if="canShowPage">
      <RouterView :class="greyMode ? `${prefixCls}-grey-mode` : ''" />
      <routerSearch />
    </template>
    <template v-else-if="userStore.getIsSetUser">
      <LockPage v-if="lockStore.getLockInfo?.isLock" />
      <BindEmailDialog v-else :key="userStore.getUser.id" />
    </template>
  </ConfigGlobal>
</template>
<style lang="scss">
$prefix-cls: #{$namespace}-app;

.size {
  width: 100%;
  height: 100%;
}

html,
body {
  @extend .size;

  padding: 0 !important;
  margin: 0;
  overflow: hidden;

  #app {
    @extend .size;
  }
}

.#{$prefix-cls}-grey-mode {
  filter: grayscale(100%);
}
</style>
