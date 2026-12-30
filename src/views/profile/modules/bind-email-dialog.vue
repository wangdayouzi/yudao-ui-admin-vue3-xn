<script lang="ts" setup>
import type { FormInstance, FormRules } from 'element-plus'
import { updateUserProfile } from '@/api/system/user/profile'
import { getSessionEpoch, isCurrentSession, useUserStore } from '@/store/modules/user'
import { getCurrentUserId } from '@/utils/auth'

const router = useRouter()
const userStore = useUserStore()
const message = useMessage()
const userId = userStore.getUser.id
const epoch = getSessionEpoch()
const pending = ref<'save' | 'logout'>()
const formRef = ref<FormInstance>()
const form = reactive({ email: '' })
const rules: FormRules = {
  email: [
    { required: true, message: '请输入邮箱地址', trigger: 'blur' },
    { type: 'email', message: '请输入正确的邮箱地址', trigger: 'blur' },
    { max: 50, message: '邮箱地址不能超过 50 个字符', trigger: 'blur' }
  ]
}

// 其他标签页可能已退出或切换账号，不能用新账号的登录凭证提交旧表单或登出。
function isCurrentAccount() {
  if (!isCurrentSession(epoch) || userStore.getUser.id !== userId) return false
  if (getCurrentUserId() === userId) return true
  window.location.reload()
  return false
}

async function submit() {
  if (pending.value) return
  pending.value = 'save'
  try {
    if (!(await formRef.value?.validate(() => undefined))) return
    if (!isCurrentAccount()) return
    const email = form.email.trim()
    const saved = await updateUserProfile({ email })
    if (!isCurrentAccount()) return
    if (!saved) {
      message.error('邮箱绑定失败，请重试')
      return
    }
    userStore.setUserProfileAction(userId, { email })
    message.success('邮箱绑定成功')
  } catch {
    // 请求错误由全局拦截器提示，保留已填写的邮箱供修改或重试。
  } finally {
    pending.value = undefined
  }
}

async function logout() {
  if (pending.value || !isCurrentAccount()) return
  pending.value = 'logout'
  await userStore.loginOut()
  await router.replace('/login')
}
</script>

<template>
  <el-dialog
    :model-value="true"
    title="绑定邮箱"
    width="min(420px, 92vw)"
    align-center
    :show-close="false"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
  >
    <p class="mb-4">请先绑定常用邮箱，用于接收发货等通知。</p>
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      novalidate
      @submit.prevent="submit"
    >
      <el-form-item label="邮箱" prop="email">
        <el-input
          v-model.trim="form.email"
          type="email"
          autocomplete="email"
          placeholder="请输入邮箱地址"
          :disabled="!!pending"
        />
      </el-form-item>
      <div class="flex justify-end pt-2">
        <el-button :loading="pending === 'logout'" :disabled="!!pending" @click="logout">
          退出登录
        </el-button>
        <el-button
          type="primary"
          native-type="submit"
          :loading="pending === 'save'"
          :disabled="!!pending"
        >
          绑定并继续
        </el-button>
      </div>
    </el-form>
  </el-dialog>
</template>
