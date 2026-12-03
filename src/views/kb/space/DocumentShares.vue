<template>
  <el-button v-hasPermi="['kb:document:share']" size="small" type="primary" @click="open"
    ><Icon icon="ep:share" class="mr-4px" />分享链接</el-button
  >
  <Dialog v-model="visible" title="文档分享" width="700px">
    <el-form label-width="96px">
      <el-form-item label="范围">
        <el-radio-group v-model="scope">
          <el-radio value="MEMBER">指定成员</el-radio>
          <el-radio value="PUBLIC">公开链接</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item v-if="scope === 'MEMBER'" label="接收人">
        <div v-if="recipients.length" class="mb-8px flex w-full flex-wrap gap-6px">
          <el-tag
            v-for="item in recipients"
            :key="item.id"
            closable
            @close="removeRecipient(item.id)"
          >
            {{ item.name }}
          </el-tag>
        </div>
        <div class="mb-8px w-full text-12px text-[var(--el-text-color-secondary)]">
          指定成员须已有这份文档的查看权限。
        </div>
        <KbSubjectPicker
          v-model="recipients"
          inline
          multiple
          scope="SHARE"
          :resource-id="id"
          :organizations="organizations"
          type="USER"
        />
      </el-form-item>
      <el-form-item label="有效期（天）"
        ><el-input-number v-model="days" :min="1" :max="365"
      /></el-form-item>
      <el-form-item label="访问码"
        ><el-input v-model="code" type="password" maxlength="32" placeholder="可选，至少四位"
      /></el-form-item>
      <el-button type="primary" :loading="creating" @click="create">生成链接</el-button>
      <div v-if="link" class="mt-12px flex flex-wrap items-center gap-8px">
        <el-input class="min-w-220px flex-1" :model-value="link" readonly />
        <el-button type="primary" @click="copyLink(link)">复制链接</el-button>
      </div>
    </el-form>
    <p v-if="items.some((item) => !item.revokedAt && !generatedLinks[item.id])" class="mt-12px text-13px text-[var(--el-text-color-secondary)]">
      历史记录只保存链接摘要。如未留存原链接，请重新生成并复制。
    </p>
    <el-table :data="items" class="mt-12px">
      <el-table-column label="范围">
        <template #default="{ row }">{{
          row.scope === 'PUBLIC' ? '公开链接' : '指定成员'
        }}</template>
      </el-table-column>
      <el-table-column label="有效期">
        <template #default="{ row }">{{ kbTime(row.expiresAt) }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="150">
        <template #default="{ row }">
          <span v-if="row.revokedAt">已撤销</span>
          <template v-else>
            <el-button v-if="generatedLinks[row.id]" type="primary" link @click="copyLink(generatedLinks[row.id])">
              复制链接
            </el-button>
            <el-button type="danger" link @click="revoke(row.id)">撤销</el-button>
          </template>
        </template>
      </el-table-column>
    </el-table>
  </Dialog>
</template>
<script setup lang="ts">
import { useClipboard } from '@/hooks/web/useClipboard'
import { useMessage } from '@/hooks/web/useMessage'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import KbSubjectPicker from './KbSubjectPicker.vue'
import type { KbOrganization } from '@/api/kb/space'
import request from '@/config/axios'
import { kbTime } from './kbTime'

const props = defineProps<{ id: number; organizations: KbOrganization[] }>()
const router = useRouter()
const message = useMessage()
const visible = ref(false)
const scope = ref<'MEMBER' | 'PUBLIC'>('MEMBER')
const recipients = ref<{ id: number; name: string }[]>([])
function removeRecipient(id: number) {
  recipients.value = recipients.value.filter((item) => item.id !== id)
}
const code = ref('')
const days = ref(7)
const link = ref('')
const generatedLinks = ref<Record<number, string>>({})
const { copy } = useClipboard()

async function copyLink(value: string) {
  if (await copy(value)) message.success('链接已复制')
  else message.warning('复制失败，请在链接输入框中手动复制')
}
const creating = ref(false)
const items = ref<{ id: number; scope: string; expiresAt: string; revokedAt?: string }[]>([])

async function refresh() {
  items.value = await request.get({ url: '/kb/share/list', params: { id: props.id } })
}
async function open() {
  link.value = ''
  recipients.value = []
  await refresh()
  visible.value = true
}
async function create() {
  const ids = recipients.value.map((item) => item.id)
  if (
    scope.value === 'MEMBER' &&
    (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0))
  ) {
    message.warning('请选择接收人')
    return
  }
  if (scope.value === 'PUBLIC')
    await message.confirm('拥有链接和访问码的人可在有效期内访问。生成公开链接？')
  creating.value = true
  try {
    const result = await request.post<{ id: number; token: string }>({
      url: '/kb/share/create',
      params: { id: props.id },
      data: {
        scope: scope.value,
        expiresAt: new Date(Date.now() + (days.value || 1) * 86400000 - 1000).toISOString(),
        accessCode: code.value || undefined,
        recipients: scope.value === 'MEMBER' ? ids : []
      }
    })
    link.value = new URL(
      router.resolve({ path: '/kb-public', hash: '#' + result.token }).href,
      window.location.href
    ).href
    generatedLinks.value[result.id] = link.value
    code.value = ''
    await refresh()
  } finally {
    creating.value = false
  }
}
async function revoke(shareId: number) {
  await message.confirm('撤销链接及其预览入口？')
  await request.delete({ url: '/kb/share/revoke', params: { id: props.id, shareId } })
  if (link.value === generatedLinks.value[shareId]) link.value = ''
  delete generatedLinks.value[shareId]
  await refresh()
}
</script>
