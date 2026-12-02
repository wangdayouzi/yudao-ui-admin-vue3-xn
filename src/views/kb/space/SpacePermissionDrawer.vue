<template>
  <el-drawer
    v-model="visible"
    :title="`权限设置 · ${space.name}`"
    size="720px"
    destroy-on-close
    class="kb-permission-drawer"
  >
    <el-tabs v-model="tab">
      <el-tab-pane label="库级准入与权限上限" name="space">
        <p class="mb-12px text-13px text-[var(--el-text-color-secondary)]">
          决定谁能发现这个库，以及成员在库内最多能做哪些操作。可见范围：<el-tag
            size="small"
            effect="plain"
            >{{ visibilityLabels[space.visibility] }}</el-tag
          >
          <span class="ml-6px">如需改成其他可见范围，请到「编辑资料」。</span>
        </p>
        <SpaceGrantEditor
          v-model="spaceGrants"
          :organizations="organizations"
          scope="SPACE"
          :resource-id="space.id"
        />
      </el-tab-pane>

      <el-tab-pane label="默认内容权限" name="content">
        <p class="mb-12px text-13px text-[var(--el-text-color-secondary)]">
          设置根目录默认权限，继承这套权限的现有和新建内容都会受影响。文件夹或文档可单独设权，实际操作仍受库级权限上限约束。
        </p>
        <el-alert
          v-if="hasPublicSnapshot"
          class="mb-12px"
          type="info"
          :closable="false"
          title="全公司可见的知识库保留基础查看权限。需要限制某个目录或文档时，请设置其独立权限。"
        />
        <SpaceGrantEditor
          v-model="defaultAcl"
          :organizations="organizations"
          scope="ROOT_ACL"
          :resource-id="space.id"
        />
      </el-tab-pane>
    </el-tabs>
    <el-checkbox v-model="revokePublicLinks" class="mt-12px !h-auto">
      同时撤销本库的有效公开链接
    </el-checkbox>
    <p v-if="publicLinkCount === null" class="text-13px text-[var(--el-color-warning)]">
      公开链接数量暂时无法确认，勾选后仍可撤销。
    </p>
    <p v-else-if="publicLinkCount > 0" class="text-13px text-[var(--el-text-color-secondary)]">
      当前有 {{ publicLinkCount }} 条有效公开链接。
    </p>

    <template #footer>
      <div class="flex items-center justify-end gap-8px">
        <el-button @click="visible = false">关闭</el-button>
        <el-button type="primary" :loading="saving" @click="submit">
          保存{{ tab === 'space' ? '库级权限' : '默认内容权限' }}
        </el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useMessage } from '@/hooks/web/useMessage'
import SpaceGrantEditor from './SpaceGrantEditor.vue'
import * as api from '@/api/kb/space'
import { getDefaultAcl, saveDefaultAcl } from '@/api/kb/node'
import type { KbGrant, KbOrganization, KbSpace, KbVisibility } from '@/api/kb/space'

const props = defineProps<{
  space: KbSpace
  organizations: KbOrganization[]
}>()
const emit = defineEmits<{ saved: []; refreshSpace: [] }>()
const message = useMessage()
const visible = ref(false)
const tab = ref<'space' | 'content'>('space')
const saving = ref(false)
const spaceGrants = ref<KbGrant[]>([])
const defaultAcl = ref<KbGrant[]>([])
const hasPublicSnapshot = ref(false)
const publicLinkCount = ref<number | null>(null)
const revokePublicLinks = ref(false)
let initialDefaultAcl = ''

const visibilityLabels: Record<KbVisibility, string> = {
  ORGANIZATION: '仅本组织',
  GRANTED: '指定主体共享',
  INTERNAL: '全公司可见'
}

async function loadSpace() {
  const [grants, count] = await Promise.all([
    api.listGrants(props.space.id),
    api.publicShareCount(props.space.id).catch(() => null)
  ])
  spaceGrants.value = grants
  publicLinkCount.value = count
  revokePublicLinks.value = false
}

function applyDefaultAcl(entries: KbGrant[]) {
  hasPublicSnapshot.value = entries.some((entry) => entry.subjectId === 0)
  defaultAcl.value = entries.filter((entry) => entry.subjectId > 0)
  initialDefaultAcl = JSON.stringify(defaultAcl.value)
}

async function loadContent() {
  applyDefaultAcl(await getDefaultAcl(props.space.id))
}

async function open(initialTab: 'space' | 'content' = 'space') {
  tab.value = initialTab
  await Promise.all([loadSpace(), loadContent()])
  visible.value = true
}

async function submit() {
  if (saving.value) return
  const entries = tab.value === 'space' ? spaceGrants.value : defaultAcl.value
  if (entries.some((entry) => !entry.subjectId || !entry.actions.length)) {
    message.warning('请选择有效的授权主体和操作权限')
    return
  }
  saving.value = true
  try {
    if (tab.value === 'space') {
      await api.saveGrants(
        props.space.id,
        props.space.revision,
        spaceGrants.value,
        revokePublicLinks.value
      )
      emit('saved')
      await loadSpace()
    } else {
      const revokeOnly =
        revokePublicLinks.value && JSON.stringify(defaultAcl.value) === initialDefaultAcl
      await saveDefaultAcl(
        props.space.id,
        props.space.revision,
        revokeOnly ? null : defaultAcl.value,
        revokePublicLinks.value
      )
      revokePublicLinks.value = false
      publicLinkCount.value = await api.publicShareCount(props.space.id).catch(() => null)
      emit('refreshSpace')
      await loadContent()
    }
    message.success('已保存')
  } finally {
    saving.value = false
  }
}

defineExpose({ open })
</script>
