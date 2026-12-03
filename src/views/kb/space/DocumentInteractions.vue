<template>
  <div class="kb-interactions">
    <div v-if="published" class="mt-12px flex items-center">
      <el-button
        link
        size="small"
        :type="data.liked ? 'primary' : undefined"
        :disabled="!canComment || !ready"
        :loading="likeBusy"
        :aria-pressed="data.liked"
        @click="toggleLike"
      >
        <Icon icon="tabler:thumb-up" class="mr-4px" />
        {{ data.liked ? '已点赞' : '点赞'
        }}<span v-if="data.likeCount" class="ml-4px">{{ data.likeCount }}</span>
      </el-button>
    </div>
    <slot></slot>
    <template v-if="published">
      <el-divider content-position="left">
        {{ commentCount ? `评论（${commentCount}）` : '评论' }}
      </el-divider>

      <div v-loading="loading">
        <div v-if="canComment" class="mb-8px">
          <el-input
            v-model="draft"
            type="textarea"
            :rows="2"
            maxlength="2000"
            show-word-limit
            placeholder="请输入评论内容"
          />
          <div class="mt-8px flex justify-end">
            <el-button type="primary" :loading="submitting" @click="submitRoot">发表评论</el-button>
          </div>
        </div>

        <el-empty v-if="!roots.length" :image-size="72" description="暂无评论" />

        <div
          v-for="(comment, index) in roots"
          :key="comment.id"
          class="flex gap-12px border-0 border-b border-solid border-[var(--el-border-color-lighter)] pb-16px text-14px leading-[1.6]"
          :class="index === 0 ? 'pt-4px' : 'pt-16px'"
        >
          <el-avatar :size="32" class="kb-comment-avatar shrink-0">
            {{ initial(comment) }}
          </el-avatar>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-10px">
              <span class="font-500">{{ authorName(comment) }}</span>
              <span class="text-12px text-[var(--el-text-color-secondary)]">
                {{ kbTime(comment.createdAt) }}
              </span>
            </div>
            <div class="mt-6px whitespace-pre-wrap break-all">{{ bodyOf(comment) }}</div>
            <div class="mt-6px flex items-center gap-12px">
              <el-button v-if="canDelete(comment)" link type="danger" @click="remove(comment.id)"
                >删除</el-button
              >
              <el-button
                v-if="canComment && !comment.deleted"
                link
                type="primary"
                @click="startReply(comment)"
                >回复</el-button
              >
            </div>

            <div
              v-for="reply in repliesOf(comment.id)"
              :key="reply.id"
              class="mt-12px flex gap-10px rounded-4px bg-[var(--el-fill-color-light)] px-16px py-12px"
            >
              <el-avatar :size="28" class="kb-comment-avatar shrink-0">
                {{ initial(reply) }}
              </el-avatar>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-10px">
                  <span class="font-500">{{ authorName(reply) }}</span>
                  <span class="text-12px text-[var(--el-text-color-secondary)]">
                    {{ kbTime(reply.createdAt) }}
                  </span>
                </div>
                <div
                  v-if="replyTargetName(reply)"
                  class="mt-4px text-12px text-[var(--el-text-color-secondary)]"
                >
                  回复 @{{ replyTargetName(reply) }}
                </div>
                <div class="mt-4px whitespace-pre-wrap break-all">{{ bodyOf(reply) }}</div>
                <div class="mt-6px flex items-center gap-12px">
                  <el-button v-if="canDelete(reply)" link type="danger" @click="remove(reply.id)"
                    >删除</el-button
                  >
                  <el-button
                    v-if="canComment && !reply.deleted"
                    link
                    type="primary"
                    @click="startReply(reply, comment)"
                    >回复</el-button
                  >
                </div>
              </div>
            </div>

            <div v-if="replyAnchor === comment.id" class="mt-10px flex flex-wrap gap-8px">
              <el-input
                v-model="replyDraft"
                class="min-w-200px flex-1"
                maxlength="2000"
                :placeholder="`回复 ${replyToName}`"
                @keyup.enter="submitReply"
              />
              <el-button
                type="primary"
                :loading="submitting"
                :disabled="!replyDraft.trim()"
                @click="submitReply"
                >回复</el-button
              >
              <el-button @click="cancelReply">取消</el-button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import request from '@/config/axios'
import { useMessage } from '@/hooks/web/useMessage'
import { useUserStore } from '@/store/modules/user'
import { kbTime } from './kbTime'

