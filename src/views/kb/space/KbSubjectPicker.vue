<template>
  <el-button
    v-if="!inline || !visible"
    :disabled="!canSearch"
    @click="open"
  >
    {{ label ?? title }}
  </el-button>
  <component
    :is="inline ? 'section' : Dialog"
    v-if="visible"
    v-bind="inline ? {} : { modelValue: visible, title, width: 'min(94vw, 700px)' }"
    class="w-full"
    @update:model-value="visible = $event"
  >
    <div
      :class="{
        'mt-8px rounded border border-solid border-[var(--el-border-color)] p-12px': inline
      }"
    >
      <div class="mb-12px flex flex-wrap gap-8px">
        <el-select v-if="!adminSearch" v-model="orgId" aria-label="组织" placeholder="选择组织" class="!w-160px">
          <el-option v-for="org in organizations" :key="org.id" :label="org.name" :value="org.id" />
        </el-select>
        <el-input
          v-model="keyword"
          maxlength="60"
          :placeholder="type === 'DEPT' ? '搜索部门名称或 ID' : '搜索姓名或账号 ID'"
          class="min-w-0 flex-1"
          clearable
          @keydown.enter.stop.prevent="search"
        />
      </div>
      <div
        class="grid gap-12px"
        :class="{ 'sm:grid-cols-[minmax(0,1fr)_minmax(145px,0.65fr)]': multiple && !applyImmediately }"
      >
        <div class="min-w-0">
          <div
            v-loading="loading"
            class="h-220px overflow-auto rounded border border-solid border-[var(--el-border-color)]"
            :aria-busy="loading"
          >
            <p
              v-if="!loading && !results.length"
              class="px-12px text-[var(--el-text-color-secondary)]"
            >
              {{ emptyText }}
            </p>
            <el-button v-if="failed" text @click="search">重试</el-button>
            <button
              v-for="item in results"
              :key="item.id"
              type="button"
              class="flex w-full cursor-pointer items-center gap-8px border-0 bg-transparent px-12px py-8px text-left text-inherit hover:bg-[var(--el-fill-color-light)]"
              :aria-pressed="multiple ? picked.has(item.id) : undefined"
              @click="select(item)"
            >
              <Icon
                :icon="
                  multiple && picked.has(item.id)
                    ? 'ep:select'
                    : type === 'DEPT'
                      ? 'ep:office-building'
                      : 'ep:user'
                "
              />
              <span class="min-w-0 flex-1 truncate" :title="item.name">{{ item.name }}</span>
              <span class="shrink-0 text-12px text-[var(--el-text-color-secondary)]"
                >#{{ item.id }}</span
              >
            </button>
          </div>
          <div
            v-if="results.length === 30"
            class="mt-4px text-12px text-[var(--el-text-color-secondary)]"
          >
            最多显示 30 条，请输入名称或 ID 缩小范围。
          </div>
        </div>
        <div
          v-if="multiple && !applyImmediately"
          class="h-220px overflow-auto rounded border border-solid border-[var(--el-border-color)] p-8px"
        >
          <div class="mb-8px font-medium">已选 {{ picked.size }} 项</div>
          <div class="flex flex-wrap gap-6px">
            <el-tag
              v-for="item in picked.values()"
              :key="item.id"
              closable
              :title="item.name + ' #' + item.id"
              @close="select(item)"
              >{{ item.name }}</el-tag
            >
          </div>
        </div>
      </div>
      <div class="mt-12px flex justify-end">
        <el-button @click="visible = false">{{ applyImmediately ? '收起选人' : '取消' }}</el-button>
        <el-button
          v-if="multiple && !applyImmediately"
          type="primary"
          :disabled="!modelBound && !picked.size"
          @click="confirm"
        >
          确定
        </el-button>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Dialog } from '@/components/dialog'
import request from '@/config/axios'
import type { KbGrant, KbOrganization } from '@/api/kb/space'

