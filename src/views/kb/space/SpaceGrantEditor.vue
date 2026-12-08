<template>
  <div
    v-for="(grant, index) in model"
    :key="index"
    class="mb-12px flex flex-wrap items-center gap-8px"
  >
    <el-select v-model="grant.subjectType" class="!w-100px" @change="resetSubject(grant)">
      <el-option label="组织" value="ORG" />
      <el-option label="部门" value="DEPT" />
      <el-option label="人员" value="USER" />
    </el-select>
    <el-select
      v-if="grant.subjectType === 'ORG'"
      v-model="grant.subjectId"
      class="!w-150px"
      placeholder="选择组织"
    >
      <el-option v-for="org in organizations" :key="org.id" :label="org.name" :value="org.id" />
    </el-select>
    <KbSubjectPicker
      v-else
      multiple
      :scope="scope"
      :resource-id="resourceId"
      :organizations="organizations"
      :type="grant.subjectType"
      :label="
        grant.subjectId
          ? grant.subjectName || 'ID ' + grant.subjectId
          : undefined
      "
      @choose="(option) => chooseSubject(grant, option)"
    />
    <el-checkbox v-if="grant.subjectType !== 'USER'" v-model="grant.includeDescendants"
      >含下级</el-checkbox
    >
    <el-select
      v-model="grant.actions"
      class="!w-220px"
      multiple
      collapse-tags
      placeholder="可执行操作"
    >
      <el-option
        v-for="action in actionOptions"
        :key="action.value"
        :label="action.label"
        :value="action.value"
      />
    </el-select>
    <el-button link type="danger" @click="model.splice(index, 1)">移除</el-button>
  </div>
  <el-button
    @click="
      model.push({
        subjectType: 'ORG',
        subjectId: 0,
        includeDescendants: includeDescendantsByDefault,
        actions: scope === 'CREATE' ? [...KB_ACTIONS] : ['DISCOVER', 'VIEW', 'PREVIEW']
      })
    "
  >
    添加授权
  </el-button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import KbSubjectPicker from './KbSubjectPicker.vue'
import { KB_ACTIONS } from '@/api/kb/space'
import type { KbAction, KbGrant, KbOrganization } from '@/api/kb/space'

const props = defineProps<{
  organizations: KbOrganization[]
  scope: 'CREATE' | 'SPACE' | 'ROOT_ACL' | 'NODE_ACL'
  resourceId?: number
}>()
const model = defineModel<KbGrant[]>({ required: true })
const includeDescendantsByDefault = computed(() => props.scope !== 'NODE_ACL')
const actionOptions: { value: KbAction; label: string }[] = [
  { value: 'DISCOVER', label: '发现' },
  { value: 'VIEW', label: '查看' },
  { value: 'PREVIEW', label: '预览' },
  { value: 'DOWNLOAD', label: '下载' },
  { value: 'UPLOAD', label: '上传' },
  { value: 'EDIT', label: '编辑' },
  { value: 'PUBLISH', label: '发布' },
  { value: 'DELETE', label: '删除' },
  { value: 'MOVE', label: '移动' },
  { value: 'GRANT', label: '授权' },
  { value: 'ARCHIVE', label: '归档' },
  { value: 'SHARE', label: '分享' },
  { value: 'COMMENT', label: '评论' }
]

function resetSubject(grant: KbGrant) {
  grant.subjectId = 0
  grant.subjectName = undefined
  grant.includeDescendants = includeDescendantsByDefault.value && grant.subjectType !== 'USER'
}

/**
 * 多选时逐个回调：空行先填当前行，其余追加成新授权行；
 * 同一主体已存在则跳过，避免重复授权。
 */
function chooseSubject(grant: KbGrant, option: { id: number; name: string }) {
  const exists = model.value.some(
    (item) => item.subjectType === grant.subjectType && item.subjectId === option.id
  )
  if (exists) return
  if (!grant.subjectId) {
    grant.subjectId = option.id
    grant.subjectName = option.name
    return
  }
  // actions 必须是新数组，否则新行和当前行会共享同一份操作权限。
  model.value.push({ ...grant, subjectId: option.id, subjectName: option.name, actions: [...grant.actions] })
}
</script>
