<script lang="ts" setup>
import request from '@/config/axios'
import { updateProject, type PmsProjectRespVO } from '@/api/pms/pm/project'
import { getProjectMemberList, type PmsProjectMemberRespVO } from '@/api/pms/pm/project/member'
import { ElMessageBox } from 'element-plus'
import { formatDate } from '@/utils/date'
const props = defineProps<{ project: PmsProjectRespVO }>()
const emit = defineEmits<{ success: [] }>()
const base = '/pms/pm/operations/'
const message = useMessage()
const worklog = ref(!!props.project.worklogEnabled)
const restricted = ref(!!props.project.restrictedTasks)
const policy = ref<Record<string, string>>(JSON.parse(props.project.noticePolicy || '{}'))
const states: Record<string, string> = {
  ACTIVE: '进行中',
  PAUSED: '已暂停',
  STOPPED: '已终止',
  FINISHED: '已完成'
}
import { noticeEvents as labels } from '../../../noticeEvents'
const auditLabels: Record<string, string> = {
  ...labels,
  upload: '上传文件',
  preview: '预览文件',
  batchDownload: '批量下载',
  fileTransfer: '转存到知识库',
  fileGrant: '变更转存授权',
  fileVersion: '上传新版本',
  'file.rename': '重命名文件',
  'file.move': '移动文件',
  'file.trash': '回收文件',
  'file.restore': '恢复文件',
  'folder.create': '新建文件夹',
  'folder.move': '移动文件夹',
  'folder.rename': '重命名文件夹',
  'folder.trash': '回收文件夹',
  'folder.restore': '恢复文件夹',
  download: '下载文件',
  trash: '移入回收站',
  restore: '恢复任务',
  restoreFile: '恢复文件',
  removeFile: '移除文件',
  cancel: '取消任务',
  archive: '归档任务',
  recycle: '移入回收站',
  delete: '删除任务',
  summary: '汇总子任务',
  statusConfig: '状态设置',
  fields: '业务字段变更',
  approved: '处理完成',
  move: '变更状态',
  complete: '完成任务',
  reopen: '重开任务'
}
const deliveryLabels: Record<string, string> = {
  PENDING: '待发送',
  SENDING: '发送中',
  QUEUED: '已排队',
  SENT: '已发送',
  FAILED: '发送失败',
  UNKNOWN: '待核对',
  CANCELLED: '已取消'
}
const channels = { off: '关闭', ding: '钉钉', mail: '邮件', both: '钉钉和邮件' }
const fromUser = ref<number>(),
  toUser = ref<number>(),
  owner = ref(false)
const members = ref<PmsProjectMemberRespVO[]>([])
const records = ref<any[]>([]),
  history = ref<any[]>([])
