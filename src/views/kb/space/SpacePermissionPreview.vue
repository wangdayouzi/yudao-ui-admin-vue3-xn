<script setup lang="ts">
import type { KbAction, KbGrant, KbOrganization } from '@/api/kb/space'
import type { PermissionChange } from '@/api/kb/node/permission'
import { computed, ref, watch } from 'vue'
import { compareAccess } from '@/api/kb/node/permission'
import { describeActions } from './permissionImpact'
import KbSubjectPicker from './KbSubjectPicker.vue'

const props = defineProps<{
  spaceId: number
  nodeId?: number
  organizations: KbOrganization[]
  change: PermissionChange
}>()
const reader = ref<{ id: number; name: string }>()
const loading = ref(false)
const result = ref<Awaited<ReturnType<typeof compareAccess>>>()
const location = computed(() => (props.nodeId ? '此处' : '根目录'))
let version = 0

function contentActions(actions: KbAction[]) {
  return describeActions(actions.filter((item) => item !== 'DISCOVER'))
}

function describe(grant: KbGrant, content = false) {
  const org = props.organizations.find((item) => item.id === grant.subjectId)
  const label = !grant.subjectId
    ? '全体员工默认权限'
    : grant.subjectType === 'ORG'
      ? '组织 · ' + (org?.name || grant.subjectId)
      : (grant.subjectType === 'USER' ? '人员 · ' : '部门 · ') +
        (grant.subjectName || grant.subjectId)
  const expiry = grant.expiresAt ? '，到期 ' + new Date(grant.expiresAt).toLocaleString() : ''
  return (
    label +
    (grant.includeDescendants ? '（含下级）' : '') +
    '　' +
    (content ? contentActions(grant.actions) : describeActions(grant.actions)) +
    expiry
  )
}

const sources = computed(() => {
  const proposed = result.value?.proposed
  if (!proposed) return []
  return [
    ...proposed.libraryGrants.map((grant) => '库级　' + describe(grant)),
    ...proposed.contentGrants.map((grant) => '内容　' + describe(grant, true))
  ]
})

function clear() {
  version++
  result.value = undefined
  loading.value = false
}
watch(() => JSON.stringify([props.spaceId, props.nodeId, props.change]), clear)

function select(value: { id: number; name: string }) {
  reader.value = value
  void preview()
}

async function preview() {
  clear()
  if (!reader.value || props.change.grants?.some((row) => !row.subjectId || !row.actions.length))
    return
  const request = version
  loading.value = true
  try {
    const response = await compareAccess(
      { spaceId: props.spaceId, nodeId: props.nodeId },
      reader.value.id,
      props.change
    )
    if (version === request) result.value = response
  } finally {
    if (version === request) loading.value = false
  }
}
</script>

<template>
  <section
    class="mt-16px w-full rounded bg-[var(--el-fill-color-lighter)] p-12px text-13px leading-6"
  >
    <div class="flex flex-wrap items-center gap-8px">
      <strong>查看成员权限</strong>
      <KbSubjectPicker
        :scope="nodeId ? 'NODE_ACL' : change.library ? 'SPACE' : 'ROOT_ACL'"
        :resource-id="nodeId || spaceId"
        :organizations="organizations"
        type="USER"
        :label="reader?.name || '选择人员'"
        @choose="select"
      />
      <el-button v-if="reader" link type="primary" :loading="loading" @click="preview">
        刷新结果
      </el-button>
    </div>
    <div v-if="result" class="mt-8px">
      <div>当前{{ location }}权限　{{ contentActions(result.current.effective) }}</div>
      <div v-if="change.library">当前库级上限　{{ describeActions(result.current.limit) }}</div>
      <div>保存后库级上限　{{ describeActions(result.proposed.limit) }}</div>
      <div class="font-600 text-[var(--el-color-primary)]">
        保存后{{ location }}权限　{{ contentActions(result.proposed.effective) }}
      </div>
      <div v-if="result.proposed.reason" class="text-[var(--el-color-warning)]">
        {{ result.proposed.reason }}
      </div>
      <div>权限来源　{{ result.proposed.source }}</div>
      <template v-if="result.proposed.source !== '管理员'">
        <div v-for="line in sources" :key="line" class="text-[var(--el-text-color-secondary)]">
          {{ line }}
        </div>
      </template>
    </div>
    <div v-else-if="reader && !loading" class="mt-4px">请完成授权设置后点击“刷新结果”。</div>
  </section>
</template>
