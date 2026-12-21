<template>
  <el-form
    v-show="getShow"
    ref="formLogin"
    :model="loginData.loginForm"
    :rules="LoginRules"
    class="login-form"
    label-position="top"
    label-width="120px"
    size="large"
  >
    <el-row class="mx-[-10px]">
      <el-col :span="24" class="px-10px">
        <el-form-item>
          <LoginFormTitle class="w-full" />
        </el-form-item>
      </el-col>
      <el-col :span="24" class="px-10px">
        <el-form-item v-if="loginData.tenantEnable === 'true'" prop="tenantName">
          <div class="w-full flex items-center">
            <span class="mr-10px shrink-0 whitespace-nowrap text-14px">登录区域</span>
            <el-select
              v-model="loginData.loginForm.tenantName"
              aria-label="登录区域"
              class="flex-1"
              placeholder="请选择"
              :loading="loadingTenants"
            >
              <el-option v-for="tenant in tenantOptions" :key="tenant.id" :label="tenant.name" :value="tenant.name" />
            </el-select>
          </div>
        </el-form-item>
      </el-col>
      <el-col :span="24" class="px-10px">
        <el-form-item prop="username">
          <el-input
            v-model="loginData.loginForm.username"
            :placeholder="t('login.usernamePlaceholder')"
            autocomplete="username"
            :prefix-icon="iconAvatar"
          />
        </el-form-item>
      </el-col>
      <el-col :span="24" class="px-10px">
        <el-form-item prop="password">
          <el-input
            v-model="loginData.loginForm.password"
            :placeholder="t('login.passwordPlaceholder')"
            autocomplete="current-password"
            :prefix-icon="iconLock"
            show-password
            type="password"
            @keyup.enter.stop="getCode()"
          />
        </el-form-item>
      </el-col>
      <el-col :span="24" class="px-10px mt-[-20px] mb-[-20px]">
        <el-form-item>
          <el-row justify="space-between" style="width: 100%">
            <el-col :span="6">
              <el-checkbox v-model="loginData.loginForm.rememberMe">
                {{ t('login.remember') }}
              </el-checkbox>
            </el-col>
            <!-- 忘记密码入口：暂时隐藏，需要恢复时取消下面的注释
            <el-col :offset="6" :span="12">
              <el-link
                class="float-right"
                type="primary"
                @click="setLoginState(LoginStateEnum.RESET_PASSWORD)"
              >
                {{ t('login.forgetPassword') }}
              </el-link>
            </el-col>
            -->
          </el-row>
        </el-form-item>
      </el-col>
      <el-col :span="24" class="px-10px">
        <el-form-item>
          <el-button :loading="loginLoading" class="w-full" type="primary" @click="getCode()">
            {{ t('login.login') }}
          </el-button>
        </el-form-item>
      </el-col>
      <Verify
        v-if="loginData.captchaEnable === 'true'"
        ref="verify"
        :captchaType="captchaType"
        :imgSize="{ width: '400px', height: '200px' }"
        mode="pop"
        @success="handleLogin"
      />
      <!-- 手机登录 / 二维码登录入口：暂时隐藏，需要恢复时取消下面的注释
      <el-col :span="24" class="px-10px">
        <el-form-item>
          <el-row :gutter="5" justify="space-between" style="width: 100%">
            <el-col :span="12">
              <el-button class="w-full" @click="setLoginState(LoginStateEnum.MOBILE)">
                {{ t('login.btnMobile') }}
              </el-button>
            </el-col>
            <el-col :span="12">
              <el-button class="w-full" @click="handleQrcodeLogin">
                {{ t('login.btnQRCode') }}
              </el-button>
            </el-col>
          </el-row>
        </el-form-item>
      </el-col>
      -->
      <el-divider content-position="center">{{ t('login.otherLogin') }}</el-divider>
      <el-col :span="24" class="px-10px">
        <el-form-item>
          <div class="w-full flex justify-center">
            <el-button type="primary" size="large" class="dingtalk-btn" @click="doSocialLogin(20)">
              <Icon :icon="'ant-design:dingtalk-circle-filled'" :size="20" color="#fff" class="mr-8px" />
              钉钉账号登录
            </el-button>
          </div>
        </el-form-item>
      </el-col>
    </el-row>
  </el-form>
  <el-dialog
    v-model="passwordSetupVisible"
    title="设置本地账户密码"
    width="420px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="false"
  >
    <p class="mb-18px text-14px text-gray-500">
      为保障账户安全，请先设置本地账户密码。以后可使用账号和该密码登录。
    </p>
    <el-form label-position="top">
      <el-form-item label="新密码" required>
        <el-input
          v-model="passwordSetupForm.password"
          type="password"
          show-password
          placeholder="请输入 4-16 位密码"
          @keyup.enter="submitPasswordSetup"
        />
      </el-form-item>
      <el-form-item label="确认新密码" required>
        <el-input
          v-model="passwordSetupForm.confirmPassword"
          type="password"
          show-password
          placeholder="请再次输入新密码"
          @keyup.enter="submitPasswordSetup"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button type="primary" :loading="passwordSetupLoading" @click="submitPasswordSetup">
        确认并登录
      </el-button>
    </template>
  </el-dialog>
