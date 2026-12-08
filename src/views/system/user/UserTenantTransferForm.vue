<template>
  <Dialog v-model="visible" title="迁移租户" width="540px">
    <el-form v-loading="loading" label-width="90px">
      <el-form-item label="用户">{{ userLabel }}</el-form-item>
      <template v-if="options">
        <el-form-item label="迁移方向">
          {{ sourceTenantId === 123 ? '上海' : '宁波' }} → {{ options.targetTenantName }}
        </el-form-item>
        <el-form-item label="目标部门" required>
          <el-tree-select
            v-model="deptId"
            :data="departmentTree"
            :props="{ label: 'name', children: 'children' }"
            node-key="id"
            check-strictly
            filterable
            class="!w-full"
          />
        </el-form-item>
        <el-form-item label="目标角色" required>
          <el-select v-model="roleIds" multiple filterable class="!w-full">
            <el-option
              v-for="role in options.roles"
              :key="role.id"
              :label="role.name"
              :value="role.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="目标岗位">
          <el-select v-model="postIds" multiple filterable class="!w-full">
            <el-option
              v-for="post in options.posts"
              :key="post.id"
              :label="post.name"
              :value="post.id"
            />
          </el-select>
        </el-form-item>
        <el-alert type="info" :closable="false" show-icon>
          原租户的业务单据仍留在原租户。请确认待办已交接。迁移后员工需重新登录。
        </el-alert>
      </template>
    </el-form>
    <template #footer>
      <el-button :disabled="submitting" @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="loading || !deptId || !roleIds.length || !options"
        @click="submit"
      >
        确认迁移
      </el-button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import * as UserApi from '@/api/system/user'
import { handleTree } from '@/utils/tree'

const emit = defineEmits<{ success: [] }>()
const message = useMessage()
const visible = ref(false)
const loading = ref(false)
const submitting = ref(false)
const userId = ref(0)
const userLabel = ref('')
const sourceTenantId = ref(0)
const deptId = ref<number>()
const roleIds = ref<number[]>([])
const postIds = ref<number[]>([])
const options = ref<UserApi.UserTenantTransferOptions>()
const departmentTree = computed(() =>
  handleTree(options.value?.departments ?? [], 'id', 'parentId')
)

const open = async (user: UserApi.UserVO, tenantId: number) => {
  if (loading.value || submitting.value) return
  userId.value = user.id
  userLabel.value = user.nickname ? `${user.nickname}（${user.username}）` : user.username
  sourceTenantId.value = tenantId
  deptId.value = undefined
  roleIds.value = []
  postIds.value = []
  options.value = undefined
  loading.value = true
  visible.value = true
  try {
    options.value = await UserApi.getTenantTransferOptions(tenantId)
  } finally {
    loading.value = false
  }
}

const submit = async () => {
  if (submitting.value || !options.value || !deptId.value || !roleIds.value.length) return
  submitting.value = true
  try {
    await UserApi.transferUserTenant({
      userId: userId.value,
      sourceTenantId: sourceTenantId.value,
      targetTenantId: options.value.targetTenantId,
      deptId: deptId.value,
      roleIds: roleIds.value,
      postIds: postIds.value
    })
    message.success('用户已迁移')
    visible.value = false
    emit('success')
  } finally {
    submitting.value = false
  }
}

defineExpose({ open })
</script>
