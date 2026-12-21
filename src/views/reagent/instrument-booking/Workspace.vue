<template>
  <ContentWrap>
    <div :class="{ scheduleTools: mode === 'schedule' }">
      <div class="toolbar">
        <div v-if="mode === 'schedule'" class="axisControls">
          <span>纵轴</span>
          <el-radio-group v-model="dimension" aria-label="纵轴" @change="changeAxis">
            <el-radio-button v-for="axis in resources" :key="axis.key" :value="axis.key">{{
              axis.label
            }}</el-radio-button>
          </el-radio-group>
          <span>横轴</span>
          <el-radio-group v-model="horizontal" aria-label="横轴">
            <el-radio-button value="time">时间</el-radio-button>
            <el-radio-button
              v-for="axis in resources.filter((a) => a.key !== dimension)"
              :key="axis.key"
              :value="axis.key"
              >{{ axis.label }}</el-radio-button
            >
          </el-radio-group>
          <el-button v-if="matrixMode" @click="swapAxes">互换行列</el-button>
        </div>
        <div class="dateNav">
          <span>{{
            mode === 'schedule' ? '排期日期' : mode === 'instruments' ? '暂停日期' : '查询日期'
          }}</span>
          <el-date-picker
            v-model="day"
            aria-label="开始日期"
            type="date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            :editable="false"
            :clearable="false"
            style="width: 155px"
            @change="startChanged"
          />
          <span>至</span>
          <el-date-picker
            v-model="lastDay"
            aria-label="结束日期"
            type="date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            placeholder="可选结束日期"
            :default-value="from.toDate()"
            :disabled-date="outsideRange"
            :editable="false"
            style="width: 162px"
            @change="endChanged"
          />
          <span
            v-if="historyOnly && (mode === 'schedule' || mode === 'bookings')"
            class="history-label"
            >历史预约 · 只读</span
          >
          <strong v-if="days > 1">共 {{ days }} 天</strong>
          <el-button v-if="previousRange" link type="primary" @click="restoreRange"
            >返回原日期范围</el-button
          >
        </div>
        <el-button
          v-if="mode !== 'schedule'"
          :loading="exporting"
          :disabled="
            loading ||
            !(mode === 'statistics'
              ? statistics.length
              : mode === 'instruments'
                ? stops.length
                : listed.length)
          "
          @click="exportBookings"
          >导出 Excel</el-button
        >
        <el-button
          v-if="mode === 'schedule' || mode === 'bookings'"
          v-hasPermi="['reagent:instrument-booking:write']"
          type="primary"
          :disabled="historyOnly"
          @click="edit()"
          >新建预约</el-button
        >
      </div>
      <div class="toolbar filters"
        ><el-input
          v-model="instrumentFilter"
          clearable
          placeholder="仪器编号、名称或位置"
          style="width: 195px"
        />

        <el-select v-model="category" clearable placeholder="所有分类" style="width: 150px">
          <el-option v-for="option in categories" :key="option.value" v-bind="option" />
        </el-select>
        <el-autocomplete
          :fetch-suggestions="suggestProjects"
          :trigger-on-focus="false"
          @select="chooseProject"
          @input="selectedProject = undefined"
          @clear="selectedProject = undefined"
          v-if="mode === 'schedule' || mode === 'bookings'"
          v-model="projectFilter"
          clearable
          placeholder="项目号或方案编号"
          style="width: 210px"
          popper-class="booking-project-options"
          ><template #default="{ item }"
            ><strong>{{ item.baseId }}</strong> {{ item.clinicalNumber }}</template
          ></el-autocomplete
        >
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
        <el-select
          v-if="mode === 'bookings'"
          v-model="statusFilter"
          clearable
          placeholder="全部状态"
          style="width: 145px"
        >
          <el-option
            v-for="option in ['已预约', '时段内', '已提前释放', '已结束', '已取消']"
            :key="option"
            :value="option"
            :label="option"
          />
        </el-select>
        <el-button @click="resetFilters">清空筛选</el-button
        ><el-button text :loading="loading" @click="load">刷新</el-button>
        <template v-if="mode === 'schedule'">
          <div v-if="matrixMode" class="matrixInfo">
            <span
              >{{ matrix.records.length }} 条预约 · {{ machineHours(matrix.records) }} 机时</span
            >
            <span>{{
              historyOnly ? '点击预约查看详情' : '点击空白格或＋新建预约，点击预约查看详情'
            }}</span>
          </div>
          <div v-else class="legend">
            <span
              >{{
                dimension === 'instrument' ? lanes.filter((l) => l.instrument).length : lanes.length
              }}
              {{ currentView.unit }}</span
            >
            <span v-if="hasBookingFilter">{{ active.filter(matches).length }} 条匹配预约</span>
            <el-tooltip
              :content="
                days > 1
                  ? '点日期查看小时排期，点预约查看详情'
                  : historyOnly
                    ? '点击预约查看详情'
                    : currentView.hint
              "
            >
              <button class="scheduleHelp" aria-label="排期操作说明">?</button>
            </el-tooltip>
            <el-checkbox
              v-if="hasBookingFilter && dimension === 'instrument'"
              v-model="showAllEquipment"
              >显示全部仪器</el-checkbox
            >
            <el-button-group v-if="days === 1" size="small"
              ><el-button v-if="zoom > 1" @click="zoomBy(1 / zoom)">适应窗口</el-button
              ><el-button :disabled="zoom === 1" aria-label="缩小时间轴" @click="zoomBy(0.5)"
                >−</el-button
              ><el-button :disabled="zoom === 4" aria-label="放大时间轴" @click="zoomBy(2)"
                >＋</el-button
              ></el-button-group
            ><span class="key">暂停预约</span
            ><span class="currentKey" v-if="days === 1 && from.isSame(now, 'day')"
              >当前时间</span
            ></div
          >
        </template>
      </div>
    </div>
    <template v-if="mode === 'schedule'">
      <div
        v-if="selection && selection.moved"
        class="dragInfo"
        :class="{ invalid: !!selectionError }"
        :style="{
          left: Math.min(selection.x + 12, screenWidth - 300) + 'px',
          top: Math.max(8, selection.y - 55) + 'px'
        }"
        >{{ selection.instrument.code }} · {{ selectionText }} {{ selectionError }}</div
      >
      <el-alert
        v-if="loadFailed"
        type="error"
        title="排期加载失败，请刷新后再操作"
        :closable="false"
      />
      <div v-show="!loadFailed" ref="calendar" class="calendar" v-loading="loading">
        <template v-if="matrixMode">
          <div v-if="!matrix.rows.length || !matrix.columns.length" class="matrixEmpty">
            <el-empty
              :description="
                matrixHas('project') && !matrix.records.length
                  ? '选择项目号后，可直接安排首条预约'
                  : '当前范围没有匹配记录，可调整筛选条件'
              "
            />
          </div>
          <section v-for="(columns, index) in matrixPages" v-else :key="index" class="matrixPage">
            <table class="crossTable">
              <thead
                ><tr
                  ><th>{{ axisLabel(dimension) }} / {{ axisLabel(horizontal) }}</th>
                  <th v-for="col in columns" :key="col.id"
                    >{{ col.label }}<small>{{ summary(col) }}</small></th
                  >
                </tr></thead
              >
              <tbody
                ><tr v-for="row in matrix.rows" :key="row.id">
                  <th
                    >{{ row.label }}<small>{{ summary(row) }}</small></th
                  >
                  <td
                    v-for="col in columns"
                    :key="col.id"
                    @click.self="
                      !historyOnly &&
                      writeAllowed &&
                      !row.disabled &&
                      !col.disabled &&
                      createCross(row, col)
                    "
                  >
                    <button
                      v-for="record in matrix.cells.get(row.id + '|' + col.id)"
                      :key="record.id"
                      class="crossRecord"
                      :style="{ '--booking-hue': bookingHue(record) }"
                      @contextmenu.prevent.stop="openMenu($event, record)"
                      @click="edit(record)"
                    >
                      <b>{{ matrixTime(record) }}</b>
                      <span>{{ matrixDetail(record) }}</span>
                    </button>
                    <button
                      v-if="!historyOnly && writeAllowed && !row.disabled && !col.disabled"
                      class="addCross"
                      :class="{ emptyCell: !matrix.cells.has(row.id + '|' + col.id) }"
                      :aria-label="'预约 ' + row.label + ' ' + col.label"
                      @click="createCross(row, col)"
                      >＋</button
                    >
                  </td>
                </tr></tbody
              >
            </table>
          </section>
        </template>
        <template v-else-if="days > 1">
          <section
            v-for="block in dateBlocks"
            :key="block.start.valueOf()"
            class="dateBlock"
            :style="{ '--day-count': block.dates.length }"
          >
            <div class="dayGrid blockHeader">
              <strong>{{ currentView.heading }}</strong>
              <button v-for="date in block.dates" :key="date.valueOf()" @click="inspectDay(date)">
                {{ date.format('M月D日') }}
              </button>
            </div>
            <div
              v-for="lane in block.lanes"
              :key="lane.key"
              class="dayGrid blockRow"
              :class="{ highlighted: lane.highlighted }"
            >
              <div class="lane-title" :style="{ gridRow: '1 / span ' + lane.depth }"
                ><strong>{{ lane.label }}</strong>
                <small v-if="lane.instrument">{{
                  lane.instrument.enabled
                    ? lane.instrument.location
                    : lane.instrument.state || '已停用'
                }}</small>
              </div>
              <button
                v-for="(date, i) in block.dates"
                :key="date.valueOf()"
                class="dayCell"
                :style="{ gridColumn: i + 2, gridRow: '1 / span ' + lane.depth }"
                :disabled="!lane.instrument?.enabled || !writeAllowed || date.isBefore(now, 'day')"
                :aria-label="lane.label + ' ' + date.format('M月D日') + ' 新建预约'"
                @click="newOnDay(lane.instrument, date)"
              >
                <span v-if="lane.instrument?.enabled && writeAllowed && !date.isBefore(now, 'day')"
                  >＋ 预约</span
                >
              </button>
              <button
                v-for="entry in lane.entries"
                :key="entry.record.id"
                class="dayBooking"
                :class="{
                  muted: !matches(entry.record),
                  maintenance: entry.record.purpose === 'maintenance'
                }"
                :style="{ ...entry.style, gridRow: entry.level, gridColumn: entry.column }"
                :title="bookingLabel(entry.record)"
                @contextmenu.prevent.stop="openMenu($event, entry.record)"
                @click="edit(entry.record)"
              >
                <b>{{ shortLabel(entry.record, lane.key) }}</b>
                <span>{{ entry.time }}</span>
              </button>
            </div>
          </section>
        </template>
        <div
          v-else
          class="grid"
          :style="{
            '--columns': 24,
            width: 'calc(' + zoom * 100 + '% - ' + (zoom - 1) * 248 + 'px)'
          }"
        >
          <div class="lane head"
            ><div class="lane-title">{{ currentView.heading }}</div>
            <div class="axis hourly">
              <button
                v-for="tick in ticks"
                :key="tick.text"
                :class="{ today: tick.today }"
                disabled
                :title="tick.text"
                >{{ tick.date.format(zoom === 1 ? 'HH' : 'HH:mm') }}</button
              >
            </div>
          </div>
          <div
            v-for="lane in lanes"
            :key="lane.key"
            class="lane"
            :class="{
              highlighted: lane.highlighted,
              personLane: lane.key === 'selectedOperator',
              pinned: lane.key === 'selectedOperator' && lane.lineCount <= 2
            }"
          >
            <div class="lane-title resource-title"
              ><strong :title="lane.label">{{ lane.label }}</strong
              ><small v-if="lane.instrument" :title="lane.instrument.location">{{
                lane.instrument.enabled
                  ? lane.instrument.location
                  : lane.instrument.state || '已停用'
              }}</small>

              <small v-else
                >{{ lane.rows.filter((b) => matches(b.record)).length }} 条匹配预约</small
              >
            </div>
            <div
              class="track"
              :class="{
                blocked: lane.instrument && !lane.instrument.enabled,
                readOnly: historyOnly || !lane.instrument || !writeAllowed
              }"
              :style="{ minHeight: Math.max(1, lane.lineCount) * trackHeight + 'px' }"
              @pointerdown="beginSelection($event, lane.instrument)"
              @pointermove="moveSelection"
              @pointerup="finishSelection"
              @pointercancel="selection = undefined"
              :data-instrument="lane.instrument?.id"
            >
              <div
                v-if="currentPercent > 0"
                class="elapsed"
                :style="{ width: Math.min(currentPercent, 100) + '%' }"
                @pointerdown.stop
              ></div>
              <div
                v-if="currentPercent >= 0 && currentPercent < 100"
                class="now"
                :style="{ left: currentPercent + '%' }"
              ></div>
              <div
                v-if="selection?.instrument.id === lane.instrument?.id && selection"
                class="preview"
                :class="{ invalid: !!selectionError }"
                :style="previewStyle"
                >{{ selectionText }}</div
              >
              <el-tooltip
                v-for="bar in lane.rows"
                :key="bar.record.id"
                :show-after="150"
                placement="top"
              >
                <template #content
                  >{{ bookingLabel(bar.record) }}<br />{{ pretty(bar.record.starts_at) }} —
                  {{ pretty(effectiveEnd(bar.record)) }} · {{ status(bar.record) }}<br />{{
                    bar.record.clinical_number
                  }}
                  {{ bar.record.notes }}</template
                >
                <button
                  class="slot"
                  :class="{
                    downtime: bar.record.purpose === 'maintenance',
                    muted: !matches(bar.record)
                  }"
                  :style="{
                    ...bar.style,
                    top: bar.line * trackHeight + 6 + 'px'
                  }"
                  @pointerdown.stop="beginSelection($event, lane.instrument, bar.record)"
                  @contextmenu.prevent.stop="openMenu($event, bar.record)"
                  @click.stop="openBar($event, bar.record)"
                >
                  <span
                    v-if="
                      lane.instrument &&
                      canEdit(bar.record) &&
                      status(bar.record) === '已预约' &&
                      dayjs(bar.record.starts_at).valueOf() >= from.valueOf()
                    "
                    class="grip left"
                    data-edge="start"
                  ></span>
                  <span
                    v-if="
                      lane.instrument &&
                      canEdit(bar.record) &&
                      dayjs(bar.record.ends_at).valueOf() <= to.valueOf()
                    "
                    class="grip right"
                    data-edge="end"
                  ></span>
                  <strong>{{ shortLabel(bar.record, lane.key) }}</strong
                  ><small
                    >{{ dayjs(bar.record.starts_at).format('HH:mm') }} –
                    {{ dayjs(effectiveEnd(bar.record)).format('HH:mm') }}</small
                  >
                </button></el-tooltip
              ></div
            >
          </div> </div
        ><el-empty
          v-if="!matrixMode && !lanes.length && !loading"
          :description="
            !instruments.length
              ? '请先在仪器管理中新增仪器'
              : hasBookingFilter
                ? '该日期没有符合筛选条件的预约'
                : '当前范围没有匹配记录'
          "
        />
      </div>
    </template>

    <template v-if="mode === 'bookings'">
      <el-tabs v-model="tab">
        <el-tab-pane label="全部预约" name="all" />
        <el-tab-pane label="我的预约" name="mine" />
      </el-tabs>
      <el-table empty-text="当前日期和筛选条件下没有预约" :data="listed" v-loading="loading">
        <el-table-column label="项目 / 用途" min-width="180"
          ><template #default="{ row }">{{
            row.project_no || dictLabel(purposes, row.purpose)
          }}</template></el-table-column
        >
        <el-table-column label="仪器" min-width="140"
          ><template #default="{ row }">{{
            instruments.find((i) => i.id === row.instrument_id)?.code
          }}</template></el-table-column
        ><el-table-column prop="clinical_number" label="临床方案编号" min-width="140" />
        <el-table-column prop="operator_names" label="实验员" min-width="120" />
        <el-table-column prop="starts_at" sortable label="开始" min-width="150"
          ><template #default="{ row }">{{ pretty(row.starts_at) }}</template></el-table-column
        >
        <el-table-column label="结束" min-width="150"
          ><template #default="{ row }">{{ pretty(effectiveEnd(row)) }}</template></el-table-column
        >
        <el-table-column label="状态" width="110"
          ><template #default="{ row }">{{ status(row) }}</template></el-table-column
        >
        <el-table-column fixed="right" label="操作" width="154">
          <template #default="{ row }">
            <el-button link type="primary" @click="edit(row)">{{
              canEdit(row) ? '编辑预约' : '查看详情'
            }}</el-button>
            <el-button v-if="canDeleteBooking(row)" link type="danger" @click="deleteSlot(row)"
              >删除</el-button
            >
          </template></el-table-column
        >
      </el-table>
    </template>

    <el-table v-if="mode === 'statistics'" :data="statistics" v-loading="loading">
      <el-table-column prop="name" label="仪器" />

      <el-table-column sortable prop="booked" label="计划占用（小时）" />
      <el-table-column sortable prop="downtime" label="暂停预约（小时）" />
      <el-table-column prop="free" label="剩余（小时）" />
      <el-table-column prop="rateValue" sortable label="计划占用率" min-width="165"
        ><template #default="{ row }"
          ><el-progress
            v-if="row.rateValue !== null"
            :percentage="row.rateValue"
            :stroke-width="8"
          /><span v-else>—</span></template
        ></el-table-column
      >
    </el-table>

    <template v-if="mode === 'instruments'">
      <div class="toolbar hint">
        <el-button v-hasPermi="['reagent:instrument-booking:maintain']" @click="openDowntime()"
          >设置暂停时段</el-button
        >
      </div>
      <el-table :data="stops">
        <el-table-column label="仪器"
          ><template #default="{ row }">{{
            instruments.find((i) => i.id === row.instrument_id)?.code
          }}</template></el-table-column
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
              v-if="status(row) === '时段内'"
              v-hasPermi="['reagent:instrument-booking:maintain']"
              link
              type="primary"
              @click="cancelDowntime(row)"
              >解除暂停</el-button
            >
            <el-button
              v-if="status(row) === '已预约'"
              v-hasPermi="['reagent:instrument-booking:maintain']"
              type="danger"
              link
              @click="deleteSlot(row)"
              >删除</el-button
            >
          </template></el-table-column
        >
      </el-table>
      <el-dialog v-model="downtimeOpen" title="设置暂停时段" width="550px">
        <el-form label-width="100px">
          <el-form-item label="仪器" required
            ><el-select v-model="downtime.instrumentId" filterable
              ><el-option
                v-for="item in instruments.filter((i) => i.state !== '已删除')"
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
    <Teleport to="body">
      <div
        v-if="menu"
        ref="menuPanel"
        class="bookingMenu"
        :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
        @pointerdown.stop
        @contextmenu.prevent
        @keydown.esc="closeMenu"
        @focusout="leaveMenu"
      >
        <button @click="menuEdit">{{ canEdit(menu.row) ? '编辑预约' : '查看详情' }}</button>
        <button
          v-if="canDeleteBooking(menu.row)"
          class="bookingAction"
          @click="deleteSlot(menu.row)"
          >删除预约</button
        >
        <button v-if="canEdit(menu.row)" class="bookingAction" @click="menuChange">
          {{ status(menu.row) === '时段内' ? '提前释放' : '取消预约' }}
        </button>
      </div>
    </Teleport>
    <el-drawer
      v-model="bookingOpen"
      size="min(630px, 98vw)"
      class="bookingDrawer"
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
      destroy-on-close
    >
      <template #header>
        <div class="bookingTitle"
          ><strong>{{ original ? (readOnly ? '预约详情' : '调整预约') : '新建预约' }}</strong>
          <el-tag v-if="original" size="small" effect="plain">{{ status(original) }}</el-tag>
        </div>
      </template>
      <el-form
        class="bookingForm"
        :model="form"
        label-position="top"
        :disabled="readOnly || saving"
        @submit.prevent
      >
        <div v-if="original" class="originalTime">
          {{ bookingLabel(original) }}　{{ pretty(original.starts_at) }} —
          {{ pretty(original.ends_at) }}
          <span v-if="original.released_at"> · {{ pretty(original.released_at) }} 已释放</span>
        </div>
        <div class="formPair resourcePair">
          <el-form-item label="仪器" required>
            <el-select
              v-model="form.instrumentId"
              placeholder="输入仪器编号或名称"
              @change="selectInstrument"
              :disabled="inProgress"
              filterable
              ><el-option
                v-for="item in instruments.filter(
                  (i) => i.state !== '已删除' || i.id === original?.instrument_id
                )"
                :key="item.id"
                :label="item.code + ' · ' + item.name"
                :value="item.id"
                :disabled="!item.enabled"
            /></el-select>
          </el-form-item>
          <el-form-item label="用途" required>
            <el-select v-model="form.purpose" @change="changePurpose"
              ><el-option v-for="option in purposes" :key="option.value" v-bind="option"
            /></el-select>
          </el-form-item>
        </div>
        <div class="formPair">
          <el-form-item label="开始时间" required>
            <el-date-picker
              :model-value="form.startsAt"
              style="width: 100%"
              @update:model-value="moveStart"
              :disabled-date="pastDate"
              :disabled="inProgress"
              :clearable="false"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
            />
          </el-form-item>
          <el-form-item label="结束时间" required>
            <el-date-picker
              v-model="form.endsAt"
              style="width: 100%"
              :disabled-date="invalidEndDate"
              :clearable="false"
              type="datetime"
              format="YYYY-MM-DD HH:mm"
              value-format="YYYY-MM-DDTHH:mm:00"
            />
          </el-form-item>
        </div>
        <div class="durationLine">
          <div v-if="!readOnly" class="quickTimes">
            <el-button
              v-for="n in [30, 60, 120, 240]"
              :key="n"
              size="small"
              :type="duration === n ? 'primary' : 'default'"
              :disabled="inProgress && n < dayjs(original?.ends_at).diff(form.startsAt, 'minute')"
              @click="setDuration(n)"
              >{{ n === 30 ? '30 分钟' : n / 60 + ' 小时' }}</el-button
            >
          </div>
          <span
            >{{ crossDay ? '跨天 · ' : '' }}共 <b>{{ durationText }}</b></span
          >
        </div>
        <div v-if="conflict" role="alert" class="notice danger">
          <span>{{ conflict }}</span>
          <el-button
            v-if="blockingRecord && !inProgress && duration > 0"
            link
            type="primary"
            @click="moveStart(afterBooking(blockingRecord))"
            >改为 {{ pretty(afterBooking(blockingRecord)) }} 开始</el-button
          >
        </div>
        <div v-else-if="!readOnly && instrumentAgenda.length" class="agenda">
          <span>{{ dayjs(form.startsAt).format('M月D日') }} 已占用</span>
          <span v-for="row in instrumentAgenda" :key="row.id">{{ agendaTime(row) }}</span>
        </div>
        <el-form-item label="实验员" required>
          <el-select v-model="form.operatorIds" multiple filterable placeholder="选择实验员，可多选"
            ><el-option
              v-for="user in users"
              :key="user.id"
              :label="user.nickname"
              :value="user.id"
          /></el-select>
        </el-form-item>

        <div v-if="!readOnly && !conflict && personOverlap" class="notice warning">
          实验员另有预约 · {{ bookingLabel(personOverlap) }}（{{
            agendaTime(personOverlap)
          }}），可继续提交
        </div>
        <div v-if="form.purpose === 'project' || form.itemId || form.clinicalId" class="formPair">
          <el-form-item label="项目号" :required="form.purpose === 'project'">
            <el-select
              v-model="form.itemId"
              placeholder="输入项目号搜索"
              @focus="searchItems()"
              remote
              filterable
              clearable
              :remote-method="searchItems"
              @change="changeItem"
            >
              <el-option
                v-for="item in items"
                :key="item.id"
                :label="item.baseId"
                :value="item.id"
              />
            </el-select>
          </el-form-item>

          <el-form-item label="临床方案编号">
            <el-select
              v-model="form.clinicalId"
              placeholder="可按方案编号或名称反查项目"
              @focus="searchClinical()"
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
        </div>
        <el-form-item label="备注"
          ><el-input
            v-model="form.notes"
            type="textarea"
            :rows="2"
            placeholder="选填，可记录清场、交接等安排"
            maxlength="500"
            show-word-limit
        /></el-form-item>
      </el-form>
      <template #footer>
        <div class="bookingActions">
          <el-button
            v-if="original && !readOnly && inProgress"
            type="warning"
            plain
            :disabled="saving"
            @click="change('release')"
            >提前结束并释放</el-button
          >
          <el-button
            v-if="original && !readOnly && !inProgress"
            type="danger"
            link
            :disabled="saving"
            @click="change('cancel')"
            >取消预约</el-button
          >
          <el-button
            v-if="original && canDeleteBooking(original)"
            type="danger"
            link
            :disabled="saving"
            @click="deleteSlot(original)"
            >删除预约</el-button
          >
          <span class="actionSpacer"></span>
          <el-button :disabled="saving" @click="bookingOpen = false">{{
            readOnly ? '关闭' : '返回'
          }}</el-button>
          <el-button
            v-if="!readOnly"
            v-hasPermi="['reagent:instrument-booking:write']"
            type="primary"
            :loading="saving"
            :disabled="!!conflict"
            @click="save"
            >{{ original ? '保存调整' : '确认预约' }}</el-button
          >
        </div>
      </template>
    </el-drawer>
  </ContentWrap>
