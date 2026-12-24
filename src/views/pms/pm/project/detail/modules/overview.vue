<!-- 项目概况 -->
<script lang="ts" setup>
import FieldSummary from '../../../FieldSummary.vue'
import type { PmsProjectOverviewRespVO, PmsProjectRespVO } from '@/api/pms/pm/project'
import type { PmsProjectAnnouncementRespVO } from '@/api/pms/pm/project/announcement'

import { getProjectOverview } from '@/api/pms/pm/project'
import { getProjectAnnouncementList } from '@/api/pms/pm/project/announcement'
import { useUserStore } from '@/store/modules/user'
import { DICT_TYPE } from '@/utils/constants'
import { formatDate, formatDateTime } from '@/utils/date'
import { getDictLabel } from '@/utils/dict'
import { WorkItemDetail } from '@/views/pms/pm/workitem/detail/components'

defineOptions({ name: 'PmsProjectOverview' })

const props = defineProps<{
  project: PmsProjectRespVO
  editable: boolean
}>()

const emit = defineEmits<{ filter: [metric: string] }>()
const { push } = useRouter()

const loading = ref(false)
const announcements = ref<PmsProjectAnnouncementRespVO[]>([])
const overview = ref<PmsProjectOverviewRespVO>({
  totalCount: 0,
  pendingCount: 0,
  processingCount: 0,
  completedCount: 0,
  typeCountMap: {},
  completedTrends: [],
  assignedWorkItems: []
})
const latestAnnouncement = computed(() => announcements.value[0])
const workItemDetailRef = ref<InstanceType<typeof WorkItemDetail>>()

/** 加载项目概况 */
async function loadOverview() {
  loading.value = true
  try {
    const [currentOverview, currentAnnouncements] = await Promise.all([
      getProjectOverview(props.project.id),
      getProjectAnnouncementList(props.project.id)
    ])
    overview.value = currentOverview
    announcements.value = currentAnnouncements
  } finally {
    loading.value = false
  }
}

/** 打开项目公告设置 */
function handleAnnouncementConfig() {
  push({
    name: 'PmsProjectConfig',
    params: {
      id: props.project.id
    },
    query: {
      tabs: 'announcement'
    }
  })
}

/** 进入当前项目的全部事项并筛选当前用户负责的事项 */
function handleAssignedWorkItems() {
  push({
    name: 'PmsProjectDetail',
    params: { id: props.project.id },
    query: {
      tabs: 'task',
      assigneeUserId: String(useUserStore().getUser.id)
    }
  })
}

/** 查看工作项详情 */
function handleDetail(id: number) {
  workItemDetailRef.value?.open(id)
}

onMounted(loadOverview)
</script>

<template>
  <section v-loading="loading">
    <el-card shadow="never" class="mb-16px">
      <div class="flex items-center justify-between gap-12px">
        <div
          ><strong>任务概况</strong
          ><span class="ml-12px text-13px">{{
            project.restrictedTasks && !project.adminStatus
              ? '仅统计本人相关任务'
              : '按末级任务统计'
          }}</span></div
        >
        <el-button
          type="primary"
          @click="
            push({ name: 'PmsProjectDetail', params: { id: project.id }, query: { tabs: 'task' } })
          "
          >进入任务看板</el-button
        >
      </div>
      <div class="my-18px grid grid-cols-5 gap-16px max-[900px]:grid-cols-2">
        <div
          v-for="metric in [
            {
              label: '已完成 / 总数',
              value: overview.completedCount + ' / ' + overview.totalCount
            },
            { label: '待处理', value: overview.pendingCount },
            { label: '进行中', value: overview.processingCount },
            { label: '已转交', value: overview.reviewCount || 0 },
            { label: '已逾期', value: overview.overdueCount || 0 }
          ]"
          :key="metric.label"
          role="button"
          tabindex="0"
          class="cursor-pointer hover:text-blue-500"
          @click="emit('filter', metric.label)"
          @keydown.enter="emit('filter', metric.label)"
        >
          <div class="text-13px text-[var(--el-text-color-secondary)]">{{ metric.label }}</div>
          <div
            class="mt-6px text-23px font-600"
            :class="{ 'text-red-500': metric.label === '已逾期' && overview.overdueCount }"
            >{{ metric.value }}</div
          >
        </div>
      </div>
      <div class="mt-18px flex flex-wrap gap-24px text-14px">
        <span
          >项目截止
          {{ project.endTime ? formatDate(project.endTime, 'YYYY-MM-DD') : '未设置' }}</span
        >
        <span>管理员 {{ project.adminNames.join('、') || '未设置' }}</span>
        <span>{{ project.memberCount }} 名成员</span>
      </div>
    </el-card>
    <div class="grid grid-cols-2 gap-16px max-[1050px]:grid-cols-1">
      <FieldSummary :schema="project.fieldSchema" :values="project.fieldValues" scope="project" />
      <!-- 我负责的未完成任务 -->
      <el-card class="" shadow="never">
        <template #header>
          <div class="flex items-center justify-between">
            <span class="font-600">我负责的未完成任务</span>
            <el-button link type="primary" @click="handleAssignedWorkItems">查看更多</el-button>
          </div>
        </template>
        <el-empty
          v-if="overview.assignedWorkItems.length === 0"
          description="暂无待办任务"
          :image-size="64"
        />
        <div
          v-for="item in overview.assignedWorkItems.slice(0, 5)"
          :key="item.id"
          class="flex cursor-pointer items-center gap-8px border-0 border-b border-solid border-[var(--el-border-color-lighter)] py-10px last:border-b-0"
          @click="handleDetail(item.id)"
        >
          <div class="min-w-0 flex-1">
            <div class="truncate">{{ item.name }}</div>
            <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]">
              #{{ item.serialNumber }} · {{ getDictLabel(DICT_TYPE.PMS_WORK_ITEM_TYPE, item.type) }}
            </div>
          </div>
        </div>
      </el-card>
      <!-- 项目公告 -->
      <el-card class="" shadow="never">
        <template #header>
          <div class="flex items-center justify-between">
            <span class="font-600">项目公告</span>
            <el-button v-if="editable" link type="primary" @click="handleAnnouncementConfig">
              <Icon icon="ep:plus" />新建公告
            </el-button>
          </div>
        </template>
        <el-empty v-if="!latestAnnouncement" :image-size="64" description="暂无公告" />
        <template v-else>
          <div class="rounded-4px bg-[var(--el-fill-color-light)] p-18px">
            <div class="flex items-center gap-12px">
              <el-avatar :size="40">
                {{ latestAnnouncement.creatorUserName?.slice(0, 1) }}
              </el-avatar>
              <div>
                <div class="font-600">{{ latestAnnouncement.creatorUserName }}</div>
                <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]">
                  发布于 {{ formatDateTime(latestAnnouncement.createTime) }}
                </div>
              </div>
            </div>
            <div class="mt-18px line-clamp-4 whitespace-pre-wrap leading-24px">
              {{ latestAnnouncement.content }}
            </div>
          </div>
          <el-button class="mt-12px" link type="primary" @click="handleAnnouncementConfig">
            查看全部公告
          </el-button>
        </template>
      </el-card>
    </div>
  </section>
  <WorkItemDetail ref="workItemDetailRef" @success="loadOverview" />
</template>
