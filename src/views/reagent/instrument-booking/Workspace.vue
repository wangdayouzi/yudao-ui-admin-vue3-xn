<template>
  <ContentWrap>
    <div class="toolbar">
      <el-date-picker
        v-model="day"
        type="date"
        value-format="YYYY-MM-DD"
        :clearable="false"
        @change="load"
      />
      <el-select v-model="site" clearable placeholder="所有站点" style="width: 150px">
        <el-option v-for="value in sites" :key="value" :label="value" :value="value" />
      </el-select>
      <el-select v-model="category" clearable placeholder="所有分类" style="width: 150px">
        <el-option v-for="option in categories" :key="option.value" v-bind="option" />
      </el-select>
      <el-input
        v-if="mode === 'schedule' || mode === 'bookings'"
        v-model="projectFilter"
        clearable
        placeholder="项目号或方案编号"
        style="width: 180px"
      />
      <el-select
        v-if="mode === 'schedule' || mode === 'bookings'"
        v-model="operatorFilter"
        clearable
        filterable
        placeholder="全部实验员"
        style="width: 145px"
      >
        <el-option v-for="user in users" :key="user.id" :label="user.nickname" :value="user.id" />
      </el-select>
      <el-radio-group v-if="mode === 'schedule'" v-model="dimension">
        <el-radio-button label="instrument">仪器</el-radio-button>
        <el-radio-button label="operator">人员</el-radio-button>
        <el-radio-button label="project">项目</el-radio-button>
      </el-radio-group>
      <el-select v-if="true" v-model="days" style="width: 100px" @change="load">
        <el-option label="日" :value="1" /><el-option label="周" :value="7" /><el-option
          label="月"
          :value="30"
        />
      </el-select>
      <el-button
        v-if="mode === 'instruments'"
        v-hasPermi="['reagent:instrument-booking:maintain']"
        type="primary"
        @click="editInstrument()"
        >新增仪器</el-button
      >
      <el-button
        v-if="mode === 'schedule' || mode === 'bookings'"
        v-hasPermi="['reagent:instrument-booking:write']"
        type="primary"
        @click="edit()"
        >新建预约</el-button
      >
    </div>

    <template v-if="mode === 'schedule'">
      <el-collapse v-if="pendingBookings.length" class="pending-list">
        <el-collapse-item :title="'待排预约（' + pendingBookings.length + '）'" name="pending">
          <el-button
            v-for="row in pendingBookings"
            :key="row.id"
            text
            type="primary"
            draggable="true"
            @dragstart="startDrag($event, row)"
            @click="arrange(row)"
          >
            {{ bookingLabel(row) }} · {{ row.minutes }} 分钟 · {{ pretty(row.deadline) }}前
          </el-button>
        </el-collapse-item>
      </el-collapse>
      <div class="calendar" v-loading="loading">
        <div class="lane">
          <div class="lane-title">时间</div>
          <div class="axis">
            <span v-for="tick in ticks" :key="tick.text" :style="{ left: tick.left + '%' }">{{
              tick.text
            }}</span>
          </div>
        </div>
        <div v-for="lane in lanes" :key="lane.key" class="lane">
          <div class="lane-title">{{ lane.label }}</div>
          <div
            class="track"
            :style="{ height: Math.max(lane.lineCount, 1) * 36 + 8 + 'px' }"
            @click="clickTrack($event, lane.instrument)"
            @dragover.prevent
            @drop.prevent="dropBooking($event, lane.instrument)"
          >
            <button
              v-for="bar in lane.rows"
              :key="bar.record.id"
              class="slot"
              :data-muted="!matches(bar.record)"
              :class="{ downtime: bar.record.purpose === 'maintenance' }"
              :style="{ ...bar.style, top: bar.line * 36 + 4 + 'px' }"
              :title="bookingLabel(bar.record)"
              :draggable="canEdit(bar.record) && status(bar.record) === '已预约'"
              @dragstart="startDrag($event, bar.record)"
              @click.stop="edit(bar.record)"
            >
              {{ bookingLabel(bar.record) }}
            </button>
          </div>
        </div>
        <el-empty v-if="!lanes.length" description="所选范围暂无排期" />
      </div>
      <el-alert
        class="hint"
        type="info"
        :closable="false"
        title="点击仪器行的空白时段可预约。待排预约可在预约管理中安排。"
      />
    </template>

    <template v-if="mode === 'bookings'">
      <el-button class="export" @click="exportBookings">导出当前列表</el-button>
      <el-tabs v-model="tab">
        <el-tab-pane label="全部预约" name="all" />
        <el-tab-pane label="我的预约" name="mine" />
        <el-tab-pane label="待排预约" name="pending" />
      </el-tabs>
      <el-table :data="listed" v-loading="loading">
        <el-table-column label="项目 / 用途" min-width="180"
          ><template #default="{ row }">{{ bookingLabel(row) }}</template></el-table-column
        >
        <el-table-column prop="clinical_number" label="临床方案编号" min-width="140" />
        <el-table-column prop="operator_names" label="实验员" min-width="120" />
        <el-table-column label="开始" min-width="150"
          ><template #default="{ row }">{{ pretty(row.starts_at) }}</template></el-table-column
        >
        <el-table-column label="结束 / 截止" min-width="150"
          ><template #default="{ row }">{{
            pretty(row.ends_at || row.deadline)
          }}</template></el-table-column
        >
        <el-table-column label="状态" width="110"
          ><template #default="{ row }">{{ status(row) }}</template></el-table-column
        >
        <el-table-column label="操作" width="100"
          ><template #default="{ row }">
            <el-button link type="primary" @click="edit(row)">查看</el-button>
            <el-button
              v-if="row.purpose !== 'maintenance'"
              v-hasPermi="['reagent:instrument-booking:write']"
              link
              type="primary"
              @click="copyBooking(row)"
              >复制</el-button
            >
          </template></el-table-column
        >
      </el-table>
    </template>

    <el-table v-if="mode === 'instruments'" :data="filteredInstruments" v-loading="loading">
      <el-table-column prop="code" label="仪器编号" />
      <el-table-column prop="name" label="仪器名称" />
      <el-table-column label="分类"
        ><template #default="{ row }">{{
          dictLabel(categories, row.category)
        }}</template></el-table-column
      >
      <el-table-column prop="site" label="站点" />
      <el-table-column prop="location" label="位置" />
      <el-table-column prop="model" label="型号" />
      <el-table-column label="状态"
        ><template #default="{ row }">{{
          row.enabled ? '启用' : '停用'
        }}</template></el-table-column
      >
      <el-table-column label="操作"
        ><template #default="{ row }"
          ><el-button
            v-hasPermi="['reagent:instrument-booking:maintain']"
            link
            type="primary"
            @click="editInstrument(row)"
            >编辑</el-button
          ></template
        ></el-table-column
      >
    </el-table>

    <el-table v-if="mode === 'statistics'" :data="statistics" v-loading="loading">
      <el-table-column prop="name" label="仪器" />
      <el-table-column prop="site" label="站点" />
      <el-table-column prop="booked" label="计划占用（小时）" />
      <el-table-column prop="downtime" label="停机（小时）" />
      <el-table-column prop="free" label="剩余（小时）" />
      <el-table-column prop="rate" label="计划占用率" />
    </el-table>

    <template v-if="mode === 'instruments'">
      <div class="toolbar hint">
        <el-button v-hasPermi="['reagent:instrument-booking:maintain']" @click="downtimeOpen = true"
          >登记停机</el-button
        >
      </div>
      <el-table
        :data="visibleBookings.filter((row) => row.purpose === 'maintenance' && !row.cancelled)"
      >
        <el-table-column label="停机仪器"
          ><template #default="{ row }">{{ bookingLabel(row) }}</template></el-table-column
        >
        <el-table-column prop="notes" label="原因" />
        <el-table-column label="开始"
          ><template #default="{ row }">{{ pretty(row.starts_at) }}</template></el-table-column
        >
        <el-table-column label="结束"
          ><template #default="{ row }">{{ pretty(effectiveEnd(row)) }}</template></el-table-column
        >
        <el-table-column label="操作"
          ><template #default="{ row }">
            <el-button
              v-if="['已预约', '时段内'].includes(status(row))"
              v-hasPermi="['reagent:instrument-booking:maintain']"
              link
              type="primary"
              @click="cancelDowntime(row)"
              >解除停机</el-button
            >
          </template></el-table-column
        >
      </el-table>
      <el-dialog v-model="downtimeOpen" title="登记停机" width="550px">
        <el-form label-width="100px">
          <el-form-item label="仪器" required
            ><el-select v-model="downtime.instrumentId" filterable
              ><el-option
                v-for="item in instruments"
                :key="item.id"
                :label="item.code + ' · ' + item.name"
                :value="item.id" /></el-select
          ></el-form-item>
          <el-form-item label="开始" required
            ><el-date-picker
              v-model="downtime.startsAt"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
          /></el-form-item>
          <el-form-item label="结束" required
            ><el-date-picker
              v-model="downtime.endsAt"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
          /></el-form-item>
          <el-form-item label="原因" required
            ><el-input v-model="downtime.notes" maxlength="500"
          /></el-form-item>
        </el-form>
        <template #footer
          ><el-button type="primary" :loading="saving" @click="saveDowntime"
            >保存</el-button
          ></template
        >
      </el-dialog>
    </template>
    <el-dialog v-model="bookingOpen" :title="form.id ? '预约详情' : '新建预约'" width="680px">
      <el-form :model="form" label-width="126px" :disabled="!!original && !canEdit(original)">
        <el-form-item label="预约方式"
          ><el-switch v-model="pending" active-text="待排预约" inactive-text="直接预约"
        /></el-form-item>
        <el-form-item label="用途" required>
          <el-select v-model="form.purpose"
            ><el-option v-for="option in purposes" :key="option.value" v-bind="option"
          /></el-select>
        </el-form-item>
        <el-form-item label="临床方案编号">
          <el-select
            v-model="form.clinicalId"
            remote
            filterable
            clearable
            :remote-method="searchClinical"
            @change="changeClinical"
          >
            <el-option
              v-for="item in clinicals"
              :key="item.id"
              :label="[item.number, item.name].filter(Boolean).join(' · ')"
              :value="item.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="项目号" :required="form.purpose === 'project'">
          <el-select
            v-model="form.itemId"
            remote
            filterable
            clearable
            :remote-method="searchItems"
            @change="changeItem"
          >
            <el-option v-for="item in items" :key="item.id" :label="item.baseId" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="pending" label="仪器分类" required>
          <el-select v-model="form.category"
            ><el-option v-for="option in categories" :key="option.value" v-bind="option"
          /></el-select>
        </el-form-item>
        <el-form-item v-else label="仪器" required>
          <el-select v-model="form.instrumentId" filterable
            ><el-option
              v-for="item in instruments"
              :key="item.id"
              :label="item.code + ' · ' + item.name"
              :value="item.id"
              :disabled="!item.enabled"
          /></el-select>
        </el-form-item>
        <el-form-item label="实验员" :required="!pending">
          <el-select v-model="form.operatorIds" multiple filterable
            ><el-option
              v-for="user in users"
              :key="user.id"
              :label="user.nickname"
              :value="user.id"
          /></el-select>
        </el-form-item>
        <el-form-item label="SD">
          <el-select v-model="form.sdId" clearable filterable
            ><el-option
              v-for="user in users"
              :key="user.id"
              :label="user.nickname"
              :value="user.id"
          /></el-select>
        </el-form-item>
        <template v-if="pending">
          <el-form-item label="预计时长（分钟）" required
            ><el-input-number v-model="form.minutes" :min="1"
          /></el-form-item>
          <el-form-item label="最晚完成时间" required
            ><el-date-picker
              v-model="form.deadline"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
          /></el-form-item>
        </template>
        <template v-else>
          <el-form-item label="开始时间" required
            ><el-date-picker
              v-model="form.startsAt"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
          /></el-form-item>
          <el-form-item label="结束时间" required
            ><el-date-picker
              v-model="form.endsAt"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
          /></el-form-item>
          <el-alert
            v-if="personOverlap"
            type="warning"
            :closable="false"
            title="所选实验员在同一时间还有其他预约。请核对能否同时安排。"
          />
        </template>
        <el-form-item v-if="!pending" label="空档推荐">
          <el-input-number v-model="searchMinutes" :min="1" :max="43200" />
          <el-button class="recommend-button" @click="findSlots">查找空档</el-button>
          <div v-if="recommendations.length" class="recommendations">
            <el-button
              v-for="slot in recommendations"
              :key="slot.instrument.id + ':' + slot.start"
              link
              type="primary"
              @click="applySlot(slot)"
              >{{ slot.instrument.code }} · {{ pretty(slot.start) }} –
              {{ pretty(slot.end) }}</el-button
            >
          </div>
          <div v-if="searched && !recommendations.length">当前看板时间范围内没有满足条件的空档</div>
        </el-form-item>
        <el-form-item label="备注"
          ><el-input v-model="form.notes" type="textarea" maxlength="500"
        /></el-form-item>
      </el-form>
      <template #footer>
        <template v-if="!original || canEdit(original)">
          <el-button
            v-if="original && status(original) === '时段内'"
            v-hasPermi="['reagent:instrument-booking:write']"
            :loading="saving"
            @click="change('release')"
            >提前结束并释放</el-button
          >
          <el-button
            v-if="original && ['待排', '已预约'].includes(status(original))"
            v-hasPermi="['reagent:instrument-booking:write']"
            :loading="saving"
            @click="change('cancel')"
            >取消预约</el-button
          >
          <el-button
            v-hasPermi="['reagent:instrument-booking:write']"
            type="primary"
            :loading="saving"
            @click="save"
            >保存</el-button
          >
        </template>
      </template>
    </el-dialog>

    <el-dialog
      v-model="instrumentOpen"
      :title="instrumentForm.id ? '编辑仪器' : '新增仪器'"
      width="550px"
    >
      <el-form label-width="100px">
        <el-form-item label="编号" required
          ><el-input v-model="instrumentForm.code" maxlength="60"
        /></el-form-item>
        <el-form-item label="名称" required
          ><el-input v-model="instrumentForm.name" maxlength="120"
        /></el-form-item>
        <el-form-item label="分类" required
          ><el-select v-model="instrumentForm.category"
            ><el-option
              v-for="option in categories"
              :key="option.value"
              v-bind="option" /></el-select
        ></el-form-item>
        <el-form-item label="站点" required
          ><el-input v-model="instrumentForm.site" maxlength="60"
        /></el-form-item>
        <el-form-item label="位置"
          ><el-input v-model="instrumentForm.location" maxlength="160"
        /></el-form-item>
        <el-form-item label="型号"
          ><el-input v-model="instrumentForm.model" maxlength="120"
        /></el-form-item>
        <el-form-item label="负责人" required
          ><el-select v-model="instrumentForm.ownerId" filterable
            ><el-option
              v-for="user in users"
              :key="user.id"
              :label="user.nickname"
              :value="user.id" /></el-select
        ></el-form-item>
        <el-form-item label="启用"><el-switch v-model="instrumentForm.enabled" /></el-form-item>
      </el-form>
      <template #footer
        ><el-button type="primary" :loading="saving" @click="saveInstrument"
          >保存</el-button
        ></template
      >
    </el-dialog>
  </ContentWrap>