</template>

<script setup lang="ts">
import { useExcelExport } from './excel'
import { checkPermi } from '@/utils/permission'
import dayjs from 'dayjs'
import request from '@/config/axios'
import {
  getClinicalOptions,
  getItemOptions,
  type ReagentClinicalOptionVO,
  type ReagentItemOptionVO
} from '@/api/reagent/basicData'
import { getSimpleUserList, type UserSimpleRespVO } from '@/api/system/user'
import { useUserStore } from '@/store/modules/user'
import { getStringDictOptions } from '@/utils/dict'

const props = defineProps<{ mode: 'schedule' | 'bookings' | 'instruments' | 'statistics' }>()
interface Instrument {
  id: number
  code: string
  name: string
  category: string
  location?: string
  model?: string
  state?: string
  limit_date?: string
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

  creator_id: number
  operator_ids: string
  operator_names: string
  starts_at?: string
  ends_at?: string
  released_at?: string
  cancelled: boolean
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

  operatorIds: number[]
  startsAt?: string
  endsAt?: string
  notes?: string
}

const api = '/reagent/instrument-booking'
const message = useMessage()
const me = useUserStore().getUser.id
const day = ref(dayjs().format('YYYY-MM-DD'))
const lastDay = ref<string | null>(
  props.mode === 'schedule' ? null : dayjs().add(6, 'day').format('YYYY-MM-DD')
)
const previousRange = ref<{ start: string; end: string }>()
const boardWidth = ref(1000)
let observer: ResizeObserver | undefined

