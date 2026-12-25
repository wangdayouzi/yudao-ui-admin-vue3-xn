<script setup lang="ts">
import type { KbGrant, KbOrganization, KbSpace } from '@/api/kb/space'
import { ref } from 'vue'
import { useMessage } from '@/hooks/web/useMessage'
import SpaceGrantEditor from './SpaceGrantEditor.vue'
import * as api from '@/api/kb/space'
import { useKbNodeAcl } from './useKbNodeAcl'
import { confirmPermissionChange } from './permissionImpact'
import SpacePermissionPreview from './SpacePermissionPreview.vue'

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
const publicLinkCount = ref<number | null>(null)
const {
  aclMode,
  originalMode,
  aclEntries: defaultAcl,
  hasPublicSnapshot,
  revokePublicLinks,
  loadDefaultAcl,
  saveSpaceDefaultAcl
} = useKbNodeAcl()

async function loadSpace() {
  const [grants, count] = await Promise.all([
    api.listGrants(props.space.id),
    api.publicShareCount(props.space.id).catch(() => null)
  ])
  spaceGrants.value = grants
  publicLinkCount.value = count
  revokePublicLinks.value = false
}

async function open(initialTab: 'space' | 'content' = 'space') {
  tab.value = initialTab
  await Promise.all([loadSpace(), loadDefaultAcl(props.space.id)])
  visible.value = true
}

async function submit() {
  if (saving.value) return
  const entries =
    tab.value === 'space' ? spaceGrants.value : aclMode.value === 'INHERIT' ? [] : defaultAcl.value
  if (entries.some((entry) => !entry.subjectId || !entry.actions.length)) {
    message.warning('请选择有效的授权主体和操作权限')
    return
  }
  saving.value = true
  try {
    if (tab.value === 'space') {
      const { id, revision } = props.space
      const revoke = revokePublicLinks.value
      const grants: KbGrant[] = JSON.parse(JSON.stringify(spaceGrants.value))
      if (
        !(await confirmPermissionChange(
          { spaceId: id },
          { mode: 'EXPLICIT', library: true, grants },
          revoke
        ))
      )
        return
      await api.saveGrants(id, revision, grants, revoke)
      emit('saved')
      await loadSpace()
      if (originalMode.value === 'INHERIT' && aclMode.value === 'INHERIT') {
        await loadDefaultAcl(id)
      }
    } else {
      const saved = await saveSpaceDefaultAcl(props.space.id, props.space.revision)
      if (saved === undefined) return
      if (!saved) {
        message.info('默认内容权限没有变化')
        return
      }
      revokePublicLinks.value = false
      publicLinkCount.value = await api.publicShareCount(props.space.id).catch(() => null)
      emit('refreshSpace')
      await loadDefaultAcl(props.space.id)
    }
    message.success('已保存')
  } finally {
    saving.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`权限设置 · ${space.name}`"
    size="720px"
    destroy-on-close
    class="kb-permission-drawer"
  >
    <el-tabs v-model="tab">
      <el-tab-pane label="库级授权" name="space">
        <p class="mb-12px text-13px text-[var(--el-text-color-secondary)]">
          「发现」权限让成员在列表中看到这个知识库。库级授权决定成员在库里最多能做哪些操作。
        </p>
        <el-alert
          v-if="space.visibility !== 'GRANTED'"
          class="mb-12px"
          type="info"
          :closable="false"
          :title="
            space.visibility === 'ORGANIZATION'
              ? '只有本组织成员可以通过授权访问此知识库。'
              : '全体员工默认可以访问此知识库，浏览目录并预览文档。'
          "
        />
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
        <el-radio-group v-model="aclMode" class="mb-12px">
          <el-radio value="INHERIT">跟随库级授权</el-radio>
          <el-radio value="EXPLICIT">自定义默认权限</el-radio>
        </el-radio-group>
        <el-alert
          v-if="aclMode === 'INHERIT' && originalMode === 'EXPLICIT'"
          type="warning"
          :closable="false"
          title="保存后会清除原来的默认权限，保留各目录和文档的独立授权。"
        />
        <el-alert
          v-else-if="hasPublicSnapshot"
          class="mb-12px"
          type="info"
          :closable="false"
          title="全体员工默认可以浏览目录并预览文档。如需限制访问，请为相应的文件夹或文档设置独立权限。"
        />
        <SpaceGrantEditor
          v-if="aclMode === 'EXPLICIT'"
          :key="space.revision"
          v-model="defaultAcl"
          :space-id="space.id"
          :organizations="organizations"
          scope="ROOT_ACL"
          :resource-id="space.id"
        />
      </el-tab-pane>
    </el-tabs>
    <SpacePermissionPreview
      :key="tab + space.revision"
      :space-id="space.id"
      :organizations="organizations"
      :change="
        tab === 'space'
          ? { library: true, mode: 'EXPLICIT', grants: spaceGrants }
          : { mode: aclMode, grants: aclMode === 'INHERIT' ? null : defaultAcl }
      "
    />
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