</template>

<script setup lang="ts">
import dayjs from 'dayjs'
import request from '@/config/axios'
import {
  getClinicalOptions,
  getItemOptions,
  type ReagentClinicalOptionVO,
  type ReagentItemOptionVO
} from '@/api/reagent/basicData'
import { getSimpleUserList, type UserVO } from '@/api/system/user'
import { useUserStore } from '@/store/modules/user'
import { getStrDictOptions } from '@/utils/dict'

defineProps<{ mode: 'schedule' | 'bookings' | 'instruments' | 'statistics' }>()
interface Instrument {
  id: number
  code: string
  name: string
  site: string
  category: string
  location?: string
  model?: string
  owner_id: number
  enabled: boolean
}
interface Booking {
  id: number
  version: number
  instrument_id?: number
  item_id?: number
  clinical_id?: number
  project_no?: string
  clinical_number?: string
  category: string
  purpose: string
  sd_id?: number
  creator_id: number
  operator_ids: string
  operator_names: string
  starts_at?: string
  ends_at?: string
  released_at?: string
  cancelled: boolean
  minutes?: number
  deadline?: string
  notes?: string
}
interface BookingForm {
  id?: number
  version?: number
  instrumentId?: number
  itemId?: number
  clinicalId?: number
  category?: string
  purpose: string
  sdId?: number
  operatorIds: number[]
  startsAt?: string
  endsAt?: string
  minutes?: number
  deadline?: string
  notes?: string
}