const instrumentFilter = ref('')
const category = ref('')
const projectFilter = ref('')
const selectedProject = ref<ReagentItemOptionVO>()
let projectSearchId = 0
async function suggestProjects(keyword: string, done: (values: any[]) => void) {
  const id = ++projectSearchId
  if (!keyword.trim() || !writeAllowed) return done([])
  try {
    const options = await getItemOptions({ keyword: keyword.trim() })
    if (id === projectSearchId) done(options.map((item) => ({ ...item, value: item.baseId })))
  } catch {
    if (id === projectSearchId) done([])
  }
}
function chooseProject(item: Record<string, any>) {
  selectedProject.value = item as ReagentItemOptionVO
  projectFilter.value = item.baseId
}

const operatorFilter = ref<number>()
const resources = [
  { key: 'instrument', label: '仪器' },
  { key: 'project', label: '项目' },
  { key: 'operator', label: '人员' }
]
const dimension = ref('instrument')
const horizontal = ref('time')
const matrixMode = computed(() => horizontal.value !== 'time')
const matrixHas = (axis: string) => dimension.value === axis || horizontal.value === axis
const axisLabel = (axis: string) => resources.find((a) => a.key === axis)?.label
function changeAxis() {
  if (dimension.value === horizontal.value) horizontal.value = 'time'
}
function swapAxes() {
  const row = dimension.value
  dimension.value = horizontal.value
  horizontal.value = row
}
watch([dimension, horizontal], () => {
  selection.value = undefined
  if (calendar.value) calendar.value.scrollTo(0, 0)
})

const scheduleViews = [
  {
    key: 'instrument',
    label: '仪器排期',
    heading: '仪器 / 位置',
    unit: '台仪器',
    hint: '拖选空白时段预约，拖动预约可换机或改期'
  },
  {
    key: 'project',
    label: '项目排期',
    heading: '项目号',
    unit: '个项目分组',
    hint: '查看同一项目安排的仪器和实验员'
  },
  {
    key: 'operator',
    label: '人员排期',
    heading: '实验员',
    unit: '名实验员',
    hint: '查看实验员的项目和仪器安排'
  }
]
const currentView = computed(
  () => scheduleViews.find((view) => view.key === dimension.value) || scheduleViews[0]
)

const tab = ref('all')
const statusFilter = ref('')
const loading = ref(false)
const saving = ref(false)
const bookingOpen = ref(false)
const downtimeOpen = ref(false)
const downtime = ref<{ instrumentId?: number; startsAt?: string; endsAt?: string; notes?: string }>(
  {}
)

const now = ref(dayjs())
let clockTimer: ReturnType<typeof setInterval> | undefined
const instruments = ref<Instrument[]>([])
const bookings = ref<Booking[]>([])
const users = ref<UserSimpleRespVO[]>([])
const clinicals = ref<ReagentClinicalOptionVO[]>([])
const items = ref<ReagentItemOptionVO[]>([])
const original = ref<Booking>()
const form = ref<BookingForm>({ purpose: 'project', operatorIds: [me] })
const categories = computed(() => getStringDictOptions('reagent_instrument_category'))
const purposes = computed(() => getStringDictOptions('reagent_instrument_purpose'))

const from = computed(() => dayjs(day.value).startOf('day'))
const to = computed(() =>
  dayjs(lastDay.value || day.value)
    .startOf('day')
    .add(1, 'day')
)
const historyOnly = computed(() => !to.value.isAfter(now.value))
const days = computed(() => to.value.diff(from.value, 'day'))
function outsideRange(date: Date) {
  return (
    dayjs(date).isBefore(from.value, 'day') ||
    !dayjs(date).isBefore(from.value.add(93, 'day'), 'day')
  )
}
function startChanged() {
  if (lastDay.value && !dayjs(lastDay.value).isAfter(from.value, 'day')) lastDay.value = null
  if (days.value > 93) lastDay.value = null
  previousRange.value = undefined
  void changeRange()
}
function endChanged() {
  if (lastDay.value === day.value) lastDay.value = null
  previousRange.value = undefined
  void changeRange()
}
function inspectDay(date: dayjs.Dayjs) {
  if (lastDay.value) previousRange.value = { start: day.value, end: lastDay.value }
  day.value = date.format('YYYY-MM-DD')
  lastDay.value = null
  void changeRange()
}
function restoreRange() {
  if (!previousRange.value) return
  day.value = previousRange.value.start
  lastDay.value = previousRange.value.end
  previousRange.value = undefined
  void changeRange()
}
function revealDate(value: string) {
  const date = dayjs(value)
  if (date.isBefore(from.value) || !date.isBefore(to.value)) {
    day.value = date.format('YYYY-MM-DD')
    lastDay.value = null
    previousRange.value = undefined
  }
}
const timestamp = (value: dayjs.Dayjs) => value.format('YYYY-MM-DDTHH:mm:ss')
const pretty = (value?: string) => (value ? dayjs(value).format('MM-DD HH:mm') : '—')
const names = (row: Booking) => row.operator_ids.split(',').filter(Boolean).map(Number)
const dictLabel = (options: { value: string; label: string }[], value: string) =>
  options.find((option) => option.value === value)?.label || value