</template>
<script lang="ts" setup>
import { Verify } from '@/components/captcha'
import { ElLoading } from 'element-plus'
import LoginFormTitle from '../components/login-form-title.vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

import { useIcon } from '@/hooks/web/useIcon'
import { useValidator } from '@/hooks/web/useValidator'

import * as authUtil from '@/utils/auth'
import { buildSocialRedirectUri } from '@/utils/social'
import * as LoginApi from '@/api/login'
import { LoginStateEnum, resolveLoginRedirect, useLoginState } from '../use-login'

defineOptions({ name: 'LoginForm' })

const { t } = useI18n()
const { required } = useValidator()
const message = useMessage()
const iconAvatar = useIcon({ icon: 'ep:avatar' })
const iconLock = useIcon({ icon: 'ep:lock' })
const formLogin = ref()
// 「手机登录 / 二维码登录 / 忘记密码」入口暂时注释，恢复入口时把 setLoginState 一起放开
// const { setLoginState, getLoginState } = useLoginState()
const { getLoginState } = useLoginState()
const { currentRoute, push, resolve } = useRouter()
const redirect = ref<string>('')
const loginLoading = ref(false)
const verify = ref()
const captchaType = ref('blockPuzzle') // blockPuzzle 滑块 clickWord 点击文字 pictureWord 文字验证码
const passwordSetupVisible = ref(false)
const passwordSetupLoading = ref(false)
const passwordSetupToken = ref('')
const passwordSetupForm = reactive({
  password: '',
  confirmPassword: ''
})

const getShow = computed(() => unref(getLoginState) === LoginStateEnum.LOGIN)

const LoginRules = {
  tenantName: [required()],
  username: [required()],
  password: [required()]
}
const loginData = reactive({
  isShowPassword: false,
  captchaEnable: import.meta.env.VITE_APP_CAPTCHA_ENABLE,
  tenantEnable: import.meta.env.VITE_APP_TENANT_ENABLE,
  loginForm: {
    tenantName: import.meta.env.VITE_APP_DEFAULT_LOGIN_TENANT || '',
    username: '',
    password: '',
    captchaVerification: '',
    rememberMe: true
  }
})

// 登录进行中的同步锁：Enter 与点击、验证码 success 重复回调只触发一次登录（参考上游 97e7660e2）；
// 不复用 loginLoading，避免社交登录失败未复位 loginLoading 时阻塞账号登录
let loginPending = false
// 获取验证码
const getCode = async () => {
  if (loginPending) {
    return
  }
  // 情况一，未开启：则直接登录
  if (loginData.captchaEnable === 'false') {
    await handleLogin({})
  } else {
    // 情况二，已开启：则展示验证码；只有完成验证码的情况，才进行登录
    // 弹出验证码
    verify.value.show()
  }
}
const tenantOptions = ref<{ id: number; name: string }[]>([])
const loadingTenants = ref(false)