interface Comment {
  id: number
  parentId?: number | null
  authorId: number
  authorName?: string | null
  body: string
  createdAt: string
  deleted: boolean
}
interface Interaction {
  comments: Comment[]
  liked: boolean
  likeCount: number
}

const props = defineProps<{
  id: number
  published: boolean
  canComment: boolean
  canModerate: boolean
}>()
const message = useMessage()
const account = useUserStore().getUser.id
const data = ref<Interaction>({ comments: [], liked: false, likeCount: 0 })
const loading = ref(false)
const ready = ref(false)
const likeBusy = ref(false)
const submitting = ref(false)
const draft = ref('')
const replyDraft = ref('')
const replyAnchor = ref<number>()
const replyParentId = ref<number>()
const replyToName = ref('')

/** 只层级展示两层：所有后代都挂到顶层评论下，避免深回复把版面拉长。 */
const roots = computed(() => data.value.comments.filter((comment) => comment.parentId == null))
const commentCount = computed(() => data.value.comments.length)

function byId(id?: number | null) {
  return id == null ? undefined : data.value.comments.find((comment) => comment.id === id)
}

function rootOf(comment: Comment): Comment {
  let current: Comment = comment
  const visited = new Set<number>()
  while (current.parentId != null && !visited.has(current.id)) {
    visited.add(current.id)
    const parent = byId(current.parentId)
    if (!parent) break
    current = parent
  }
  return current
}

function repliesOf(rootId: number) {
  return data.value.comments.filter(
    (comment) => comment.parentId != null && rootOf(comment).id === rootId
  )
}

function authorName(comment: Comment) {
  return comment.authorName?.trim() || '未知用户'
}

function replyTargetName(reply: Comment) {
  const parent = byId(reply.parentId)
  return parent && parent.id !== rootOf(reply).id ? authorName(parent) : ''
}

function initial(comment: Comment) {
  return authorName(comment).slice(0, 1)
}

function bodyOf(comment: Comment) {
  return comment.deleted ? '评论已删除' : comment.body
}

function canDelete(comment: Comment) {
  return !comment.deleted && (props.canModerate || comment.authorId === account)
}

async function refresh() {
  loading.value = true
  try {
    data.value = await request.get({ url: '/kb/interaction/get', params: { id: props.id } })
  } finally {
    loading.value = false
  }
}

function startReply(target: Comment, root?: Comment) {
  replyAnchor.value = root?.id ?? target.id
  replyParentId.value = target.id
  replyToName.value = authorName(target)
  replyDraft.value = ''
}

function cancelReply() {
  replyAnchor.value = undefined
  replyParentId.value = undefined
  replyToName.value = ''
  replyDraft.value = ''
}

async function post(parentId: number | undefined, body: string) {
  if (!body.trim() || submitting.value) return
  submitting.value = true
  try {
    await request.post({
      url: '/kb/interaction/comment',
      params: { id: props.id },
      data: { parentId, body: body.trim() }
    })
    await refresh()
    message.success(parentId ? '回复成功' : '评论成功')
    return true
  } finally {
    submitting.value = false
  }
}

async function submitRoot() {
  if (!draft.value.trim()) {
    message.warning('请输入评论内容')
    return
  }
  if (await post(undefined, draft.value)) draft.value = ''
}

async function submitReply() {
  if (!replyParentId.value || !replyDraft.value.trim()) {
    message.warning('请输入回复内容')
    return
  }
  if (await post(replyParentId.value, replyDraft.value)) cancelReply()
}

async function remove(commentId: number) {
  await message.delConfirm('确认删除这条评论吗？')
  await request.delete({ url: '/kb/interaction/comment', params: { id: props.id, commentId } })
  message.success('删除成功')
  await refresh()
}

async function toggleLike() {
  likeBusy.value = true
  try {
    await request.put({
      url: '/kb/interaction/like',
      params: { id: props.id, selected: !data.value.liked }
    })
    await refresh()
  } finally {
    likeBusy.value = false
  }
}

watch(
  () => [props.id, props.published] as const,
  async ([, published], _, onCleanup) => {
    let current = true
    onCleanup(() => (current = false))
    ready.value = false
    if (!published) return
    await refresh()
    if (current) ready.value = true
  },
  { immediate: true }
)
</script>

<style lang="scss" scoped>
.kb-comment-avatar {
  --el-avatar-bg-color: var(--el-color-primary);

  color: #fff;
}
</style>