const bookingLabel = (row: Booking) =>
  [
    row.project_no ||
      (row.purpose === 'maintenance' ? '暂停预约' : dictLabel(purposes.value, row.purpose)),
    row.operator_names,
    instruments.value.find((instrument) => instrument.id === row.instrument_id)?.code
  ]
    .filter(Boolean)
    .join(' · ')
const filteredInstruments = computed(() =>
  instruments.value.filter(
    (i) =>
      [i.code, i.name, i.location]
        .join(' ')
        .toLowerCase()
        .includes(instrumentFilter.value.trim().toLowerCase()) &&
      (!category.value || i.category === category.value)
  )
)
const visibleBookings = computed(() =>
  bookings.value.filter((row) =>
    row.instrument_id ? filteredInstruments.value.some((i) => i.id === row.instrument_id) : false
  )
)

const matches = (row: Booking) => {
  const keyword = projectFilter.value.trim().toLowerCase()
  if (
    selectedProject.value &&
    selectedProject.value.baseId === projectFilter.value &&
    row.item_id !== selectedProject.value.id
  )
    return false
  return (
    (!keyword ||
      [row.project_no, row.clinical_number].some((value) =>
        value?.toLowerCase().includes(keyword)
      )) &&
    (!operatorFilter.value || names(row).includes(operatorFilter.value))
  )
}
const showAllEquipment = ref(false)
watch([projectFilter, operatorFilter], () => {
  showAllEquipment.value = false
})
const hasBookingFilter = computed(() => Boolean(projectFilter.value.trim() || operatorFilter.value))
const listed = computed(() =>
  visibleBookings.value
    .filter((row) => row.purpose !== 'maintenance' && matches(row))
    .filter((row) => !statusFilter.value || status(row) === statusFilter.value)
    .filter((row) => tab.value === 'all' || row.creator_id === me || names(row).includes(me))
)
const effectiveEnd = (row: Booking) => row.released_at || row.ends_at
const status = (row: Booking) => {
  if (row.cancelled) return '已取消'

  if (row.released_at) return '已提前释放'
  if (!now.value.isBefore(row.ends_at)) return '已结束'
  return now.value.isBefore(row.starts_at) ? '已预约' : '时段内'
}
const canEdit = (row: Booking) =>
  !historyOnly.value &&
  writeAllowed &&
  row.purpose !== 'maintenance' &&
  ['已预约', '时段内'].includes(status(row)) &&
  (row.creator_id === me || names(row).includes(me))
const active = computed(() =>
  visibleBookings.value.filter(
    (b) => b.starts_at && dayjs(effectiveEnd(b)).isAfter(from.value) && !b.cancelled
  )
)
const readOnly = computed(() => !!original.value && !canEdit(original.value))
const crossDay = computed(
  () =>
    !!form.value.startsAt &&
    !!form.value.endsAt &&
    !dayjs(form.value.startsAt).isSame(form.value.endsAt, 'day')
)
const extraBookings = ref<Booking[]>([])
const drawerRecords = computed(() =>
  [...bookings.value, ...extraBookings.value].filter((b) => !b.cancelled && b.id !== form.value.id)
)
const instrumentAgenda = computed(() => {
  const start = dayjs(form.value.startsAt).startOf('day')
  return drawerRecords.value
    .filter(
      (b) =>
        b.instrument_id === form.value.instrumentId &&
        dayjs(b.starts_at).isBefore(start.add(1, 'day')) &&
        dayjs(effectiveEnd(b)).isAfter(start)
    )
    .sort((a, b) => dayjs(a.starts_at).diff(b.starts_at))
})
function agendaTime(row: Booking) {
  const format = (value?: string) =>
    dayjs(value).format(dayjs(value).isSame(form.value.startsAt, 'day') ? 'HH:mm' : 'MM-DD HH:mm')
  return format(row.starts_at) + '–' + format(effectiveEnd(row))
}
function overlapsForm(b: Booking) {
  return (
    !!form.value.startsAt &&
    !!form.value.endsAt &&
    dayjs(b.starts_at).isBefore(form.value.endsAt) &&
    dayjs(effectiveEnd(b)).isAfter(form.value.startsAt)
  )
}
const personOverlap = computed(() =>
  drawerRecords.value.find(
    (b) =>
      b.instrument_id !== form.value.instrumentId &&
      overlapsForm(b) &&
      names(b).some((id) => form.value.operatorIds.includes(id))
  )
)
const blockingRecord = computed(() =>
  drawerRecords.value.find((b) => b.instrument_id === form.value.instrumentId && overlapsForm(b))
)
function afterBooking(row: Booking) {
  return timestamp(dayjs(Math.ceil(dayjs(effectiveEnd(row)).valueOf() / 60000) * 60000))
}
function defaultTimes(date: dayjs.Dayjs, id?: number) {
  const minute = 15 * 60000
  let start = date.startOf('day').hour(9)
  if (start.isBefore(dayjs())) start = dayjs(Math.ceil((Date.now() + 1000) / minute) * minute)
  const occupied = bookings.value
    .filter((b) => id && b.instrument_id === id && !b.cancelled)
    .sort((a, b) => dayjs(a.starts_at).diff(b.starts_at))
  for (const b of occupied) {
    if (!start.add(1, 'hour').isAfter(b.starts_at)) break
    if (start.isBefore(effectiveEnd(b))) start = dayjs(afterBooking(b))
  }
  return { startsAt: timestamp(start), endsAt: timestamp(start.add(1, 'hour')) }
}
let drawerQuery = 0
watch(
  () => [bookingOpen.value, form.value.startsAt, form.value.endsAt],
  async () => {
    const query = ++drawerQuery
    extraBookings.value = []
    if (!bookingOpen.value || !form.value.startsAt || !form.value.endsAt) return
    const start = dayjs(form.value.startsAt).startOf('day')
    const end = dayjs(form.value.endsAt).startOf('day').add(1, 'day')
    if (
      !end.isAfter(start) ||
      end.diff(start, 'day') > 93 ||
      (!start.isBefore(from.value) && !end.isAfter(to.value))
    )
      return
    const records = await request.get<Booking[]>({
      url: api + '/schedule',
      params: { from: timestamp(start), to: timestamp(end) }
    })
    if (query === drawerQuery)
      extraBookings.value = records.filter(
        (row) => !bookings.value.some((existing) => existing.id === row.id)
      )
  }
)
const hours = computed(() => to.value.diff(from.value, 'hour'))
const ticks = computed(() =>
  Array.from({ length: 24 }, (_, i) => {
    const date = from.value.add(i, 'hour')
    return { date, text: date.format('HH:mm'), today: date.isSame(now.value, 'hour') }
  })
)
const trackHeight = 58
function shortLabel(row: Booking, key: string) {
  const project =
    row.project_no ||
    (row.purpose === 'maintenance' ? '暂停预约' : dictLabel(purposes.value, row.purpose))
  const code = instruments.value.find((i) => i.id === row.instrument_id)?.code
  if (key === 'selectedOperator' || dimension.value === 'operator')
    return [project, code].filter(Boolean).join(' · ')

  if (dimension.value === 'project') return [code, row.operator_names].filter(Boolean).join(' · ')
  return [project, row.operator_names].filter(Boolean).join(' · ')
}