const api = '/reagent/instrument-booking'
const message = useMessage()
const me = useUserStore().getUser.id
const day = ref(dayjs().format('YYYY-MM-DD'))
const days = ref(7)
const site = ref('')
const category = ref('')
const projectFilter = ref('')
const operatorFilter = ref<number>()
const dimension = ref('instrument')
const tab = ref('all')
const loading = ref(false)
const saving = ref(false)
const bookingOpen = ref(false)
const instrumentOpen = ref(false)
const downtimeOpen = ref(false)
const downtime = ref<{ instrumentId?: number; startsAt?: string; endsAt?: string; notes?: string }>(
  {}
)
const pending = ref(false)
const searchMinutes = ref(60)
const searched = ref(false)
interface Slot {
  instrument: Instrument
  start: string
  end: string
  remaining: number
}
const recommendations = ref<Slot[]>([])
const now = ref(dayjs())
let clockTimer: ReturnType<typeof setInterval> | undefined
const instruments = ref<Instrument[]>([])
const bookings = ref<Booking[]>([])
const users = ref<UserVO[]>([])
const clinicals = ref<ReagentClinicalOptionVO[]>([])
const items = ref<ReagentItemOptionVO[]>([])
const original = ref<Booking>()
const form = ref<BookingForm>({ purpose: 'project', operatorIds: [me] })
const instrumentForm = ref<Partial<Omit<Instrument, 'owner_id'>> & { ownerId?: number }>({})
const categories = computed(() => getStrDictOptions('reagent_instrument_category'))
const purposes = computed(() => getStrDictOptions('reagent_instrument_purpose'))
const sites = computed(() => [...new Set(instruments.value.map((i) => i.site))])
const from = computed(() => dayjs(day.value).startOf('day'))
const to = computed(() => from.value.add(days.value, 'day'))
const timestamp = (value: dayjs.Dayjs) => value.format('YYYY-MM-DDTHH:mm:ss')
const pretty = (value?: string) => (value ? dayjs(value).format('MM-DD HH:mm') : '—')
const names = (row: Booking) => row.operator_ids.split(',').filter(Boolean).map(Number)
const dictLabel = (options: { value: string; label: string }[], value: string) =>
  options.find((option) => option.value === value)?.label || value