type Scope = 'CREATE' | 'SPACE' | 'ADMIN' | 'ROOT_ACL' | 'NODE_ACL' | 'SHARE' | 'REVIEW'
interface Option {
  id: number
  name: string
}
const props = defineProps<{
  scope: Scope
  resourceId?: number
  organizations: KbOrganization[]
  type: 'USER' | 'DEPT'
  label?: string
  multiple?: boolean
  inline?: boolean
  applyImmediately?: boolean
  modelValue?: Option[]
  adminGrants?: KbGrant[]
}>()
const emit = defineEmits<{ choose: [option: Option]; 'update:modelValue': [options: Option[]] }>()
const title = computed(() => (props.type === 'DEPT' ? '选择部门' : '选择人员'))
const emptyText = computed(() => {
  if (failed.value) return '候选加载失败'
  if (!adminSearch.value && !props.organizations.length) return '没有可用的知识库组织'
  return props.type === 'DEPT' ? '没有匹配的部门' : '没有匹配的可选人员'
})
const modelBound = computed(() => props.modelValue !== undefined)
const orgId = ref<number>()
const keyword = ref('')
const visible = ref(false)
const loading = ref(false)
const failed = ref(false)
const results = ref<Option[]>([])
const picked = ref(new Map<number, Option>())
const adminSearch = computed(() => props.scope === 'ADMIN' || props.adminGrants !== undefined)
const canSearch = computed(() => {
  if (props.adminGrants !== undefined) {
    return props.adminGrants.some((grant) => grant.subjectId && grant.actions.includes('DISCOVER'))
  }
  return Boolean(props.resourceId && (adminSearch.value || props.organizations.length))
})
let generation = 0
let timer: ReturnType<typeof setTimeout> | undefined

watch(
  () =>
    [visible.value, orgId.value, keyword.value, props.resourceId, props.type, props.scope, props.adminGrants] as const,
  ([isOpen], _, onCleanup) => {
    generation++
    results.value = []
    failed.value = false
    loading.value = isOpen && canSearch.value && (adminSearch.value || Boolean(orgId.value))
    if (!loading.value) return
    timer = setTimeout(search, 200)
    onCleanup(() => clearTimeout(timer))
  },
  { deep: true }
)

watch(
  () => props.modelValue,
  (options) => {
    if (props.applyImmediately && visible.value) {
      picked.value = new Map(options?.map((item) => [item.id, item]))
    }
  }
)

function open() {
  if (!props.organizations.some((org) => org.id === orgId.value)) {
    orgId.value = props.organizations[0]?.id
  }
  keyword.value = ''
  picked.value = new Map(props.modelValue?.map((item) => [item.id, item]))
  visible.value = true
}

async function search() {
  clearTimeout(timer)
  if (!visible.value || !canSearch.value || (!adminSearch.value && !orgId.value)) return
  const attempt = ++generation
  loading.value = true
  failed.value = false
  try {
    const result = adminSearch.value
      ? await request.post<Option[]>({
          url: '/kb/subject/admin-candidates',
          data: {
            spaceId: props.resourceId,
            keyword: keyword.value.trim(),
            grants: props.adminGrants?.filter((grant) => grant.subjectId && grant.actions.length) ?? []
          }
        })
      : await request.get<Option[]>({
      url: '/kb/subject/search',
      params: {
        scope: props.scope,
        resourceId: props.resourceId,
        orgId: orgId.value,
        type: props.type,
        keyword: keyword.value.trim()
      }
    })
    if (generation === attempt && visible.value) results.value = result
  } catch {
    if (generation === attempt && visible.value) failed.value = true
  } finally {
    if (generation === attempt) loading.value = false
  }
}

function select(item: Option) {
  if (!props.multiple) {
    emit('choose', item)
    visible.value = false
  } else if (picked.value.has(item.id)) {
    picked.value.delete(item.id)
  } else {
    picked.value.set(item.id, item)
  }
  if (props.multiple && props.applyImmediately) {
    emit('update:modelValue', [...picked.value.values()])
  }
}

function confirm() {
  const rows = [...picked.value.values()]
  if (modelBound.value) emit('update:modelValue', rows)
  else rows.forEach((row) => emit('choose', row))
  visible.value = false
}
</script>