const lanes = computed(() => {
  const result = new Map<
    string,
    { key: string; label: string; instrument?: Instrument; records: Booking[] }
  >()
  if (dimension.value === 'instrument') {
    if (operatorFilter.value) {
      const id = operatorFilter.value
      result.set('selectedOperator', {
        key: 'selectedOperator',
        label: users.value.find((u) => u.id === id)?.nickname || String(id),
        records: visibleBookings.value.filter(
          (b) =>
            b.starts_at &&
            !b.cancelled &&
            dayjs(effectiveEnd(b)).isAfter(from.value) &&
            names(b).includes(id)
        )
      })
    }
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
    if (dimension.value !== 'instrument' && !matches(b)) continue
    if (dimension.value === 'instrument' && !result.has(String(b.instrument_id))) continue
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
  const groups = [...result.values()].filter((lane) => {
    if (!hasBookingFilter.value || (showAllEquipment.value && !!lane.instrument)) return true
    if (
      dimension.value === 'operator' &&
      operatorFilter.value &&
      lane.key !== String(operatorFilter.value)
    )
      return false
    return lane.records.some(matches)
  })

  return groups.map((lane) => {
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
        return {
          record,
          line,
          style: {
            left: left + '%',
            width: Math.max(0, right - left) + '%',
            '--booking-hue': bookingHue(record)
          }
        }
      })
    return {
      ...lane,
      rows,
      lineCount: lineEnds.length,
      highlighted:
        Boolean(projectFilter.value.trim() || operatorFilter.value) && lane.records.some(matches)
    }
  })
})
function newOnDay(instrument: Instrument | undefined, date: dayjs.Dayjs) {
  if (date.isBefore(dayjs(), 'day') || !instrument?.enabled || !writeAllowed || loading.value)
    return
  edit()
  Object.assign(form.value, {
    instrumentId: instrument.id,
    category: instrument.category,
    ...defaultTimes(date, instrument.id)
  })
}
const dateBlocks = computed(() => {
  if (days.value <= 1) return []
  const maxColumns = Math.max(1, Math.min(7, Math.floor((boardWidth.value - 174) / 152)))
  const columns = Math.ceil(days.value / Math.ceil(days.value / maxColumns))
  const count = Math.ceil(days.value / columns)
  return Array.from({ length: count }, (_, index) => {
    const start = from.value.add(index * columns, 'day')
    const width = Math.min(columns, days.value - index * columns)
    const end = start.add(width, 'day')
    const dates = Array.from({ length: width }, (_, i) => start.add(i, 'day'))
    const rows = lanes.value.map((lane) => {
      const ends: number[] = []
      const entries = lane.rows.flatMap(({ record, style }) => {
        const begin = dayjs(record.starts_at)
        const finish = dayjs(effectiveEnd(record))
        if (!begin.isBefore(end) || !finish.isAfter(start)) return []
        const left = Math.max(0, begin.startOf('day').diff(start, 'day'))
        const right = Math.min(
          width,
          finish.subtract(1, 'millisecond').startOf('day').diff(start, 'day') + 1
        )
        let line = ends.findIndex((e) => e <= left)
        if (line === -1) line = ends.length
        ends[line] = right
        const label = (d: dayjs.Dayjs) =>
          d.format(begin.isSame(finish, 'day') ? 'HH:mm' : 'M/D HH:mm')
        const time =
          (begin.isBefore(start) ? '← ' : '') +
          label(begin) +
          ' – ' +
          label(finish) +
          (finish.isAfter(end) ? ' →' : '')
        return [
          {
            record,
            time,
            level: line + 1,
            column: left + 2 + ' / ' + (right + 2),
            style: { '--booking-hue': style['--booking-hue'] }
          }
        ]
      })
      return { ...lane, entries, depth: Math.max(1, ends.length) }
    })
    return { start, dates, lanes: rows }
  })
})
interface AxisMember {
  id: string
  label: string
  instrument?: Instrument
  project?: ReagentItemOptionVO
  operator?: number
  disabled?: boolean
  records: Booking[]
}
function axisMembers(axis: string, records: Booking[]) {
  const items = new Map<string, AxisMember>()
  function add(member: Omit<AxisMember, 'records'>, record?: Booking) {
    if (!items.has(member.id)) items.set(member.id, { ...member, records: [] })
    if (record) items.get(member.id)!.records.push(record)
  }
  if (axis === 'instrument') {
    for (const instrument of filteredInstruments.value) {
      add({
        id: 'i' + instrument.id,
        label: instrument.code + ' · ' + instrument.name,
        instrument,
        disabled: !instrument.enabled
      })
    }
    for (const record of records) items.get('i' + record.instrument_id)?.records.push(record)
  } else if (axis === 'project') {
    const project = selectedProject.value
    if (project && project.baseId === projectFilter.value)
      add({ id: 'p' + project.id, label: project.baseId, project })
    for (const record of records) {
      if (!record.item_id) {
        add({ id: 'other', label: '非项目', disabled: true }, record)
        continue
      }
      const item = {
        id: record.item_id,
        baseId: record.project_no || String(record.item_id),
        clinicalId: record.clinical_id,
        clinicalNumber: record.clinical_number
      }
      add({ id: 'p' + item.id, label: item.baseId, project: item }, record)
    }
  } else {
    function person(id: number, record?: Booking) {
      const user = users.value.find((u) => u.id === id)
      add(
        { id: 'u' + id, label: user?.nickname || String(id), operator: id, disabled: !user },
        record
      )
    }
    if (operatorFilter.value) person(operatorFilter.value)
    for (const record of records) {
      for (const id of names(record))
        if (!operatorFilter.value || id === operatorFilter.value) person(id, record)
    }
  }
  return [...items.values()]
}
const matrix = computed(() => {
  const records = active.value
    .filter((b) => b.purpose !== 'maintenance' && matches(b))
    .sort((a, b) => dayjs(a.starts_at).diff(b.starts_at))
  const rows = axisMembers(dimension.value, records)
  const columns = axisMembers(horizontal.value, records)
  const columnIds = new Map<number, string[]>()
  for (const col of columns)
    for (const record of col.records) {
      const ids = columnIds.get(record.id) || []
      ids.push(col.id)
      columnIds.set(record.id, ids)
    }
  const cells = new Map<string, Booking[]>()
  for (const row of rows)
    for (const record of row.records) {
      for (const id of columnIds.get(record.id) || []) {
        const key = row.id + '|' + id
        const group = cells.get(key) || []
        group.push(record)
        cells.set(key, group)
      }
    }
  return { records, rows, columns, cells }
})
const matrixPages = computed(() => {
  const size = Math.max(1, Math.floor((boardWidth.value - 165) / 178))
  const cols = matrix.value.columns
  return Array.from({ length: Math.ceil(cols.length / size) }, (_, i) =>
    cols.slice(i * size, (i + 1) * size)
  )
})
function clippedHours(record: Booking) {
  return (
    Math.max(
      0,
      Math.min(to.value.valueOf(), dayjs(effectiveEnd(record)).valueOf()) -
        Math.max(from.value.valueOf(), dayjs(record.starts_at).valueOf())
    ) / 3600000
  )
}
function machineHours(records: Booking[]) {
  return Number(records.reduce((sum, b) => sum + clippedHours(b), 0).toFixed(2))
}
function summary(member: AxisMember) {
  if (!member.instrument) return machineHours(member.records) + ' 机时'
  if (member.disabled) return '停用'
  const all = active.value.filter((b) => b.instrument_id === member.instrument?.id)
  const available =
    hours.value -
    all.filter((b) => b.purpose === 'maintenance').reduce((s, b) => s + clippedHours(b), 0)
  const booked = all
    .filter((b) => b.purpose !== 'maintenance')
    .reduce((s, b) => s + clippedHours(b), 0)
  return (
    Number(booked.toFixed(2)) +
    ' 机时 · ' +
    (available > 0 ? '总占用 ' + ((100 * booked) / available).toFixed(1) + '%' : '暂停预约')
  )
}
function bookingHue(record: Booking) {
  return (
    ([...(record.project_no || record.purpose)].reduce(
      (hash, char) => (hash * 31 + char.charCodeAt(0)) % 360,
      0
    ) *
      137) %
    360
  )
}
function matrixTime(record: Booking) {
  const start = dayjs(record.starts_at)
  const end = dayjs(effectiveEnd(record))
  return (
    start.format(days.value === 1 && start.isSame(from.value, 'day') ? 'HH:mm' : 'M/D HH:mm') +
    ' – ' +
    end.format(start.isSame(end, 'day') ? 'HH:mm' : 'M/D HH:mm')
  )
}
function matrixDetail(record: Booking) {
  if (!matrixHas('operator')) return record.operator_names
  if (!matrixHas('instrument'))
    return instruments.value.find((i) => i.id === record.instrument_id)?.code
  return record.project_no || dictLabel(purposes.value, record.purpose)
}
function createCross(row: AxisMember, col: AxisMember) {
  if (historyOnly.value) return
  edit()
  const instrument = row.instrument || col.instrument
  const project = row.project || col.project
  const operator = row.operator || col.operator
  if (instrument) {
    form.value.instrumentId = instrument.id
    selectInstrument(instrument.id)
    Object.assign(form.value, defaultTimes(from.value, instrument.id))
  }
  if (operator) form.value.operatorIds = [operator]
  if (project) {
    items.value = [project]
    form.value.itemId = project.id
    changeItem(project.id)
  }
}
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
      code: i.code,
      deviceName: i.name,
      name: i.code + ' · ' + i.name,

      booked: Number(booked.toFixed(2)),
      downtime: Number(downtimeHours.toFixed(2)),
      free: i.enabled ? Math.max(0, available - booked).toFixed(2) : '—',
      rateValue:
        i.enabled && available > 0
          ? Math.min(100, Number(((booked / available) * 100).toFixed(1)))
          : null
    }
  })
)

const loadFailed = ref(false)
let requestId = 0
async function load() {
  closeMenu()
  const id = ++requestId
  loading.value = true
  try {
    const [equipment, records] = await Promise.all([
      request.get<Instrument[]>({ url: api + '/instruments', params: { history: true } }),
      request.get<Booking[]>({
        url: api + '/schedule',
        params: { from: timestamp(from.value), to: timestamp(to.value) }
      })
    ])
    if (id !== requestId) return
    const idsInRange = new Set(records.map((row) => row.instrument_id))
    instruments.value = equipment.filter((i) => i.state !== '已删除' || idsInRange.has(i.id))
    bookings.value = records
    loadFailed.value = false
  } catch (error) {
    if (id !== requestId) return
    bookings.value = []
    instruments.value = []
    loadFailed.value = true
    console.error(error)
  } finally {
    if (id === requestId) loading.value = false
  }
}
let clinicalQuery = 0
let itemQuery = 0
async function searchClinical(keyword = '') {
  const seq = ++clinicalQuery
  const options = await getClinicalOptions(keyword)
  if (seq === clinicalQuery) {
    const selected = clinicals.value.find((item) => item.id === form.value.clinicalId)
    clinicals.value =
      selected && !options.some((item) => item.id === selected.id)
        ? [selected, ...options]
        : options
  }
}
async function searchItems(keyword = '') {
  const seq = ++itemQuery
  const options = await getItemOptions({
    keyword,
    clinicalId: form.value.itemId ? undefined : form.value.clinicalId
  })
  if (seq === itemQuery) {
    const selected = items.value.find((item) => item.id === form.value.itemId)
    items.value =
      selected && !options.some((item) => item.id === selected.id)
        ? [selected, ...options]
        : options
  }
}
async function changeClinical() {
  form.value.itemId = undefined
  items.value = []
  await searchItems()
}
function changePurpose(value: string) {
  if (value === 'project') return
  itemQuery++
  clinicalQuery++
  form.value.itemId = undefined
  form.value.clinicalId = undefined
  items.value = []
  clinicals.value = []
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

function edit(row?: Booking) {
  clinicalQuery++
  itemQuery++

  original.value = row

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

        operatorIds: names(row),
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        notes: row.notes
      }
    : { purpose: 'project', operatorIds: [operatorFilter.value ?? me] }
  if (!row) {
    const project = selectedProject.value
    if (project && project.baseId === projectFilter.value) {
      items.value = [project]
      form.value.itemId = project.id
      changeItem(project.id)
    }
    const one = filteredInstruments.value.filter((i) => i.enabled)
    if (one.length === 1) form.value.instrumentId = one[0].id
    Object.assign(form.value, defaultTimes(from.value, form.value.instrumentId))
  }
  bookingOpen.value = true
}