const bookingLabel = (row: Booking) =>
  [
    row.project_no ||
      (row.purpose === 'maintenance' ? '停机' : dictLabel(purposes.value, row.purpose)),
    row.operator_names,
    instruments.value.find((instrument) => instrument.id === row.instrument_id)?.code
  ]
    .filter(Boolean)
    .join(' · ')
const filteredInstruments = computed(() =>
  instruments.value.filter(
    (i) =>
      (!site.value || i.site === site.value) && (!category.value || i.category === category.value)
  )
)
const visibleBookings = computed(() =>
  bookings.value.filter((row) =>
    row.instrument_id
      ? filteredInstruments.value.some((i) => i.id === row.instrument_id)
      : !site.value && (!category.value || category.value === row.category)
  )
)
const pendingBookings = computed(() =>
  visibleBookings.value.filter((row) => !row.instrument_id && !row.cancelled)
)
const matches = (row: Booking) => {
  const keyword = projectFilter.value.trim().toLowerCase()
  return (
    (!keyword ||
      [row.project_no, row.clinical_number].some((value) =>
        value?.toLowerCase().includes(keyword)
      )) &&
    (!operatorFilter.value || names(row).includes(operatorFilter.value))
  )
}
const listed = computed(() =>
  visibleBookings.value
    .filter(matches)
    .filter(
      (row) =>
        tab.value === 'all' ||
        (tab.value === 'pending'
          ? !row.instrument_id && !row.cancelled
          : row.creator_id === me || row.sd_id === me || names(row).includes(me))
    )
)
const effectiveEnd = (row: Booking) => row.released_at || row.ends_at
const status = (row: Booking) => {
  if (row.cancelled) return '已取消'
  if (!row.instrument_id) return '待排'
  if (row.released_at) return '已提前释放'
  if (!now.value.isBefore(row.ends_at)) return '已结束'
  return now.value.isBefore(row.starts_at) ? '已预约' : '时段内'
}
const canEdit = (row: Booking) =>
  row.purpose !== 'maintenance' &&
  ['待排', '已预约', '时段内'].includes(status(row)) &&
  (row.creator_id === me || row.sd_id === me || names(row).includes(me))
