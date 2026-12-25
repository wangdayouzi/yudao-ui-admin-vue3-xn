<script setup lang="ts">
import type { GrantLimit, Subject } from '@/api/kb/node/permission'
import type { KbAction, KbGrant, KbOrganization } from '@/api/kb/space'
import { computed, ref, watch } from 'vue'
import { getGrantLimits } from '@/api/kb/node/permission'
import { actionLabels, describeActions } from './permissionImpact'
import KbSubjectPicker from './KbSubjectPicker.vue'
import { KB_ACTIONS } from '@/api/kb/space'

const props = defineProps<{
  organizations: KbOrganization[]
  scope: 'CREATE' | 'SPACE' | 'ROOT_ACL' | 'NODE_ACL'
  resourceId?: number
  spaceId?: number
}>()
const model = defineModel<KbGrant[]>({ required: true })
const includeDescendantsByDefault = computed(() => props.scope !== 'NODE_ACL')
const isContent = computed(() => props.scope === 'NODE_ACL' || props.scope === 'ROOT_ACL')
const limits = ref(new Map<string, GrantLimit>())
const newPeople = new WeakSet<KbGrant>()
const pending = ref(false)
const failed = ref(false)
const retry = ref(0)
const key = (row: Subject) => [row.subjectType, row.subjectId, row.includeDescendants].join('/')
const limitOf = (row: KbGrant) => limits.value.get(key(row))

watch(
  () => [props.spaceId, props.resourceId, props.scope, retry.value, model.value.map(key).join(',')],
  (_, __, cleanup) => {
    const rows = model.value.filter((row) => row.subjectId)
    failed.value = false
    pending.value = false
    limits.value.clear()
    if (!isContent.value || !props.spaceId || !rows.length) return
    const target = {
      spaceId: props.spaceId,
      nodeId: props.scope === 'NODE_ACL' ? props.resourceId : undefined
    }
    let active = true
    pending.value = true
    const timer = setTimeout(async () => {
      try {
        const data = await getGrantLimits(
          target,
          rows.map(({ subjectType, subjectId, includeDescendants }) => ({
            subjectType,
            subjectId,
            includeDescendants
          }))
        )
        if (!active) return
        limits.value = new Map(data.map((limit) => [key(limit.subject), limit]))
        for (const row of rows) {
          if (!newPeople.has(row)) continue
          newPeople.delete(row)
          removeUnavailable(row)
        }
      } catch {
        if (active) failed.value = true
      } finally {
        if (active) pending.value = false
      }
    }, 150)
    cleanup(() => {
      active = false
      clearTimeout(timer)
    })
  },
  { immediate: true }
)

function restriction(grant: KbGrant, action: KbAction) {
  const limit = limitOf(grant)
  if (!limit) return ''
  if (!limit.delegable.includes(action)) return '你没有此操作的转授权限'
  if (grant.subjectType === 'USER' && !limit.eligible[action]) return '超出此人的库级权限'
  return ''
}

function coverage(grant: KbGrant, action: KbAction) {
  const limit = limitOf(grant)
  if (!limit || limit.members == null || grant.subjectType === 'USER') return ''
  const eligible = limit.eligible[action] || 0
  if (!limit.members) return '暂无成员'
  return eligible === limit.members
    ? '全部可用'
    : eligible
      ? eligible + '/' + limit.members + ' 可用'
      : '无人可用'
}

function unavailable(row: KbGrant) {
  return row.actions.filter((item) => restriction(row, item))
}

function removeUnavailable(row: KbGrant) {
  row.actions = row.actions.filter((item) => !restriction(row, item))
}

function groupHint(row: KbGrant) {
  const limit = limitOf(row)
  if (!limit || row.subjectType === 'USER') return ''
  if (limit.members == null) return '成员按各自的库级授权生效'
  const partial = row.actions.filter((action) => (limit.eligible[action] || 0) !== limit.members)
  if (!limit.members) return '暂无有效成员，成员变更后按库级授权生效'
  return partial.length
    ? partial.map((a) => actionLabels[a] + ' ' + coverage(row, a)).join('，')
    : '所选操作在库级均可用（' + limit.members + ' 人）'
}

function resetSubject(grant: KbGrant) {
  newPeople.delete(grant)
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
    if (grant.subjectType === 'USER') newPeople.add(grant)
    return
  }
  // actions 必须是新数组，否则新行和当前行会共享同一份操作权限。
  model.value.push({
    ...grant,
    subjectId: option.id,
    subjectName: option.name,
    actions: [...grant.actions]
  })
  if (grant.subjectType === 'USER') newPeople.add(model.value[model.value.length - 1])
}
</script>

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
      :label="grant.subjectId ? grant.subjectName || 'ID ' + grant.subjectId : undefined"
      @choose="(option) => chooseSubject(grant, option)"
    />
    <el-checkbox v-if="grant.subjectType !== 'USER'" v-model="grant.includeDescendants"
      >含下级</el-checkbox
    >
    <el-select
      v-model="grant.actions"
      :disabled="isContent && (!grant.subjectId || pending || failed)"
      :loading="pending"
      class="!w-220px"
      multiple
      collapse-tags
      placeholder="可执行操作"
    >
      <el-option
        v-for="action in KB_ACTIONS.filter(
          (a) => a !== 'DISCOVER' || !isContent || grant.actions.includes(a)
        )"
        :key="action"
        :label="actionLabels[action]"
        :value="action"
        :disabled="!!restriction(grant, action) && !grant.actions.includes(action)"
      >
        {{ actionLabels[action] }}
        <span class="ml-8px text-12px text-[var(--el-text-color-secondary)]">
          {{
            isContent && action === 'DISCOVER'
              ? '仅库级决定列表可见性'
              : restriction(grant, action) || coverage(grant, action)
          }}
        </span>
      </el-option>
    </el-select>
    <el-button link type="danger" @click="model.splice(index, 1)">移除</el-button>
    <div v-if="unavailable(grant).length" class="w-full text-12px text-[var(--el-color-warning)]">
      已选操作超出库级或转授权限　{{ describeActions(unavailable(grant)) }}
      <el-button link type="primary" @click="removeUnavailable(grant)">移除超出项</el-button>
    </div>
    <span
      v-else-if="grant.subjectType === 'USER' && limitOf(grant) && !limitOf(grant)?.eligible.VIEW"
      class="w-full text-12px text-[var(--el-color-warning)]"
      >此人没有库级查看权限，请先调整库级授权。</span
    >
    <span v-if="groupHint(grant)" class="w-full text-12px text-[var(--el-text-color-secondary)]">
      {{ groupHint(grant) }}
    </span>
  </div>
  <el-button v-if="failed" type="warning" link @click="retry++">上限加载失败，点击重试</el-button>
  <el-button
    @click="
      model.push({
        subjectType: 'ORG',
        subjectId: 0,
        includeDescendants: includeDescendantsByDefault,
        actions:
          scope === 'CREATE'
            ? [...KB_ACTIONS]
            : isContent
              ? ['VIEW', 'PREVIEW']
              : ['DISCOVER', 'VIEW', 'PREVIEW']
      })
    "
  >
    添加授权
  </el-button>
</template>