const { exporting, exportExcel } = useExcelExport()
const stops = computed(() =>
  visibleBookings.value.filter((b) => b.purpose === 'maintenance' && !b.cancelled)
)
function exportBookings() {
  const devices = new Map(instruments.value.map((i) => [i.id, i]))
  if (props.mode === 'statistics') {
    return exportExcel({
      title: '仪器使用统计',
      columns: [
        '仪器编号',
        '仪器名称',
        '统计开始日',
        '统计结束日',
        '计划占用（小时）',
        '暂停预约（小时）',
        '剩余（小时）',
        '计划占用率'
      ],
      rows: statistics.value.map((r) => [
        r.code,
        r.deviceName,
        day.value,
        lastDay.value || day.value,
        r.booked,
        r.downtime,
        r.free === '—' ? null : Number(r.free),
        r.rateValue === null ? null : r.rateValue / 100
      ])
    })
  }
  if (props.mode === 'instruments')
    return exportExcel({
      title: '暂停预约',
      columns: ['仪器编号', '仪器名称', '开始时间', '结束时间', '原因', '状态'],
      rows: stops.value.map((r) => {
        const d = devices.get(r.instrument_id!)
        return [d?.code, d?.name, r.starts_at, effectiveEnd(r), r.notes, status(r)]
      })
    })
  return exportExcel({
    title: tab.value === 'mine' ? '我的预约' : '仪器预约',
    columns: [
      '仪器编号',
      '仪器名称',
      '项目号',
      '临床方案编号',
      '用途',
      '实验员',
      '计划开始',
      '计划结束',
      '提前释放',
      '状态',
      '备注'
    ],
    rows: listed.value.map((r) => {
      const d = devices.get(r.instrument_id!)
      return [
        d?.code,
        d?.name,
        r.project_no,
        r.clinical_number,
        dictLabel(purposes.value, r.purpose),
        r.operator_names,
        r.starts_at,
        r.ends_at,
        r.released_at,
        status(r),
        r.notes
      ]
    })
  })
}
const writeAllowed = checkPermi(['reagent:instrument-booking:write'])
const calendar = ref<HTMLElement>()

const zoom = ref(1)
function zoomBy(factor: number) {
  const el = calendar.value
  if (!el) return
  const center = (el.clientWidth - 248) / 2
  const fraction = (el.scrollLeft + center) / (2 * center * zoom.value)
  zoom.value = Math.min(4, Math.max(1, zoom.value * factor))
  nextTick(() => {
    el.scrollLeft = fraction * 2 * center * zoom.value - center
  })
}
function pastDate(date: Date) {
  return dayjs(date).isBefore(now.value, 'day')
}
function invalidEndDate(date: Date) {
  const earliest = inProgress.value ? original.value?.ends_at : form.value.startsAt
  return pastDate(date) || Boolean(earliest && dayjs(date).isBefore(earliest, 'day'))
}
async function changeRange() {
  selection.value = undefined
  if (calendar.value) calendar.value.scrollTop = 0
  zoom.value = 1
  await load()
  focusTime()
}
const currentPercent = computed(
  () => (now.value.diff(from.value, 'minute', true) / hours.value / 60) * 100
)
const inProgress = computed(() => original.value && status(original.value) === '时段内')
function resetFilters() {
  statusFilter.value = ''
  category.value = instrumentFilter.value = projectFilter.value = ''
  operatorFilter.value = undefined
  selectedProject.value = undefined
}
function focusTime(time = dayjs(), instrumentId?: number) {
  if (matrixMode.value || days.value > 1) return
  nextTick(() => {
    const el = calendar.value
    if (!el) return
    const offset =
      time.isBefore(from.value) || !time.isBefore(to.value)
        ? days.value === 1
          ? 8
          : 0
        : time.diff(from.value, 'hour', true)
    const width = el.querySelector<HTMLElement>('.axis')?.clientWidth || el.clientWidth - 248
    el.scrollLeft = Math.max(
      0,
      (offset / hours.value) * width - Math.max(0, (el.clientWidth - 248) / 3)
    )
    if (instrumentId)
      el.querySelector('[data-instrument="' + instrumentId + '"]')?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest'
      })
  })
}
function selectInstrument(id: number) {
  form.value.category = instruments.value.find((i) => i.id === id)?.category
}
const duration = computed(() => dayjs(form.value.endsAt).diff(form.value.startsAt, 'minute'))
const durationText = computed(() =>
  duration.value > 0
    ? [
        Math.floor(duration.value / 60) ? Math.floor(duration.value / 60) + '小时' : '',
        duration.value % 60 ? (duration.value % 60) + '分钟' : ''
      ].join('')
    : '—'
)
function setDuration(n: number) {
  if (form.value.startsAt)
    form.value.endsAt = timestamp(dayjs(form.value.startsAt).add(n, 'minute'))
}
function moveStart(value: string) {
  if (!value) return
  const length = duration.value > 0 ? duration.value : 60
  form.value.startsAt = value
  setDuration(length)
}
function problem(id: number | undefined, start: dayjs.Dayjs, end: dayjs.Dayjs, except?: Booking) {
  const equipment = instruments.value.find((i) => i.id === id)
  if (equipment && !equipment.enabled) return '仪器当前' + (equipment.state || '停用')
  if (equipment?.limit_date && end.isAfter(dayjs(equipment.limit_date).add(1, 'day')))
    return '检查维护有效期至 ' + equipment.limit_date
  if (!end.isAfter(start)) return '结束时间须晚于开始时间'
  if (start.isBefore(dayjs().startOf('minute')) && !start.isSame(except?.starts_at))
    return '开始时间已过'
  if (except && status(except) === '时段内' && end.isBefore(except.ends_at))
    return '提前完成请使用提前释放'
  const hit = (bookingOpen.value ? drawerRecords.value : bookings.value).find(
    (b) =>
      b.instrument_id === id &&
      !b.cancelled &&
      b.id !== except?.id &&
      start.isBefore(effectiveEnd(b)) &&
      end.isAfter(b.starts_at)
  )
  return hit
    ? (hit.purpose === 'maintenance'
        ? '该时段暂停预约'
        : '仪器已被 ' + (hit.project_no || dictLabel(purposes.value, hit.purpose)) + ' 预约') +
        ' · ' +
        pretty(hit.starts_at) +
        ' – ' +
        pretty(effectiveEnd(hit))
    : ''
}
const conflict = computed(() =>
  form.value.startsAt && form.value.endsAt && (!original.value || canEdit(original.value))
    ? problem(
        form.value.instrumentId,
        dayjs(form.value.startsAt),
        dayjs(form.value.endsAt),
        original.value
      )
    : ''
)
interface Selection {
  instrument: Instrument
  row?: Booking
  edge: string
  anchor: dayjs.Dayjs
  start: dayjs.Dayjs
  end: dayjs.Dayjs
  x: number
  y: number
  origin: number
  moved: boolean
}
const selection = ref<Selection>()
const screenWidth = window.innerWidth
const selectionText = computed(() =>
  selection.value
    ? selection.value.start.format('MM/DD HH:mm') +
      ' – ' +
      selection.value.end.format('MM/DD HH:mm')
    : ''
)
const selectionError = computed(() =>
  selection.value
    ? problem(
        selection.value.instrument.id,
        selection.value.start,
        selection.value.end,
        selection.value.row
      )
    : ''
)
const previewStyle = computed(() => {
  const v = selection.value
  return v
    ? {
        left: (v.start.diff(from.value, 'minute', true) / hours.value / 60) * 100 + '%',
        width: (v.end.diff(v.start, 'minute', true) / hours.value / 60) * 100 + '%'
      }
    : {}
})
function snapped(event: PointerEvent, nearest = false) {
  const rect = (event.currentTarget as HTMLElement).closest('.track')!.getBoundingClientRect()
  const minutes = ((event.clientX - rect.left) / rect.width) * hours.value * 60
  return from.value.add((nearest ? Math.round : Math.floor)(minutes / 15) * 15, 'minute')
}
let ignoreClick = false
function openBar(event: MouseEvent, row: Booking) {
  if (event.detail && ignoreClick) return
  edit(row)
}
function beginSelection(event: PointerEvent, instrument?: Instrument, row?: Booking) {
  ignoreClick = false
  if (
    historyOnly.value ||
    !instrument?.enabled ||
    !writeAllowed ||
    event.button !== 0 ||
    loading.value
  )
    return
  const edge = (event.target as HTMLElement).dataset.edge || (row ? 'move' : 'new')
  if (row && (!canEdit(row) || (status(row) === '时段内' && edge !== 'end'))) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  const raw = snapped(event)
  const anchor =
    !row && raw.isBefore(dayjs().startOf('minute'))
      ? dayjs().add(1, 'minute').startOf('minute')
      : raw
  selection.value = {
    instrument,
    row,
    edge,
    anchor,
    start: row ? dayjs(row.starts_at) : anchor,
    end: row ? dayjs(row.ends_at) : anchor.add(60, 'minute'),
    x: event.clientX,
    y: event.clientY,
    origin: event.clientX,
    moved: false
  }
}
function moveSelection(event: PointerEvent) {
  const v = selection.value
  if (!v || !(event.buttons & 1)) return
  if (!v.moved && Math.abs(event.clientX - v.origin) < 4 && Math.abs(event.clientY - v.y) < 5)
    return
  v.moved = true
  v.x = event.clientX
  v.y = event.clientY
  const viewport = calendar.value
  if (viewport) {
    const bounds = viewport.getBoundingClientRect()
    if (event.clientX > bounds.right - 35) viewport.scrollLeft += 12
    if (event.clientX < bounds.left + 260) viewport.scrollLeft -= 12
  }
  const rawPoint = snapped(event, v.edge === 'end' || v.edge === 'start')
  const earliest = dayjs().add(1, 'minute').startOf('minute')
  const point = rawPoint.isBefore(earliest) && v.edge !== 'end' ? earliest : rawPoint
  if (v.edge === 'new') {
    v.start = point.isBefore(v.anchor) ? point : v.anchor
    v.end = point.isAfter(v.anchor) ? point : v.anchor.add(15, 'minute')
  } else if (v.edge === 'start') v.start = point
  else if (v.edge === 'end') v.end = point
  else if (v.row) {
    const id = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('.track')?.dataset.instrument
    const dest = instruments.value.find((i) => i.id === Number(id))
    if (dest) v.instrument = dest
    const delta = point.diff(v.anchor, 'minute')
    const proposed = dayjs(v.row.starts_at).add(delta, 'minute')
    v.start = proposed.isBefore(earliest) ? earliest : proposed
    v.end = v.start.add(dayjs(v.row.ends_at).diff(v.row.starts_at, 'minute'), 'minute')
  }
}
function finishSelection(event: PointerEvent) {
  const v = selection.value
  if (!v) return
  const error = selectionError.value
  selection.value = undefined
  if (v.row && !v.moved) return

  if (v.moved && !document.elementFromPoint(event.clientX, event.clientY)?.closest('.track')) return
  ignoreClick = true
  setTimeout(() => {
    ignoreClick = false
  }, 0)
  if (!v.instrument.enabled) return message.warning('仪器已停用')

  if (!v.moved) {
    if (v.start.isBefore(dayjs().startOf('minute')) && v.start.add(15, 'minute').isAfter(dayjs()))
      v.start = dayjs().add(1, 'minute').startOf('minute')
    v.end = v.start.add(60, 'minute')
    const next = active.value.find(
      (b) =>
        b.instrument_id === v.instrument.id &&
        dayjs(b.starts_at).isAfter(v.start) &&
        dayjs(b.starts_at).isBefore(v.end)
    )
    if (next) v.end = dayjs(next.starts_at)
  } else if (error) return message.warning(error)
  const issue = problem(v.instrument.id, v.start, v.end, v.row)
  if (issue) return message.warning(issue)
  edit(v.row)
  Object.assign(form.value, {
    instrumentId: v.instrument.id,
    category: v.instrument.category,
    startsAt: timestamp(v.start),
    endsAt: timestamp(v.end)
  })
}
async function save() {
  const data = { ...form.value }
  if (data.purpose === 'project' && !data.itemId) return message.warning('请选择项目号')
  if (!data.instrumentId || !data.startsAt || !data.endsAt || !data.operatorIds.length)
    return message.warning('请选择仪器、实验员及起止时间')
  if (conflict.value) return message.warning(conflict.value)
  data.category = instruments.value.find((i) => i.id === data.instrumentId)?.category

  if (!data.itemId && data.clinicalId)
    return message.warning('请为该方案选择项目号，或清空临床方案')
  saving.value = true
  try {
    await request.post({ url: api + '/booking', data })
    bookingOpen.value = false
    message.success('预约已保存')
    statusFilter.value = ''

    revealDate(data.startsAt)

    if (!filteredInstruments.value.some((i) => i.id === data.instrumentId)) resetFilters()
    if (operatorFilter.value && !data.operatorIds.includes(operatorFilter.value))
      operatorFilter.value = undefined
    if (
      projectFilter.value &&
      (!selectedProject.value || selectedProject.value.id !== data.itemId)
    ) {
      projectFilter.value = ''
      selectedProject.value = undefined
    }
    if (
      tab.value === 'mine' &&
      original.value &&
      original.value.creator_id !== me &&
      !data.operatorIds.includes(me)
    )
      tab.value = 'all'
    await load()
    focusTime(dayjs(data.startsAt), data.instrumentId)
  } finally {
    saving.value = false
  }
}
const menu = ref<{ row: Booking; x: number; y: number }>()
const menuPanel = ref<HTMLElement>()
function closeMenu() {
  menu.value = undefined
}
function leaveMenu(event: FocusEvent) {
  if (!menuPanel.value?.contains(event.relatedTarget as Node | null)) closeMenu()
}
function openMenu(event: MouseEvent, row: Booking) {
  if (saving.value || loading.value) return
  now.value = dayjs()
  menu.value = {
    row,
    x: Math.max(4, Math.min(event.clientX, window.innerWidth - 158)),
    y: Math.max(4, Math.min(event.clientY, window.innerHeight - 100))
  }
  nextTick(() => menuPanel.value?.querySelector('button')?.focus({ preventScroll: true }))
}
function menuEdit() {
  const row = menu.value?.row
  closeMenu()
  if (row) edit(row)
}
const canDeleteBooking = (row: Booking) =>
  writeAllowed &&
  row.purpose !== 'maintenance' &&
  (row.creator_id === me || names(row).includes(me)) &&
  !!row.starts_at &&
  now.value.isBefore(row.starts_at) &&
  !row.released_at