const active = computed(() => visibleBookings.value.filter((b) => b.starts_at && !b.cancelled))
const personOverlap = computed(() =>
  Boolean(
    form.value.startsAt &&
    form.value.endsAt &&
    active.value.some(
      (b) =>
        b.id !== form.value.id &&
        names(b).some((id) => form.value.operatorIds.includes(id)) &&
        dayjs(b.starts_at).isBefore(form.value.endsAt) &&
        dayjs(effectiveEnd(b)).isAfter(form.value.startsAt)
    )
  )
)
const hours = computed(() => to.value.diff(from.value, 'hour'))
const ticks = computed(() => {
  const step = days.value === 1 ? 3 : days.value === 7 ? 24 : 120
  return Array.from({ length: Math.ceil(hours.value / step) }, (_, i) => ({
    text: from.value.add(i * step, 'hour').format(days.value === 1 ? 'HH:mm' : 'MM-DD'),
    left: ((i * step) / hours.value) * 100
  }))
})
const lanes = computed(() => {
  const result = new Map<
    string,
    { key: string; label: string; instrument?: Instrument; records: Booking[] }
  >()
  if (dimension.value === 'instrument') {
    for (const i of filteredInstruments.value)
      result.set(String(i.id), {
        key: String(i.id),
        label: i.code + ' · ' + i.name,
        instrument: i,
        records: []
      })
  }
  for (const b of active.value) {
    if (b.purpose === 'maintenance' && dimension.value !== 'instrument') continue
    const groups =
      dimension.value === 'instrument'
        ? [[String(b.instrument_id), '']]
        : dimension.value === 'project'
          ? [[b.project_no || '非项目', b.project_no || '非项目']]
          : names(b).map((id) => [
              String(id),
              users.value.find((u) => u.id === id)?.nickname || String(id)
            ])
    for (const [key, label] of groups) {
      if (!result.has(key)) result.set(key, { key, label, records: [] })
      result.get(key)!.records.push(b)
    }
  }
  return [...result.values()].map((lane) => {
    const lineEnds: number[] = []
    const rows = [...lane.records]
      .sort((a, b) => dayjs(a.starts_at).valueOf() - dayjs(b.starts_at).valueOf())
      .map((record) => {
        const start = dayjs(record.starts_at).valueOf()
        const end = dayjs(effectiveEnd(record)).valueOf()
        const freeLine = lineEnds.findIndex((lineEnd) => lineEnd <= start)
        const line = freeLine < 0 ? lineEnds.length : freeLine
        lineEnds[line] = end
        const left = Math.max(0, ((start - from.value.valueOf()) / 3600000 / hours.value) * 100)
        const right = Math.min(100, ((end - from.value.valueOf()) / 3600000 / hours.value) * 100)
        const hue = [...(record.project_no || record.purpose)].reduce(
          (hash, char) => (hash * 31 + char.charCodeAt(0)) % 360,
          0
        )
        return {
          record,
          line,
          style: { left: left + '%', width: Math.max(0, right - left) + '%', '--booking-hue': hue }
        }
      })
    return { ...lane, rows, lineCount: lineEnds.length }
  })
})
const statistics = computed(() =>
  filteredInstruments.value.map((i) => {
    const occupiedHours = (maintenance: boolean) =>
      active.value
        .filter((b) => b.instrument_id === i.id && (b.purpose === 'maintenance') === maintenance)
        .reduce(
          (sum, b) =>
            sum +
            Math.max(
              0,
              Math.min(to.value.valueOf(), dayjs(effectiveEnd(b)).valueOf()) -
                Math.max(from.value.valueOf(), dayjs(b.starts_at).valueOf())
            ) /
              3600000,
          0
        )
    const booked = occupiedHours(false)
    const downtimeHours = occupiedHours(true)
    const available = hours.value - downtimeHours
    return {
      name: i.code + ' · ' + i.name,
      site: i.site,
      booked: booked.toFixed(2),
      downtime: downtimeHours.toFixed(2),
      free: i.enabled ? Math.max(0, available - booked).toFixed(2) : '—',
      rate: i.enabled && available > 0 ? ((booked / available) * 100).toFixed(1) + '%' : '—'
    }
  })
)