const loadTenantOptions = async () => {
  if (loginData.tenantEnable !== 'true') return
  loadingTenants.value = true
  try {
    tenantOptions.value = await LoginApi.getLoginTenants()
    if (!tenantOptions.value.some((tenant) => tenant.name === loginData.loginForm.tenantName)) {
      loginData.loginForm.tenantName = ''
    }
  } finally {
    loadingTenants.value = false
  }
}

// 获取租户 ID
const getTenantId = async () => {
  if (loginData.tenantEnable === 'true') {
    const res = await LoginApi.getTenantIdByName(loginData.loginForm.tenantName)
    authUtil.setTenantId(res)
  }
}
// 扫码登录与账号登录一样，先确定租户；入口暂时注释，恢复「二维码登录」按钮时一并放开
// const handleQrcodeLogin = async () => {
//   await getTenantId()
//   setLoginState(LoginStateEnum.QR_CODE)
// }
// 记住我
const getLoginFormCache = () => {
  const loginForm = authUtil.getLoginForm()
  if (loginForm) {
    loginData.loginForm = {
      ...loginData.loginForm,
      username: loginForm.username ? loginForm.username : loginData.loginForm.username,
      rememberMe: loginForm.rememberMe,
      tenantName: loginForm.tenantName ? loginForm.tenantName : loginData.loginForm.tenantName
    }
  }
}
// 根据域名，获得租户信息
const getTenantByWebsite = async () => {
  if (loginData.tenantEnable === 'true') {
    const website = location.host
    const res = await LoginApi.getTenantByWebsite(website)
    if (res) {
      loginData.loginForm.tenantName = res.name
      authUtil.setTenantId(res.id)
    }
  }
}
const loading = ref() // ElLoading.service 返回的实例

const showPasswordSetup = (token?: string) => {
  if (!token) {
    message.error('设置密码凭证无效，请重新登录')
    return
  }
  passwordSetupToken.value = token
  passwordSetupForm.password = ''
  passwordSetupForm.confirmPassword = ''
  passwordSetupVisible.value = true
}

const completeLogin = async (res: any) => {
  authUtil.setToken(res)
  if (!redirect.value) {
    redirect.value = '/'
  }
  if (redirect.value.indexOf('sso') !== -1) {
    window.location.href = window.location.href.replace('/login?redirect=', '')
  } else {
    await push(resolveLoginRedirect(redirect.value))
  }
}

const submitPasswordSetup = async () => {
  if (passwordSetupForm.password.length < 4 || passwordSetupForm.password.length > 16) {
    message.warning('密码长度为 4-16 位')
    return
  }
  if (passwordSetupForm.password !== passwordSetupForm.confirmPassword) {
    message.warning('两次输入的密码不一致')
    return
  }
  passwordSetupLoading.value = true
  try {
    const res = await LoginApi.initializeDingTalkPassword({
      passwordSetupToken: passwordSetupToken.value,
      password: passwordSetupForm.password
    })
    passwordSetupVisible.value = false
    await completeLogin(res)
  } finally {
    passwordSetupLoading.value = false
  }
}

// 登录
const handleLogin = async (params: any) => {
  if (loginPending) {
    return
  }
  loginPending = true
  loginLoading.value = true
  try {
    await getTenantId()
    const data = await formLogin.value?.validate()
    if (!data) {
      return
    }
    const loginDataLoginForm = { ...loginData.loginForm }
    loginDataLoginForm.captchaVerification = params.captchaVerification
    const res = await LoginApi.login(loginDataLoginForm)
    if (!res) {
      return
    }
    if (res.passwordSetupRequired) {
      showPasswordSetup(res.passwordSetupToken)
      return
    }
    loading.value = ElLoading.service({
      lock: true,
      text: '正在加载系统中...',
      background: 'rgba(0, 0, 0, 0.7)'
    })
    if (loginDataLoginForm.rememberMe) {
      authUtil.setLoginForm(loginDataLoginForm)
    } else {
      authUtil.removeLoginForm()
    }
    await completeLogin(res)
  } finally {
    loginPending = false
    loginLoading.value = false
    // 校验失败、接口无返回或异常时，尚未创建 loading 实例
    loading.value?.close()
    loading.value = undefined
  }
}