async function deleteSlot(row: Booking) {
  if (saving.value) return
  closeMenu()
  const pause = row.purpose === 'maintenance'
  const label = pause ? '暂停时段' : '预约'
  const code = instruments.value.find((d) => d.id === row.instrument_id)?.code || ''
  await message.confirm(
    '确认永久删除' +
      code +
      ' ' +
      pretty(row.starts_at) +
      ' 至 ' +
      pretty(row.ends_at) +
      ' 的' +
      label +
      '？删除后不保留该条记录。'
  )
  saving.value = true
  try {
    await request.delete({
      url: api + (pause ? '/downtime/' + row.id + '/pending' : '/booking/' + row.id),
      params: { version: row.version }
    })
    bookingOpen.value = false
    message.success(label + '已删除')
    await load()
  } finally {
    saving.value = false
  }
}
async function menuChange() {
  const row = menu.value?.row
  closeMenu()
  if (row && canEdit(row)) await change(status(row) === '时段内' ? 'release' : 'cancel', row)
}
async function change(action: 'cancel' | 'release', row = original.value) {
  if (!row || !canEdit(row) || saving.value) return

  await message.confirm(
    [
      bookingLabel(row),
      pretty(row.starts_at) + ' — ' + pretty(row.ends_at),
      action === 'release' ? '确认仪器已清场，并立即释放剩余时段？' : '确认取消这条预约？'
    ].join('　')
  )
  saving.value = true
  try {
    await request.post({ url: api + '/booking/' + row.id + '/' + action })
    message.success(action === 'release' ? '已释放剩余时段' : '已取消预约')
    bookingOpen.value = false
    await load()
  } finally {
    saving.value = false
  }
}
function openDowntime(instrumentId?: number) {
  const start = from.value.isAfter(dayjs()) ? from.value.hour(9) : dayjs().startOf('minute')
  downtime.value = {
    instrumentId,
    startsAt: timestamp(start),
    endsAt: timestamp(start.add(1, 'hour'))
  }
  downtimeOpen.value = true
}
async function saveDowntime() {
  if (
    !downtime.value.instrumentId ||
    !downtime.value.startsAt ||
    !downtime.value.endsAt ||
    !downtime.value.notes?.trim()
  )
    return message.warning('请填写仪器、暂停时段和原因')
  if (!dayjs(downtime.value.endsAt).isAfter(downtime.value.startsAt))
    return message.warning('暂停结束时间须晚于开始时间')
  saving.value = true
  try {
    await request.post({ url: api + '/downtime', data: downtime.value })
    message.success('已设置暂停时段')
    revealDate(downtime.value.startsAt)
    downtimeOpen.value = false
    downtime.value = {}
    await load()
  } finally {
    saving.value = false
  }
}
async function cancelDowntime(row: Booking) {
  await message.confirm('确认解除暂停？')
  await request.delete({ url: api + '/downtime/' + row.id })
  message.success('已解除暂停')
  await load()
}
function cancelSelection(event: KeyboardEvent) {
  if (event.key === 'Escape' && selection.value) {
    selection.value = undefined
    ignoreClick = true
  }
}
let visited = false
onActivated(() => {
  if (visited) void load()
  visited = true
})
onMounted(() => {
  if (calendar.value) {
    observer = new ResizeObserver((entries) => {
      boardWidth.value = entries[0].contentRect.width
    })
    observer.observe(calendar.value)
  }
  window.addEventListener('keydown', cancelSelection)
  window.addEventListener('pointerdown', closeMenu)
  window.addEventListener('scroll', closeMenu, true)
  window.addEventListener('resize', closeMenu)
  clockTimer = setInterval(() => {
    now.value = dayjs()
  }, 10000)
  void load().then(() => focusTime())

  void getSimpleUserList().then((result) => {
    users.value = result
  })
})
onUnmounted(() => {
  observer?.disconnect()
  clearInterval(clockTimer)
  window.removeEventListener('keydown', cancelSelection)
  window.removeEventListener('pointerdown', closeMenu)
  window.removeEventListener('scroll', closeMenu, true)
  window.removeEventListener('resize', closeMenu)
})
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}