async function load() {
  loading.value = true
  try {
    const [equipment, records] = await Promise.all([
      request.get<Instrument[]>({ url: api + '/instruments' }),
      request.get<Booking[]>({
        url: api + '/schedule',
        params: { from: timestamp(from.value), to: timestamp(to.value) }
      })
    ])
    instruments.value = equipment
    bookings.value = records
  } finally {
    loading.value = false
  }
}
async function searchClinical(keyword = '') {
  clinicals.value = await getClinicalOptions(keyword)
}
async function searchItems(keyword = '') {
  items.value = await getItemOptions({ keyword, clinicalId: form.value.clinicalId })
}
async function changeClinical() {
  form.value.itemId = undefined
  await searchItems()
}
function changeItem(id?: number) {
  const item = items.value.find((option) => option.id === id)
  form.value.clinicalId = item?.clinicalId
  if (item?.clinicalId && !clinicals.value.some((option) => option.id === item.clinicalId)) {
    clinicals.value = [
      ...clinicals.value,
      { id: item.clinicalId, name: item.clinicalName || '', number: item.clinicalNumber || '' }
    ]
  }
}
function findSlots() {
  const requested = searchMinutes.value
  if (!requested || requested < 1) return
  const windowStart = Math.max(
    from.value.valueOf(),
    now.value.add(1, 'minute').startOf('minute').valueOf()
  )
  const windowEnd = Math.min(
    to.value.valueOf(),
    form.value.deadline ? dayjs(form.value.deadline).valueOf() : Infinity
  )
  const duration = requested * 60000
  const result: Slot[] = []
  for (const instrument of filteredInstruments.value) {
    if (!instrument.enabled || (form.value.category && instrument.category !== form.value.category))
      continue
    const occupied = bookings.value
      .filter(
        (booking) =>
          !booking.cancelled &&
          !!booking.starts_at &&
          booking.id !== form.value.id &&
          (booking.instrument_id === instrument.id ||
            names(booking).some((id) => form.value.operatorIds.includes(id)))
      )
      .map((booking) => [
        dayjs(booking.starts_at).valueOf(),
        dayjs(effectiveEnd(booking)).valueOf()
      ])
      .filter(([start, end]) => start < windowEnd && end > windowStart)
      .sort((a, b) => a[0] - b[0])
    let cursor = windowStart
    for (const [start, end] of [...occupied, [windowEnd, windowEnd]]) {
      if (start - cursor >= duration) {
        result.push({
          instrument,
          start: timestamp(dayjs(cursor)),
          end: timestamp(dayjs(cursor + duration)),
          remaining: start - cursor - duration
        })
      }
      cursor = Math.max(cursor, Math.ceil(end / 60000) * 60000)
    }
  }
  recommendations.value = result
    .sort((a, b) => a.end.localeCompare(b.end) || a.remaining - b.remaining)
    .slice(0, 5)
  searched.value = true
}

