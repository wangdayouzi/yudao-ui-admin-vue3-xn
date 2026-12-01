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
        <el-checkbox v-if="publicLinkCount" v-model="revokePublicLinks" class="mt-12px !h-auto">
          <span class="text-13px">同时撤销 {{ publicLinkCount }} 条未到期且未撤销的公开链接</span>
        </el-checkbox>
      </el-tab-pane>

      <el-tab-pane label="默认内容权限" name="content">
        <p class="mb-12px text-13px text-[var(--el-text-color-secondary)]">
          设置根目录默认权限，继承这套权限的现有和新建内容都会受影响。文件夹或文档可单独设权，实际操作仍受库级权限上限约束。
        </p>
        <el-alert
          v-if="hasPublicSnapshot"
          class="mb-12px"
          type="warning"
          :closable="false"
          title="当前包含集团访客的默认查看权限。保存以下配置后将撤销这项默认权限。"
        />
        <SpaceGrantEditor
          v-model="defaultAcl"
          :organizations="organizations"
          scope="ROOT_ACL"
          :resource-id="space.id"
        />
      </el-tab-pane>
    </el-tabs>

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
const publicLinkCount = ref(0)
const revokePublicLinks = ref(false)

const visibilityLabels: Record<KbVisibility, string> = {
  ORGANIZATION: '仅本组织',
  GRANTED: '指定主体共享',
  INTERNAL: '集团内公开'
}

async function loadSpace() {
  const [grants, count] = await Promise.all([
    api.listGrants(props.space.id),
    api.publicShareCount(props.space.id).catch(() => 0)
  ])
  spaceGrants.value = grants
  publicLinkCount.value = count
  revokePublicLinks.value = false
}

function applyDefaultAcl(entries: KbGrant[]) {
  hasPublicSnapshot.value = entries.some((entry) => entry.subjectId === 0)
  defaultAcl.value = entries.filter((entry) => entry.subjectId > 0)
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
      await saveDefaultAcl(props.space.id, props.space.revision, defaultAcl.value)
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