.dateNav,
.legend {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.dateNav {
  margin-right: auto;
}
.legend,
.previous {
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.filters {
  background: var(--el-fill-color-light);
  padding: 10px;
  border-radius: 6px;
}
.legend {
  margin: 0;
}
.key {
  margin-left: auto;
}

.axis.hourly button {
  text-align: left;
  padding-left: 3px;
}

.key:before,
.currentKey:before {
  content: '';
  display: inline-block;
  width: 14px;
  height: 10px;
  margin-right: 5px;
  background: repeating-linear-gradient(135deg, #94a3b8 0 2px, #e2e8f0 2px 5px);
}
.currentKey:before {
  background: #e55545;
  width: 2px;
}
.calendar {
  max-height: max(320px, calc(100vh - 245px));
  min-height: 170px;
  overflow: auto;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  position: relative;
}
.grid {
  min-width: 0;
  --header-height: 40px;
}
.lane {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  border-bottom: 1px solid var(--el-border-color-light);
}
.lane-title {
  position: sticky;
  left: 0;
  z-index: 4;
  background: var(--el-bg-color);
  padding: 9px 12px;
  border-right: 1px solid var(--el-border-color);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.lane-title small,
.slot small {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  opacity: 0.8;
}
.head {
  position: sticky;
  top: 0;
  z-index: 6;
  background: var(--el-fill-color-light);
}
.axis {
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
}
.axis button {
  padding: 0;
  min-width: 0;
  overflow: hidden;
  border: 0;
  border-left: 1px solid var(--el-border-color-light);
  color: var(--el-text-color-regular);
  background: transparent;
  cursor: pointer;
  font-size: 13px;
}
.axis button:disabled {
  cursor: default;
}
.axis .weekend {
  color: #a76523;
}
.axis .today,
.axis button:hover:enabled {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  font-weight: 600;
}
.track {
  position: relative;
  overflow: hidden;
  user-select: none;
  touch-action: pan-y;
  cursor: crosshair;
  background: linear-gradient(90deg, var(--el-border-color-lighter) 1px, transparent 1px);
  background-size: calc(100% / var(--columns)) 100%;
}
.scheduleViews :deep(.el-tabs__header) {
  margin-bottom: 14px;
}
.dateNav :deep(.periodPicker .el-input__inner) {
  font-weight: 600;
  font-size: 15px;
  cursor: pointer;
  text-align: center;
}
.axis button strong,
.axis button small {
  display: block;
}
.axis button small {
  margin-top: 3px;
  font-size: 11px;
}
.axis:not(.hourly) button:disabled:not(.today) {
  cursor: not-allowed;
}
.history-label {
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.elapsed {
  position: absolute;
  inset: 0 auto 0 0;
  background: repeating-linear-gradient(135deg, #94a3b81a 0 4px, #94a3b82b 4px 6px);
  cursor: not-allowed;
}
.track.readOnly {
  cursor: default;
}
.axis button:disabled:not(.today) {
  opacity: 0.72;
}
.track:hover {
  background-color: var(--el-color-primary-light-9);
}
.blocked {
  background-color: var(--el-fill-color);
  cursor: not-allowed;
}
.now {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: #ef6356;
  pointer-events: none;
  z-index: 2;
}
.slot,
.preview {
  position: absolute;
  height: 46px;
  min-width: 4px;
  overflow: hidden;
  text-align: left;
  padding: 0;
  border: 0;
  border-radius: 5px;
  white-space: nowrap;
  background: hsl(var(--booking-hue, 210) 65% 91%);
  color: hsl(var(--booking-hue, 210) 64% 25%);
  box-shadow: inset 3px 0 hsl(var(--booking-hue, 210) 52% 47%);
  cursor: pointer;
}
.slot strong,
.slot small {
  padding: 0 9px;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}
.slot:has(.grip) {
  cursor: grab;
}
.slot:hover {
  outline: 1px solid currentColor;
  z-index: 3;
}
.slot.downtime {
  background: repeating-linear-gradient(135deg, #edf1f5 0 6px, #dde3ea 6px 12px);
  color: #475569;
}
.muted {
  opacity: 0.6;
}
.grip {
  position: absolute;
  width: 7px;
  max-width: 22%;
  height: 100%;
  top: 0;
  cursor: ew-resize;
}
.left {
  left: 0;
}
.right {
  right: 0;
}
.grip:hover {
  background: #33415555;
}
.preview {
  top: 5px;
  z-index: 3;
  pointer-events: none;
  background: #bae6fdaa;
  outline: 1px dashed #0284c7;
  line-height: 46px;
}
.dragInfo {
  position: fixed;
  z-index: 5000;
  pointer-events: none;
  background: #164269;
  color: white;
  padding: 8px 12px;
  border-radius: 5px;
  max-width: 280px;
}
.invalid {
  background: #bc3838;
  color: white;
}
.previous {
  margin-bottom: 12px;
}

.slot:hover .grip:after {
  content: '';
  position: absolute;
  top: 13px;
  bottom: 13px;
  left: 2px;
  border-left: 2px solid currentColor;
  opacity: 0.6;
}
.track:has(.preview) {
  background-size: calc(100% / var(--columns) / 4) 100%;
}
.axis button:disabled {
  cursor: default;
}

.personLane.pinned {
  position: sticky;
  top: var(--header-height);
  z-index: 5;
  background: var(--el-bg-color);
  border-bottom: 2px solid var(--el-color-primary-light-5);
}
.personLane .lane-title {
  background: var(--el-color-primary-light-9);
}
.head {
  height: var(--header-height);
}
.highlighted .lane-title {
  box-shadow: inset 3px 0 var(--el-color-primary);
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.slot {
  container-type: inline-size;
}
@container (max-width: 45px) {
  .slot strong,
  .slot small {
    visibility: hidden;
  }
}
.resource-title {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  padding: 5px 12px;
  line-height: 19px;
}
.resource-title strong,
.resource-title small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dateNav strong {
  font-size: 15px;
}
.calendar {
  min-height: 0;
}
.lane-title {
  font-size: 14px;
}
.axis.hourly button:disabled {
  color: var(--el-text-color-primary);
  opacity: 1;
}
.axis.hourly button.today {
  color: var(--el-color-primary);
}

.dateBlock {
  margin-bottom: 12px;
}
.dayGrid {
  display: grid;
  grid-template-columns: min(174px, 30%) repeat(var(--day-count), minmax(0, 1fr));
  border-bottom: 1px solid var(--el-border-color-light);
}
.blockHeader {
  position: sticky;
  top: 0;
  background: var(--el-fill-color-light);
  z-index: 7;
}
.blockHeader strong,
.blockHeader button {
  padding: 11px 6px;
  font-size: 14px;
}
.blockHeader button,
.dayCell {
  border: 0;
  border-left: 1px solid var(--el-border-color-light);
  background: transparent;
  color: var(--el-text-color-primary);
  cursor: pointer;
}
.blockHeader button:hover,
.dayCell:hover:enabled {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.blockHeader .weekend {
  color: #b35c18;
}
.blockRow {
  grid-auto-rows: minmax(76px, auto);
}
.blockRow .lane-title {
  grid-column: 1;
  position: static;
}
.dayCell {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 2px;
  font-size: 12px;
}
.dayCell:disabled {
  cursor: default;
}
.dayCell span {
  opacity: 0;
}
.dayCell:hover span,
.dayCell:focus-visible span {
  opacity: 1;
}
.dayBooking {
  margin: 4px 4px 20px;
  z-index: 1;
  border: 0;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
  font-size: 13px;
  line-height: 1.5;
  padding: 5px 8px;
  border-radius: 5px;
  background: hsl(var(--booking-hue) 64% 93%);
  color: #1f3445;
  box-shadow: inset 3px 0 hsl(var(--booking-hue) 45% 45%);
}
.dayBooking span {
  display: block;
  font-variant-numeric: tabular-nums;
}
.dayBooking:hover {
  outline: 1px solid currentColor;
}
.dayBooking.maintenance {
  background: #e1e5eb;
}
.axisControls,
.matrixInfo {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 14px;
  font-size: 14px;
}
.scheduleTools {
  container-type: inline-size;
}
@container (max-width: 1220px) {
  .filters > :nth-child(1) {
    max-width: 184px;
  }
  .filters > :nth-child(2) {
    max-width: 112px;
  }
  .filters > :nth-child(3) {
    max-width: 164px;
  }
  .filters > :nth-child(4) {
    max-width: 122px;
  }
  .axisControls :deep(.el-radio-button__inner) {
    padding-inline: 10px;
  }
}
.scheduleTools .toolbar {
  gap: 8px;
  margin-bottom: 8px;
}
.scheduleTools .filters {
  padding: 0;
  background: transparent;
}
.scheduleTools .axisControls,
.scheduleTools .matrixInfo {
  margin: 0;
  gap: 6px;
}
.scheduleTools .axisControls {
  margin-right: 10px;
}
.scheduleTools .dateNav {
  gap: 6px;
}
.scheduleTools .legend,
.scheduleTools .matrixInfo {
  margin-left: auto;
  gap: 8px;
}
.scheduleTools .filters > :deep(.el-button + .el-button) {
  margin-left: 0;
}
.scheduleHelp {
  padding: 0;
  width: 17px;
  height: 17px;
  border: 1px solid currentColor;
  border-radius: 50%;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: help;
  line-height: 15px;
}
.axisControls span:nth-of-type(2) {
  margin-left: 10px;
}
.matrixInfo {
  color: var(--el-text-color-regular);
}
.matrixPage + .matrixPage {
  margin-top: 18px;
}
.crossTable {
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  width: 100%;
  font-size: 14px;
}
.crossTable th,
.crossTable td {
  padding: 9px;
  border-right: 1px solid var(--el-border-color-light);
  border-bottom: 1px solid var(--el-border-color-light);
  overflow-wrap: anywhere;
}
.crossTable th {
  background: var(--el-fill-color-light);
  text-align: left;
}
.crossTable thead th {
  position: sticky;
  top: 0;
  z-index: 2;
}
.crossTable th:first-child {
  width: min(165px, 30%);
}
.crossTable small,
.crossRecord span {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin-top: 5px;
}
.crossTable td {
  vertical-align: top;
}
.crossRecord,
.addCross {
  display: block;
  width: 100%;
  border: 0;
  cursor: pointer;
  border-radius: 4px;
}
.crossRecord {
  padding: 8px;
  background: hsl(var(--booking-hue) 65% 93%);
  box-shadow: inset 3px 0 hsl(var(--booking-hue) 48% 45%);
  color: #203448;
  text-align: left;
  margin-bottom: 5px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.addCross.emptyCell {
  min-height: 50px;
}
.addCross {
  background: transparent;
  color: var(--el-color-primary);
  font-size: 18px;
  min-height: 28px;
}
.crossRecord:hover,
.addCross:hover {
  background: var(--el-color-primary-light-8);
}

:global(.bookingDrawer .el-drawer__header) {
  margin-bottom: 0;
  padding: 18px 24px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
:global(.bookingDrawer .el-drawer__body) {
  padding: 20px 24px;
}
:global(.bookingDrawer .el-drawer__footer) {
  padding: 14px 24px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.bookingTitle,
.bookingActions,
.durationLine,
.quickTimes,
.notice,
.agenda {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.bookingTitle {
  font-size: 18px;
  color: var(--el-text-color-primary);
}
.actionSpacer {
  flex: 1;
}
.formPair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.resourcePair {
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
}
.bookingForm :deep(.el-form-item) {
  margin-bottom: 16px;
  min-width: 0;
}
.bookingForm :deep(.el-form-item__label) {
  font-weight: 500;
  margin-bottom: 6px;
  color: var(--el-text-color-primary);
}
.bookingForm :deep(.el-date-editor.el-input) {
  width: 100%;
}
.bookingForm :deep(.el-select) {
  width: 100%;
}
.bookingActions .el-button + .el-button,
.quickTimes .el-button + .el-button {
  margin: 0;
}
.durationLine {
  justify-content: space-between;
  margin: -2px 0 16px;
  color: var(--el-text-color-regular);
  font-size: 13px;
}
.quickTimes {
  gap: 6px;
}
.durationLine b {
  color: var(--el-color-primary);
}
.notice,
.agenda,
.originalTime {
  font-size: 13px;
  line-height: 1.6;
  margin: 0 0 16px;
  padding: 9px 12px;
  border-radius: 6px;
}
.notice.danger {
  background: var(--el-color-danger-light-9);
  color: var(--el-color-danger-dark-2);
}
.notice.warning {
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning-dark-2);
}
.agenda,
.originalTime {
  background: var(--el-fill-color-light);
  color: var(--el-text-color-regular);
}
.agenda {
  max-height: 76px;
  overflow: auto;
  gap: 4px 14px;
}
@media (max-width: 560px) {
  .formPair {
    grid-template-columns: 1fr;
  }
}
.bookingMenu {
  position: fixed;
  z-index: 4000;
  width: 146px;
  padding: 5px;
  background: var(--el-bg-color-overlay);
  border: 1px solid var(--el-border-color-light);
  border-radius: 7px;
  box-shadow: var(--el-box-shadow-light);
}
.bookingMenu button {
  display: block;
  width: 100%;
  border: 0;
  background: transparent;
  border-radius: 4px;
  text-align: left;
  padding: 9px 14px;
  cursor: pointer;
  color: var(--el-text-color-primary);
  font-size: 14px;
}
.bookingMenu button:hover,
.bookingMenu button:focus-visible {
  background: var(--el-fill-color-light);
}
.bookingMenu .bookingAction {
  color: var(--el-color-danger);
}
</style>