function applySlot(slot: Slot) {
  Object.assign(form.value, {
    instrumentId: slot.instrument.id,
    startsAt: slot.start,
    endsAt: slot.end
  })
}

function edit(row?: Booking) {
  recommendations.value = []
  searched.value = false
  searchMinutes.value = row?.minutes || 60
  original.value = row
  pending.value = !!row && !row.instrument_id
  clinicals.value = row?.clinical_id
    ? [{ id: row.clinical_id, number: row.clinical_number || '', name: '' }]
    : []
  items.value = row?.item_id
    ? [{ id: row.item_id, baseId: row.project_no || '', clinicalId: row.clinical_id }]
    : []
  form.value = row
    ? {
        id: row.id,
        version: row.version,
        instrumentId: row.instrument_id,
        itemId: row.item_id,
        clinicalId: row.clinical_id,
        category: row.category,
        purpose: row.purpose,
        sdId: row.sd_id,
        operatorIds: names(row),
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        minutes: row.minutes,
        deadline: row.deadline,
        notes: row.notes
      }
    : { purpose: 'project', operatorIds: [me] }
  bookingOpen.value = true
}
function arrange(row: Booking) {
  edit(row)
  if (canEdit(row)) pending.value = false
}

function copyBooking(row: Booking) {
  edit(row)
  original.value = undefined
  Object.assign(form.value, { id: undefined, startsAt: undefined, endsAt: undefined })
}

function exportBookings() {
  const cells = listed.value.map((row) => [
    row.project_no || '',
    row.clinical_number || '',
    dictLabel(purposes.value, row.purpose),
    instruments.value.find((item) => item.id === row.instrument_id)?.code || '',
    row.operator_names || '',
    pretty(row.starts_at),
    pretty(row.ends_at),
    pretty(row.released_at),
    status(row)
  ])
  const table = [
    [
      '项目号',
      '临床方案编号',
      '用途',
      '仪器',
      '实验员',
      '计划开始',
      '计划结束',
      '提前释放',
      '状态'
    ],
    ...cells
  ]
  const csv = table
    .map((row) =>
      row
        .map((cell) => {
          const safe = /^[\s]*[=+@-]/.test(cell) ? "'" + cell : cell
          return '"' + safe.replaceAll('"', '""') + '"'
        })
        .join(',')
    )
    .join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=UTF-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = '仪器预约.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function timeAtPointer(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const minutes = Math.floor(((event.clientX - rect.left) / rect.width) * hours.value * 4) * 15
  return from.value.add(minutes, 'minute')
}

function startDrag(event: DragEvent, row: Booking) {
  if (!canEdit(row) || !['待排', '已预约'].includes(status(row)) || !event.dataTransfer) return
  event.dataTransfer.setData('application/x-instrument-booking', String(row.id))
  event.dataTransfer.effectAllowed = 'move'
}

function dropBooking(event: DragEvent, instrument?: Instrument) {
  if (!instrument?.enabled) return
  const id = Number(event.dataTransfer?.getData('application/x-instrument-booking'))
  const row = bookings.value.find((booking) => booking.id === id)
  if (!row || !canEdit(row) || !['待排', '已预约'].includes(status(row))) return
  const start = timeAtPointer(event)
  if (start.isBefore(dayjs().startOf('minute'))) return
  const duration =
    row.starts_at && row.ends_at
      ? dayjs(row.ends_at).diff(row.starts_at, 'minute')
      : row.minutes || 60
  arrange(row)
  Object.assign(form.value, {
    instrumentId: instrument.id,
    category: instrument.category,
    startsAt: timestamp(start),
    endsAt: timestamp(start.add(duration, 'minute'))
  })
}