const busy = ref(false)
async function reload() {
  const params = { projectId: props.project.id }
  members.value = await getProjectMemberList(props.project.id)
  records.value = await request.get({ url: base + 'deliveries', params })
  await loadHistory(true)
}
const hasOlder = ref(false)
const historyLoading = ref(false)
let historyVersion = 0
async function loadHistory(reset = false) {
  const version = ++historyVersion
  historyLoading.value = true
  try {
    const beforeId = reset ? undefined : history.value[history.value.length - 1]?.id
    const data: any[] = await request.get({
      url: base + 'history',
      params: { projectId: props.project.id, beforeId }
    })
    if (version !== historyVersion) return
    hasOlder.value = data.length > 50
    history.value = [...(reset ? [] : history.value), ...data.slice(0, 50)]
  } finally {
    if (version === historyVersion) historyLoading.value = false
  }
}
async function retry(id: number) {
  await request.post({ url: base + 'retry', params: { id, projectId: props.project.id } })
  await reload()
}
async function run(action: string, state?: string) {
  if (busy.value) return
  busy.value = true
  try {
    const projectId = props.project.id
    if (action === 'state') {
      const { value } = await ElMessageBox.prompt('填写原因或处置说明', '项目状态变更', {
        inputPattern: /\S/,
        inputErrorMessage: '请填写说明'
      })
      const disposition =
        state === 'STOPPED'
          ? (
              await ElMessageBox.prompt('剩余工作如何处理？无剩余工作可填写“无”。', '终止项目', {
                inputPattern: /\S/,
                inputErrorMessage: '请说明剩余工作去向'
              })
            ).value
          : undefined
      await request.post({
        url: base + 'state',
        params: { projectId, state, reason: value, disposition }
      })
    } else if (action === 'handover') {
      await message.confirm('确认将原成员负责的全部未完成任务及指定处理职责转交给接手人？')
      await request.post({
        url: base + 'handover',
        params: { projectId, fromUser: fromUser.value, toUser: toUser.value, owner: owner.value }
      })
      fromUser.value = undefined
      toUser.value = undefined
      owner.value = false
    } else {
      await updateProject({
        ...props.project,
        worklogEnabled: worklog.value,
        restrictedTasks: restricted.value,
        openStatus: restricted.value ? false : props.project.openStatus,
        noticePolicy: JSON.stringify(policy.value)
      })
    }
    message.success('已保存')
    emit('success')
    await reload()
  } finally {
    busy.value = false
  }
}
onMounted(reload)
</script>
<template>
  <div v-loading="busy" class="max-w-1000px">
    <h3
      >项目状态　<el-tag>{{ states[project.projectState || 'ACTIVE'] }}</el-tag></h3
    >
    <el-button v-if="project.projectState === 'ACTIVE'" @click="run('state', 'PAUSED')"
      >暂停</el-button
    >
    <el-button v-else @click="run('state', 'ACTIVE')">恢复进行</el-button>
    <el-button v-if="project.projectState === 'ACTIVE'" @click="run('state', 'FINISHED')"
      >结项</el-button
    >
    <el-button
      v-if="['PAUSED', 'ACTIVE'].includes(project.projectState || '')"
      @click="run('state', 'STOPPED')"
      >终止</el-button
    >
    <h3>成员交接</h3>
    <div class="flex flex-wrap gap-10px">
      <el-select
        v-model="fromUser"
        filterable
        placeholder="原成员"
        class="!w-190px"
        @change="owner = false"
      >
        <el-option v-for="m in members" :key="m.userId" :value="m.userId" :label="m.nickname" />
      </el-select>
      <el-select v-model="toUser" filterable placeholder="接手人" class="!w-190px">
        <el-option
          v-for="m in members.filter((x) => x.level <= 3 && x.userId !== fromUser)"
          :key="m.userId"
          :value="m.userId"
          :label="m.nickname"
        />
      </el-select>
      <el-checkbox
        v-if="project.ownerStatus && members.some((m) => m.userId === fromUser && m.level === 1)"
        v-model="owner"
        >同时转交项目所有权</el-checkbox
      >
      <el-button
        :disabled="project.projectState !== 'ACTIVE' || !fromUser || !toUser || fromUser === toUser"
        @click="run('handover')"
        >交接</el-button
      >
    </div>
    <h3>协作与通知</h3>
    <el-checkbox v-model="worklog">启用工时</el-checkbox>
    <el-checkbox v-model="restricted">执行成员仅能查看本人相关任务（同时关闭公开访问）</el-checkbox>
    <p>通知默认关闭。请先由系统管理员配置发送账号、消息模板和调度任务。</p>
    <div class="grid grid-cols-2 gap-10px">
      <label v-for="(label, key) in labels" :key="key"
        >{{ label }}　
        <el-select v-model="policy[key]" placeholder="关闭" class="!w-160px">
          <el-option
            v-for="(title, value) in channels"
            :key="value"
            :value="value"
            :label="title"
          />
        </el-select>
      </label>
    </div>
    <el-button type="primary" class="mt-16px mb-20px" @click="run('save')"
      >保存协作与通知</el-button
    >
    <el-collapse>
      <el-collapse-item title="最近通知（最多 100 条）">
        <el-button link @click="reload">刷新</el-button>
        <el-table :data="records" max-height="360">
          <el-table-column label="事件"
            ><template #default="{ row }"
              >{{ labels[row.kind] }} · {{ row.channel === 'ding' ? '钉钉' : '邮箱' }}</template
            ></el-table-column
          >
          <el-table-column label="收件人"
            ><template #default="{ row }">{{
              members.find((m) => m.userId === row.recipient)?.nickname || row.recipient
            }}</template></el-table-column
          >
          <el-table-column label="结果"
            ><template #default="{ row }"
              >{{ deliveryLabels[row.state] || row.state }} {{ row.last_error
              }}<el-button v-if="row.state === 'FAILED'" link @click="retry(row.id)"
                >补发</el-button
              ></template
            ></el-table-column
          >
        </el-table>
      </el-collapse-item>
      <el-collapse-item title="操作记录">
        <el-table :data="history" max-height="360">
          <el-table-column label="时间" width="180"
            ><template #default="{ row }">{{
              formatDate(row.created_at)
            }}</template></el-table-column
          >
          <el-table-column label="操作人"
            ><template #default="{ row }">{{
              members.find((m) => m.userId === row.actor)?.nickname || row.actor
            }}</template></el-table-column
          >
          <el-table-column label="动作"
            ><template #default="{ row }"
              >{{ auditLabels[row.action] || row.action }} {{ row.item_id }}</template
            ></el-table-column
          >
          <el-table-column label="说明" prop="details" />
        </el-table>
        <el-button
          v-if="hasOlder"
          :loading="historyLoading"
          link
          type="primary"
          @click="loadHistory()"
          >加载更早记录</el-button
        >
      </el-collapse-item>
    </el-collapse>
  </div>
</template>