// 社交登录
const doSocialLogin = async (type: number) => {
  if (type === 0) {
    message.error('此方式未配置')
    return
  }
  loginLoading.value = true

  // 钉钉走新版 OAuth2（login.dingtalk.com，支持账号密码）
  if (type === 20) {
    try {
      const url = await LoginApi.dingtalkOAuth2AuthorizeUrl()
      console.log('[DingTalk] authorize-url:', url)
      if (url) {
        window.location.href = url
      } else {
        message.error('获取钉钉授权地址为空')
      }
    } catch (e) {
      console.error('[DingTalk] authorize-url 请求失败:', e)
      message.error('钉钉登录配置异常，请联系管理员')
    } finally {
      loginLoading.value = false
    }
    return
  }

  // 其他平台走 JustAuth 原逻辑
  if (loginData.tenantEnable === 'true') {
      // 尝试先通过 tenantName 获取租户
      await getTenantId()
      // 如果获取不到，则需要弹出提示，进行处理
      if (!authUtil.getTenantId()) {
        try {
          const data = await message.prompt('请输入租户名称', t('common.reminder'))
          if (data?.action !== 'confirm') throw 'cancel'
          const res = await LoginApi.getTenantIdByName(data.value)
          authUtil.setTenantId(res)
        } catch (error) {
          if (error === 'cancel') return
        } finally {
          loginLoading.value = false
        }
      }
    }
    // 计算 redirectUri
    // 注意: type、redirect 需要先 encode 一次，否则钉钉回调会丢失。
    // 配合 social-login.vue#getUrlValue() 使用
    const redirectUri = buildSocialRedirectUri(resolve('/social-login').href, {
      type,
      redirect: redirect.value || '/'
    })

    // 进行跳转
    window.location.href = await LoginApi.socialAuthRedirect(type, encodeURIComponent(redirectUri))
}
// 取消记住我时，立即清除已缓存的登录信息
watch(
  () => loginData.loginForm.rememberMe,
  (rememberMe) => {
    if (!rememberMe) {
      authUtil.removeLoginForm()
    }
  }
)
watch(
  () => currentRoute.value,
  (route: RouteLocationNormalizedLoaded) => {
    redirect.value = route?.query?.redirect as string
  },
  {
    immediate: true
  }
)
watch(
  () => [currentRoute.value.query.passwordSetupRequired, currentRoute.value.query.passwordSetupToken],
  ([required, token]) => {
    if (required === 'true' && typeof token === 'string') {
      showPasswordSetup(token)
    }
  },
  { immediate: true }
)
watch(
  () => currentRoute.value.query.error,
  (error) => {
    if (typeof error === 'string' && error) {
      message.error(error)
    }
  },
  { immediate: true }
)
onMounted(async () => {
  getLoginFormCache()
  await loadTenantOptions()
  if (currentRoute.value.query.passwordSetupRequired !== 'true') {
    await getTenantByWebsite()
  }
})
</script>

<style lang="scss" scoped>
.dingtalk-btn {
  background: #1677ff;
  border-color: #1677ff;
  font-size: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  &:hover {
    background: #4096ff;
    border-color: #4096ff;
  }
}

.login-code {
  float: right;
  width: 100%;
  height: 38px;

  img {
    width: 100%;
    height: auto;
    max-width: 100px;
    vertical-align: middle;
    cursor: pointer;
  }
}
</style>