function clickTrack(event: MouseEvent, instrument?: Instrument) {
  if (!instrument?.enabled) return
  const start = timeAtPointer(event)
  if (start.isBefore(dayjs().startOf('minute'))) return
  edit()
  Object.assign(form.value, {
    instrumentId: instrument.id,
    category: instrument.category,
    startsAt: timestamp(start),
    endsAt: timestamp(start.add(1, 'hour'))
  })
}

async function save() {
  const data = { ...form.value }
  if (data.purpose === 'project' && !data.itemId) return message.warning('请选择项目号')
  if (pending.value) {
    if (!data.category || !data.minutes || !data.deadline)
      return message.warning('请填写分类、时长和截止时间')
    Object.assign(data, { instrumentId: null, startsAt: null, endsAt: null })
  } else {
    if (!data.instrumentId || !data.startsAt || !data.endsAt || !data.operatorIds.length)
      return message.warning('请选择仪器、实验员及起止时间')
    data.category = instruments.value.find((i) => i.id === data.instrumentId)?.category
  }
  if (!data.itemId) Object.assign(data, { clinicalId: null })
  saving.value = true
  try {
    await request.post({ url: api + '/booking', data })
    bookingOpen.value = false
    message.success('预约已保存')
    await load()
  } finally {
    saving.value = false
  }
}
async function change(action: 'cancel' | 'release') {
  await message.confirm(
    action === 'release' ? '确认仪器已清场，并立即释放剩余时段？' : '确认取消该预约？'
  )
  saving.value = true
  try {
    await request.post({ url: api + '/booking/' + form.value.id + '/' + action })
    bookingOpen.value = false
    await load()
  } finally {
    saving.value = false
  }
}
function editInstrument(row?: Instrument) {
  instrumentForm.value = row ? { ...row, ownerId: row.owner_id } : { enabled: true }
  instrumentOpen.value = true
}
async function saveInstrument() {
  const data = instrumentForm.value
  if (
    !data.code?.trim() ||
    !data.name?.trim() ||
    !data.site?.trim() ||
    !data.category ||
    !data.ownerId
  )
    return message.warning('请填写仪器编号、名称、分类、站点和负责人')
  saving.value = true
  try {
    await request.post({ url: api + '/instrument', data })
    instrumentOpen.value = false
    await load()
  } finally {
    saving.value = false
  }
}
async function saveDowntime() {
  if (
    !downtime.value.instrumentId ||
    !downtime.value.startsAt ||
    !downtime.value.endsAt ||
    !downtime.value.notes?.trim()
  )
    return message.warning('请填写仪器、停机时间和原因')
  saving.value = true
  try {
    await request.post({ url: api + '/downtime', data: downtime.value })
    downtimeOpen.value = false
    downtime.value = {}
    await load()
  } finally {
    saving.value = false
  }
}
async function cancelDowntime(row: Booking) {
  await message.confirm('确认解除停机？')
  await request.delete({ url: api + '/downtime/' + row.id })
  await load()
}
onMounted(() => {
  clockTimer = setInterval(() => {
    now.value = dayjs()
  }, 10000)
  void load()

  void getSimpleUserList().then((result) => {
    users.value = result
  })
})
onUnmounted(() => clearInterval(clockTimer))
</script>

<style scoped>
.export {
  float: right;
}
.pending-list {
  margin: 10px 0;
}
.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 16px;
}
.calendar {
  margin-top: 12px;
  overflow-x: auto;
  border: 1px solid var(--el-border-color);
}
.lane {
  display: grid;
  grid-template-columns: 170px minmax(690px, 1fr);
  border-bottom: 1px solid var(--el-border-color);
}
.lane-title {
  padding: 9px;
  font-size: 13px;
  overflow-wrap: anywhere;
  background: var(--el-fill-color-light);
}
.axis,
.track {
  position: relative;
  min-height: 35px;
}
.axis span {
  position: absolute;
  top: 8px;
  padding-left: 3px;
  white-space: nowrap;
  font-size: 12px;
}
.track {
  cursor: crosshair;
  background: repeating-linear-gradient(
    90deg,
    transparent,
    transparent calc(12.5% - 1px),
    var(--el-border-color-lighter) calc(12.5% - 1px),
    var(--el-border-color-lighter) 12.5%
  );
}
.slot {
  position: absolute;
  height: 30px;
  min-width: 3px;
  border: 0;
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-color-primary-dark-2);
  background: hsl(var(--booking-hue, 210) 55% 86%);
  color: #253146;
}
.recommend-button {
  margin-left: 8px;
}
.recommendations {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.slot[data-muted='true'] {
  opacity: 0.48;
}
.slot.downtime {
  color: var(--el-text-color-primary);
  background: var(--el-fill-color-dark);
}
.hint {
  margin: 12px 0;
}
</style>
