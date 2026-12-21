<template>
  <div class="instrument-inventory"
    ><ContentWrap>
      <el-tabs v-if="mode === 'care'" v-model="tab">
        <el-tab-pane label="待办与登记" name="care" />
        <el-tab-pane label="历史记录" name="records" />
      </el-tabs>
      <el-form class="inventory-query" :inline="true" @submit.prevent="runSearch">
        <el-form-item label="关键词"
          ><el-input
            v-model="keyword"
            class="!w-196px"
            placeholder="仪器名称、编号或位置"
            clearable
            @clear="search = ''"
            @keydown.enter="searchOnEnter"
        /></el-form-item>
        <el-form-item label="仪器分类"
          ><el-select
            @change="applyKeyword"
            v-model="category"
            clearable
            filterable
            placeholder="全部"
            class="!w-135px"
            ><el-option v-for="c in categories" :key="c.value" v-bind="c" /></el-select
        ></el-form-item>
        <el-form-item v-if="tab === 'list'" label="设备状态"
          ><el-select
            v-model="state"
            clearable
            class="!w-112px"
            placeholder="全部"
            @change="applyKeyword"
            ><el-option v-for="s in states" :key="s" :value="s" /></el-select
        ></el-form-item>
        <el-form-item label="负责人"
          ><el-select
            @change="applyKeyword"
            v-model="responsible"
            clearable
            filterable
            placeholder="主 / 备负责人"
            class="!w-148px"
            aria-label="负责人"
          >
            <el-option
              v-for="person in responsibleOptions"
              :key="person.value"
              v-bind="person"
            /> </el-select
        ></el-form-item>
        <el-form-item v-if="tab === 'care' || tab === 'plans'" label="检查项目"
          ><el-select
            @change="applyKeyword"
            v-model="task"
            filterable
            clearable
            :placeholder="showMissing ? '未配置任何计划' : '全部检查项目'"
            class="!w-148px"
            ><el-option v-for="t in tasks" :key="t" :value="t" /></el-select
        ></el-form-item>
        <el-form-item v-if="tab === 'plans'" label="计划配置">
          <el-select v-model="planScope" class="!w-150px" @change="applyKeyword"
            ><el-option
              v-for="v in ['全部计划', '已启用', '已暂停', '已归档', '未配置']"
              :key="v"
              :value="v"
              :label="v === '未配置' && task ? '缺少该项目' : v"
          /></el-select>
        </el-form-item>
        <template v-if="tab === 'care'">
          <el-form-item label="处理状态"
            ><el-select v-model="bucket" class="!w-145px" @change="applyKeyword"
              ><el-option v-for="b in buckets" :key="b" :value="b" /></el-select
          ></el-form-item>
          <el-form-item label="到期日期"
            ><el-date-picker
              v-model="dueRange"
              type="daterange"
              class="!w-260px"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              :shortcuts="shortcuts"
              @change="changeRange"
          /></el-form-item>
        </template>
        <el-form-item v-if="tab === 'list'"
          ><el-checkbox
            v-model="only"
            :disabled="!!state && state !== '在用'"
            @change="applyKeyword"
            >仅开放预约</el-checkbox
          ></el-form-item
        >
        <template v-if="tab === 'records'">
          <el-form-item label="完成日期"
            ><el-date-picker
              v-model="historyFilter.range"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              class="!w-260px"
              @change="applyKeyword"
          /></el-form-item>
          <el-form-item label="检查项目"
            ><el-select
              v-model="historyFilter.task"
              filterable
              clearable
              placeholder="全部"
              class="!w-150px"
              @change="applyKeyword"
              ><el-option
                v-for="name in recordList?.taskNames"
                :key="name"
                :value="name" /></el-select
          ></el-form-item>
          <el-form-item label="结果"
            ><el-select
              v-model="historyFilter.result"
              clearable
              placeholder="全部"
              class="!w-130px"
              @change="applyKeyword"
              ><el-option v-for="r in recordList?.results" :key="r" :value="r" /></el-select
          ></el-form-item>
          <el-form-item label="执行信息"
            ><el-input
              v-model="personKeyword"
              clearable
              placeholder="执行人、机构或登记人"
              class="!w-190px"
              @clear="historyFilter.person = ''"
              @keydown.enter="searchOnEnter"
          /></el-form-item>
        </template>
        <el-form-item
          ><el-button type="primary" :loading="loading" @click="runSearch"
            ><Icon icon="ep:search" />搜索</el-button
          ><el-button @click="reset"><Icon icon="ep:refresh" />重置</el-button></el-form-item
        >
      </el-form>
    </ContentWrap>
    <ContentWrap>
      <div class="tools inventory-actions">
        <span v-if="groupByDevice"
          >{{ planGroups.length }} 台仪器 · {{ matchingPlans.length }} 条计划</span
        >
        <span v-else-if="tab === 'list'">{{ filtered.length }} 台仪器</span>
        <span v-else-if="tab === 'care'"
          >{{ matchingPlans.length }} 项 ·
          {{ new Set(matchingPlans.map((p) => p.instrument_id)).size }} 台仪器</span
        >
        <span class="grow"></span>
        <el-dropdown
          v-if="tab === 'list' || tab === 'plans'"
          trigger="click"
          :disabled="loading || exporting || !exportCount"
          @command="exportRows"
        >
          <el-button :loading="exporting" :disabled="loading || !exportCount"
            >导出 Excel ▾</el-button
          >
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="all"
                >筛选结果（{{ exportCount }} {{ exportUnit }}）</el-dropdown-item
              >
              <el-dropdown-item command="selected" :disabled="!selectedCount"
                >已勾选（{{ selectedCount }} {{ exportUnit }}）</el-dropdown-item
              >
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button
          v-else
          :disabled="loading || recordList?.loading || !exportCount"
          :loading="exporting"
          @click="exportRows()"
          >导出 Excel</el-button
        >
        <template v-if="can">
          <el-button v-if="tab === 'list'" type="primary" @click="edit()">新增仪器</el-button>
          <template v-if="tab === 'plans'">
            <el-button
              :disabled="
                loading ||
                (!showMissing &&
                  (planScope === '已归档' || picked.length !== editablePicked.length))
              "
              @click="batchOpen = true"
              >批量维护{{
                batchSelected.length ? '（' + batchSelected.length + ' 台）' : ''
              }}</el-button
            >
            <el-button
              type="primary"
              :disabled="showMissing && !missing.length"
              @click="configure()"
              >{{ showMissing ? '补充计划' : '新增计划' }}</el-button
            >
          </template>
          <span v-if="tab === 'care' && mixedTasks" class="sub">批量登记请选择同一检查项目</span>
          <el-button
            v-if="tab === 'care'"
            type="primary"
            :disabled="!picked.length || mixedTasks"
            @click="register(picked)"
            >批量登记 {{ picked.length || '' }}</el-button
          >
        </template>
      </div>
      <template v-if="tab === 'list'">
        <el-table
          v-loading="loading"
          :data="devicePage"
          stripe
          @selection-change="ledgerSelection = $event"
        >
          <el-table-column type="selection" width="42" />
          <el-table-column label="仪器编号 / 名称" min-width="210"
            ><template #default="{ row }"
              ><el-link type="primary" @click="detail(row)">{{ row.code }}</el-link
              ><div>{{ row.name }}</div></template
            ></el-table-column
          >
          <el-table-column label="分类 / 等级" min-width="120"
            ><template #default="{ row }"
              >{{ label(row.category) }} {{ row.grade }}</template
            ></el-table-column
          >
          <el-table-column label="型号 / 厂商" min-width="145" show-overflow-tooltip
            ><template #default="{ row }"
              >{{ row.model }}<div class="sub">{{ row.manufacturer }}</div></template
            ></el-table-column
          >
          <el-table-column label="位置" prop="location" min-width="88" />
          <el-table-column label="主 / 备负责人" min-width="122"
            ><template #default="{ row }"
              >{{ owner(row) }}<div class="sub">{{ backup(row) }}</div></template
            ></el-table-column
          >
          <el-table-column label="状态" width="100"
            ><template #default="{ row }"
              ><el-tag
                :type="stateTone(row.state)"
                :effect="row.state === '退役' ? 'dark' : 'light'"
                >{{ row.state }}</el-tag
              ><div class="sub">{{ bookingStatus(row) }}</div></template
            ></el-table-column
          >
          <el-table-column label="供应商维保到期" width="136"
            ><template #default="{ row }"
              ><el-tooltip
                :content="supplierPeriod(row)"
                :disabled="!row.supplier_start && !row.supplier_end"
                ><span>{{ row.supplier_end || '—' }}</span></el-tooltip
              ></template
            ></el-table-column
          >
          <el-table-column label="维护情况" min-width="165"
            ><template #default="{ row }">
              <el-link v-if="plansByDevice.has(row.id)" type="primary" @click="detail(row)">{{
                maintenanceSummary(row)
              }}</el-link>
              <el-button v-else-if="can && !archived(row)" link type="primary" @click="detail(row)"
                >配置计划</el-button
              ><span v-else>—</span>
            </template></el-table-column
          >
          <el-table-column label="操作" fixed="right" :width="can ? 175 : 80"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="detail(row, 'base')">详情</el-button
              ><template v-if="can"
                ><el-button link type="primary" @click="edit(row)">编辑</el-button
                ><el-button link type="danger" @click="deleteInstrument(row)"
                  >删除</el-button
                ></template
              ></template
            ></el-table-column
          >
        </el-table>
      </template>
      <MaintenanceRecords
        v-else-if="tab === 'records'"
        ref="recordList"
        :filters="historyFilter"
        :devices="filtered"
        @detail="openRecordDevice"
      />
      <template v-else>
        <template v-if="showMissing">
          <p class="sub"
            >共 {{ missing.length }} 台{{
              task ? '尚未配置「' + task + '」的仪器' : '尚未配置任何维护计划的仪器'
            }}，已暂停的计划仍算已配置。已排除退役和转移设备。</p
          >
          <el-table
            v-loading="loading"
            :data="missingPage"
            stripe
            @selection-change="chosen = $event"
          >
            <el-table-column type="selection" width="42" />
            <el-table-column label="仪器编号"
              ><template #default="{ row }"
                ><el-link type="primary" @click="detail(row)">{{ row.code }}</el-link></template
              ></el-table-column
            >
            <el-table-column prop="name" label="仪器名称" />
            <el-table-column label="分类"
              ><template #default="{ row }">{{ label(row.category) }}</template></el-table-column
            >
            <el-table-column prop="location" label="位置" />
            <el-table-column label="负责人"
              ><template #default="{ row }">{{ owner(row) }}</template></el-table-column
            >
            <el-table-column prop="state" label="状态" />
            <el-table-column v-if="can" label="操作"
              ><template #default="{ row }"
                ><el-button type="primary" link @click="configure(undefined, [row.id])"
                  >新增计划</el-button
                ></template
              ></el-table-column
            >
          </el-table>
        </template>
        <el-table
          v-else-if="groupByDevice"
          v-loading="loading"
          :data="groupRows"
          row-key="id"
          @selection-change="selectGroups"
        >
          <el-table-column type="selection" width="42" />
          <el-table-column type="expand">
            <template #default="{ row }">
              <el-table :data="row.items" size="small" class="plan-details">
                <el-table-column prop="task" label="维护项目" />
                <el-table-column label="周期"
                  ><template #default="{ row: p }">{{ cycle(p) }}</template></el-table-column
                >
                <el-table-column label="上次完成" prop="last_done" />
                <el-table-column label="下次到期" prop="due" />
                <el-table-column label="状态"
                  ><template #default="{ row: p }">{{ planStatus(p) }}</template></el-table-column
                >
                <el-table-column label="逾期限制预约"
                  ><template #default="{ row: p }">{{
                    p.blocking ? '是' : '否'
                  }}</template></el-table-column
                >
                <el-table-column v-if="can" label="操作" width="150"
                  ><template #default="{ row: p }"
                    ><el-button v-if="!archived(p.device)" link type="primary" @click="configure(p)"
                      >编辑计划</el-button
                    >
                    <el-button link type="danger" @click="deletePlan(p)">删除</el-button></template
                  ></el-table-column
                >
              </el-table>
            </template>
          </el-table-column>
          <el-table-column label="仪器" min-width="220"
            ><template #default="{ row }"
              ><el-link type="primary" @click="detail(row.device)">{{ row.device.code }}</el-link>
              {{ row.device.name }}</template
            ></el-table-column
          >
          <el-table-column label="分类" min-width="120"
            ><template #default="{ row }">{{
              label(row.device.category)
            }}</template></el-table-column
          >
          <el-table-column label="主 / 备负责人" width="145"
            ><template #default="{ row }">{{
              [owner(row.device), backup(row.device)].filter(Boolean).join(' / ')
            }}</template></el-table-column
          >
          <el-table-column label="维护项目" prop="summary" min-width="290" show-overflow-tooltip />
          <el-table-column label="计划数" width="90"
            ><template #default="{ row }">{{ row.items.length }} 项</template></el-table-column
          >
          <el-table-column label="操作" width="120"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="detail(row.device)">{{
                can && !archived(row.device) ? '配置计划' : '查看计划'
              }}</el-button></template
            ></el-table-column
          >
        </el-table>
        <el-table
          v-else
          v-loading="loading"
          :data="planPage"
          stripe
          @selection-change="picked = $event"
        >
          <el-table-column v-if="can" type="selection" :selectable="canBatchRegister" width="42" />
          <el-table-column column-key="device" label="仪器" min-width="200"
            ><template #default="{ row }"
              ><el-link type="primary" @click="detail(row.device)">{{ row.device.code }}</el-link>
              <div>{{ row.device.name }}</div>
              <el-tag
                v-if="row.device.state !== '在用'"
                :type="stateTone(row.device.state)"
                size="small"
                >{{ row.device.state }}</el-tag
              ></template
            ></el-table-column
          >
          <el-table-column column-key="owner" label="主 / 备负责人" width="132"
            ><template #default="{ row }"
              >{{ owner(row.device) }}<div class="sub">{{ backup(row.device) }}</div></template
            ></el-table-column
          >
          <el-table-column prop="task" label="检查项目" min-width="128" />
          <el-table-column label="周期" width="114"
            ><template #default="{ row }">{{ cycle(row) }}</template></el-table-column
          >
          <el-table-column label="上次完成" prop="last_done" width="116" />
          <el-table-column label="下次到期" width="125"
            ><template #default="{ row }"
              ><el-tag v-if="tracksDue(row) && delta(row.due) <= 7" :type="tone(row.due)">{{
                row.due
              }}</el-tag>
              <span v-else>{{ row.due || '—' }}</span></template
            ></el-table-column
          >
          <el-table-column label="处理情况" min-width="120"
            ><template #default="{ row }">{{ progress(row) }}</template></el-table-column
          >
          <el-table-column v-if="can" label="操作" fixed="right" width="185"
            ><template #default="{ row }">
              <el-button link type="primary" @click="register([row])">{{
                registerLabel(row)
              }}</el-button>
              <el-button
                v-if="!row.last_done && !row.last_result && !canRestore(row.device)"
                link
                type="danger"
                @click="deletePlan(row)"
                >删除计划</el-button
              >
              <el-button
                v-if="canRestore(row.device)"
                link
                type="primary"
                @click="restore(row.device)"
                >恢复使用</el-button
              >
            </template></el-table-column
          >
        </el-table>
      </template>
      <el-pagination
        v-if="tab !== 'records'"
        v-model:current-page="page"
        v-model:page-size="size"
        :page-sizes="[20, 50, 100]"
        :total="groupByDevice ? planGroups.length : rows.length"
        :layout="
          groupByDevice ? 'slot,sizes,prev,pager,next,jumper' : 'total,sizes,prev,pager,next,jumper'
        "
      >
        <span v-if="groupByDevice"
          >共 {{ planGroups.length }} 台仪器，{{ matchingPlans.length }} 条计划</span
        >
      </el-pagination>
      <BatchPlans
        v-if="batchOpen"
        :devices="devices"
        :plans="plans"
        :tasks="tasks"
        :label="label"
        :initial-category="category"
        :initial-task="task"
        :filtered="batchFiltered"
        :filtered-plans="matchingPlans"
        :selected="copyTarget ? [copyTarget] : batchSelected"
        :copy-only="!!copyTarget"
        :selected-plans="copyTarget ? [] : editablePicked"
        @close="closeBatch"
        @saved="batchSaved"
      />
      <el-drawer
        v-model="show"
        size="min(880px,96vw)"
        destroy-on-close
        :title="current?.code + ' · ' + current?.name"
      >
        <template v-if="current">
          <div class="tools">
            <el-tag :type="stateTone(current.state)">{{ current.state }}</el-tag>
            <span>{{ bookingStatus(current) }}</span>
            <span>{{ current.location }}</span>
            <span>负责人 {{ owner(current) }}</span>
          </div>
          <el-tabs v-model="detailTab">
            <el-tab-pane label="基本信息" name="base">
              <el-descriptions :column="2" border>
                <el-descriptions-item label="仪器分类">{{
                  label(current.category)
                }}</el-descriptions-item>
                <el-descriptions-item label="管理等级">{{ current.grade }}</el-descriptions-item>
                <el-descriptions-item label="英文名称">{{
                  current.english_name
                }}</el-descriptions-item>
                <el-descriptions-item label="厂商">{{ current.manufacturer }}</el-descriptions-item>
                <el-descriptions-item label="型号">{{ current.model }}</el-descriptions-item>
                <el-descriptions-item label="序列号">{{ current.serial_no }}</el-descriptions-item>
                <el-descriptions-item label="供应商维保" :span="2">{{
                  supplierPeriod(current)
                }}</el-descriptions-item>
                <el-descriptions-item label="启用日期">{{
                  current.commissioned_date
                }}</el-descriptions-item>
                <el-descriptions-item label="备用负责人">{{
                  backup(current)
                }}</el-descriptions-item>
              </el-descriptions>
              <img v-if="qr" :src="qr" width="108" alt="仪器详情二维码" style="float: right" />
              <p
                >{{ current.notes }}
                <span v-if="current.source_row" class="sub"
                  >ITG 主表第 {{ current.source_row }} 行 · {{ current.original_code }}</span
                ></p
              >
              <el-link v-if="safe(current.attachment)" :href="current.attachment" target="_blank"
                >档案附件</el-link
              >
              <div style="clear: both"></div>
              <el-alert
                v-if="current.upcoming"
                :title="'有 ' + current.upcoming + ' 条未结束预约，停用后请协调调整'"
                type="warning"
                :closable="false"
              />
              <el-button v-if="can && current.state !== '已删除'" @click="edit(current)"
                >编辑仪器</el-button
              >
              <el-button
                v-if="can && current.state !== '已删除'"
                type="danger"
                plain
                @click="deleteInstrument(current)"
                >删除仪器</el-button
              >
            </el-tab-pane>
            <el-tab-pane name="plans" label="维护计划">
              <div class="tools" v-if="tab !== 'care' && tab !== 'records'">
                <el-button v-if="can" @click="edit(current)">编辑仪器</el-button>
                <el-button v-if="can && canRestore(current)" @click="restore(current)"
                  >恢复使用</el-button
                >
                <el-button v-if="can && !archived(current)" @click="openCopy(current)"
                  >复制同类计划</el-button
                >
                <el-button
                  v-if="can && !archived(current)"
                  type="primary"
                  @click="configure(undefined, [current.id])"
                  >新增计划</el-button
                >
                <el-button
                  v-if="currentPlans.length"
                  :loading="exporting"
                  @click="exportExcel(planReport(currentPlans))"
                  >导出本机计划</el-button
                >
              </div>
              <el-table :data="currentPlans" empty-text="尚未配置维护计划">
                <el-table-column
                  v-if="can && !archived(current) && tab !== 'records'"
                  label="操作"
                  fixed="right"
                  :width="tab === 'care' ? 105 : 190"
                  ><template #default="{ row }"
                    ><el-button v-if="tab !== 'care'" link type="primary" @click="configure(row)"
                      >编辑</el-button
                    >
                    <el-button
                      v-if="available(row) || row.pending_id"
                      link
                      type="primary"
                      @click="register([row])"
                      >{{ registerLabel(row) }}</el-button
                    >
                    <el-button v-if="tab !== 'care'" link type="danger" @click="deletePlan(row)"
                      >删除</el-button
                    ></template
                  ></el-table-column
                >
                <el-table-column prop="last_done" label="上次完成" width="110" />
                <el-table-column prop="task" label="检查项目" /><el-table-column label="周期"
                  ><template #default="{ row }">{{ cycle(row) }}</template></el-table-column
                >
                <el-table-column prop="due" label="到期日期" /><el-table-column label="进度"
                  ><template #default="{ row }">{{ progress(row) }}</template></el-table-column
                >
              </el-table> </el-tab-pane
            ><el-tab-pane name="records" label="维护记录">
              <el-table :data="events.filter((e) => e.task !== '状态变更')"
                ><el-table-column prop="done" label="日期" width="110" /><el-table-column
                  prop="task"
                  label="项目"
                /><el-table-column prop="result" label="结果" /><el-table-column
                  prop="performer"
                  label="执行人"
                /><el-table-column prop="nickname" label="登记人" /><el-table-column
                  prop="notes"
                  label="备注"
                /><el-table-column label="报告" width="65"
                  ><template #default="{ row }"
                    ><el-link v-if="safe(row.attachment)" :href="row.attachment" target="_blank"
                      >查看</el-link
                    ></template
                  ></el-table-column
                ></el-table
              > </el-tab-pane
            ><el-tab-pane name="states" label="状态记录"
              ><el-table :data="events.filter((e) => e.task === '状态变更')"
                ><el-table-column prop="done" label="日期" /><el-table-column
                  prop="result"
                  label="状态变更" /><el-table-column prop="nickname" label="操作人" /></el-table
            ></el-tab-pane>
            <el-tab-pane name="history" label="预约时段记录">
              <el-table :data="historyRows"
                ><el-table-column prop="start_time" label="开始" /><el-table-column
                  prop="end_time"
                  label="结束" /><el-table-column
                  prop="project"
                  label="项目 / 用途" /><el-table-column
                  prop="operators"
                  label="人员" /><el-table-column prop="status" label="状态"
              /></el-table> </el-tab-pane
          ></el-tabs>
        </template>
      </el-drawer>
      <el-dialog v-model="dialog" :title="title" width="min(740px,96vw)" destroy-on-close>
        <el-form label-width="115px" @submit.prevent>
          <div v-if="kind === 'device'" class="fields">
            <strong class="section">基本信息</strong>
            <el-form-item
              v-for="f in fields.slice(0, 2)"
              :key="f[0]"
              :label="f[1]"
              :required="['code', 'name'].includes(f[0])"
              ><el-input v-model="form[f[0]]" :maxlength="f[0] === 'code' ? 60 : 120"
            /></el-form-item>
            <el-form-item label="分类" required
              ><el-select v-model="form.category" filterable
                ><el-option v-for="c in categories" :key="c.value" v-bind="c" /></el-select
            ></el-form-item>
            <el-form-item label="存放位置"
              ><el-input v-model="form.location" maxlength="120" placeholder="房间或实验区域"
            /></el-form-item>
            <strong class="section">使用与管理</strong>
            <el-form-item label="管理等级"
              ><el-select v-model="form.grade" clearable
                ><el-option v-for="g in ['A', 'B', 'C']" :key="g" :value="g" /></el-select
            ></el-form-item>
            <el-form-item
              v-for="key in ['ownerId', 'secondaryId']"
              :key="key"
              :label="key === 'ownerId' ? '主要负责人' : '第二负责人'"
              ><el-select
                v-model="form[key]"
                filterable
                clearable
                :placeholder="
                  (key === 'ownerId' ? form.primary_label : form.secondary_label) || '选择人员'
                "
                ><el-option
                  v-for="u in users"
                  :key="u.id"
                  :label="u.nickname"
                  :value="u.id" /></el-select
            ></el-form-item>
            <el-form-item label="启用日期"
              ><el-date-picker v-model="form.commissioned" value-format="YYYY-MM-DD"
            /></el-form-item>
            <el-form-item label="设备状态" required
              ><el-select v-model="form.state"
                ><el-option v-for="s in states" :key="s" :value="s" /></el-select
            ></el-form-item>
            <el-form-item label="参与预约">
              <el-switch v-model="form.bookable" />
              <span style="margin-left: 8px">{{
                !form.bookable
                  ? '不参与预约'
                  : form.state === '在用'
                    ? '开放预约'
                    : '恢复在用后可约'
              }}</span>
            </el-form-item>
            <el-alert
              v-if="form.state !== '在用'"
              :closable="false"
              type="info"
              :title="
                ['退役', '转移'].includes(form.state)
                  ? '停止预约和维护登记，已有计划归档，保留历史记录。'
                  : '暂停新预约和到期提醒，仍可登记维护。恢复在用后按原到期日提醒。'
              "
            />
            <el-alert
              v-if="form.upcoming && (!form.bookable || form.state !== '在用')"
              :closable="false"
              type="warning"
              :title="'还有 ' + form.upcoming + ' 条未结束的预约，请先协调调整'"
            />
            <strong class="section">供应商维保</strong>
            <el-form-item label="维保开始日期"
              ><el-date-picker
                v-model="form.supplierStart"
                value-format="YYYY-MM-DD"
                placeholder="可留空"
                :disabled-date="
                  (date: Date) => !!form.supplierEnd && dayjs(date).isAfter(form.supplierEnd, 'day')
                "
            /></el-form-item>
            <el-form-item label="维保到期日期"
              ><el-date-picker
                v-model="form.supplierEnd"
                value-format="YYYY-MM-DD"
                placeholder="可单独填到期日"
                :disabled-date="
                  (date: Date) =>
                    !!form.supplierStart && dayjs(date).isBefore(form.supplierStart, 'day')
                "
            /></el-form-item>
            <strong class="section">设备档案</strong>
            <el-form-item v-for="f in fields.slice(2)" :key="f[0]" :label="f[1]">
              <el-input v-model="form[f[0]]" maxlength="120" />
            </el-form-item>
            <el-form-item label="备注"
              ><el-input v-model="form.notes" type="textarea"
            /></el-form-item>
          </div>
          <template v-if="kind === 'plan'">
            <el-form-item label="仪器" required
              ><el-select-v2
                v-model="form.instruments"
                multiple
                collapse-tags
                filterable
                :disabled="!!form.id || show"
                :options="options"
            /></el-form-item>
            <el-form-item v-if="!form.id && !show"
              ><el-button
                link
                type="primary"
                @click="form.instruments = candidates.map((d) => d.id)"
                >选择{{ showMissing ? '未配置的' : '符合仪器筛选的' }}
                {{ candidates.length }} 台</el-button
              >　同名计划将跳过</el-form-item
            >
            <el-form-item v-if="!form.id" label="套用模板">
              <el-select
                clearable
                filterable
                v-model="form.template"
                placeholder="从同类设备的已有计划中选取"
                @change="applyTemplate"
              >
                <el-option
                  v-for="p in templates"
                  :key="p.id"
                  :value="p.id"
                  :label="
                    label(p.device.category) +
                    ' · ' +
                    p.task +
                    ' · ' +
                    cycle(p) +
                    (p.blocking ? ' · 逾期限制预约' : '')
                  "
                />
              </el-select>
            </el-form-item>
            <el-form-item label="检查项目" required
              ><el-select
                v-model="form.task"
                allow-create
                filterable
                default-first-option
                :disabled="!!form.id"
                placeholder="选择或输入新项目"
                ><el-option v-for="t in tasks" :key="t" :value="t" /></el-select
            ></el-form-item>
            <el-form-item label="执行周期" required
              ><el-input-number
                v-if="form.unit !== '不定期'"
                v-model="form.period"
                :min="1"
                :max="9999"
                :precision="0" /><el-select v-model="form.unit" style="width: 130px"
                ><el-option
                  v-for="u in ['天', '月', '年', '不定期']"
                  :key="u"
                  :value="u" /></el-select
            ></el-form-item>
            <el-form-item label="下次到期"
              ><el-date-picker v-model="form.due" value-format="YYYY-MM-DD" placeholder="可留空"
            /></el-form-item>
            <el-form-item label="计划启用"
              ><el-switch v-model="form.active" />　<el-checkbox v-model="form.blocking"
                >到期日之后限制预约</el-checkbox
              ></el-form-item
            >
          </template>
          <template v-if="kind === 'done'">
            <el-form-item label="检查项目">{{ form.summary }}</el-form-item>
            <el-table :data="registrationItems" max-height="200" size="small">
              <el-table-column label="仪器" min-width="170"
                ><template #default="{ row }"
                  >{{ row.device.code }} · {{ row.device.name }}</template
                ></el-table-column
              >
              <el-table-column label="本次到期" prop="due" width="110" />
              <el-table-column label="周期" width="100"
                ><template #default="{ row }">{{ cycle(row) }}</template></el-table-column
              >
              <el-table-column v-if="form.result === '合格'" label="预计下次到期" width="130"
                ><template #default="{ row }">{{ nextDue(row) }}</template></el-table-column
              >
            </el-table>
            <el-form-item label="完成日期" required
              ><el-date-picker
                v-model="form.done"
                :disabled="!!form.pendingId"
                value-format="YYYY-MM-DD"
                :disabled-date="future"
            /></el-form-item>
            <el-form-item label="执行人或机构" required
              ><el-input v-model="form.performer" :disabled="!!form.pendingId"
            /></el-form-item>
            <el-form-item label="结果" required
              ><el-radio-group v-model="form.result"
                ><el-radio-button
                  v-for="r in form.pendingId ? ['合格', '不合格'] : ['合格', '不合格', '待确认']"
                  :key="r"
                  :value="r"
                  >{{ r }}</el-radio-button
                ></el-radio-group
              ></el-form-item
            >
            <el-alert
              v-if="form.result === '待确认'"
              type="info"
              :closable="false"
              title="报告返回后，在待确认列表补充报告并确认结果。"
            />
            <el-alert
              v-if="form.result === '不合格'"
              type="warning"
              :closable="false"
              title="在用仪器将转为待放行，暂停新预约。已有预约请协调调整。"
            />
            <el-form-item
              v-if="form.result === '合格'"
              :label="registrationItems.length > 1 ? '统一到期日' : '下次到期'"
              ><el-date-picker
                v-model="form.nextDue"
                value-format="YYYY-MM-DD"
                :placeholder="
                  registrationItems.length > 1 ? '留空按各自周期计算' : '按周期自动计算'
                "
            /></el-form-item>
            <el-form-item label="备注"
              ><el-input v-model="form.notes" type="textarea"
            /></el-form-item>
          </template>
          <el-form-item v-if="kind !== 'plan'" label="附件"
            ><FileUpload
              v-model="form.attachment"
              :max-number="1"
              :accept="['pdf', 'jpg', 'png', 'docx', 'xlsx']"
          /></el-form-item>
        </el-form>
        <template #footer
          ><el-button @click="dialog = false">取消</el-button
          ><el-button
            v-if="kind === 'device' && !['退役', '转移'].includes(form.state)"
            :disabled="saving"
            @click="save('plans')"
            >保存并配置维护计划</el-button
          >
          <el-button
            v-if="kind === 'device' && !form.id"
            :disabled="saving"
            @click="save('another')"
            >保存并继续新增</el-button
          >
          <el-button type="primary" :loading="saving" @click="save()">{{
            kind === 'done' ? '确认登记' : '保存'
          }}</el-button></template
        >
      </el-dialog>
    </ContentWrap>
  </div>
</template>
<script setup lang="ts">
import { useExcelExport } from './excel'
import MaintenanceRecords from './MaintenanceRecords.vue'
import BatchPlans from './BatchPlans.vue'

import request from '@/config/axios'
import { checkPermi } from '@/utils/permission'
import { getSimpleUserList, type UserSimpleRespVO } from '@/api/system/user'
import { getStringDictOptions } from '@/utils/dict'
import { FileUpload } from '@/components/upload'
import QRCode from 'qrcode'
import dayjs from 'dayjs'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/store/modules/user'
type Device = {
  id: number
  code: string
  name: string
  category: string
  owner_id?: number
  secondary_id?: number
  primary_label?: string
  secondary_label?: string
  location?: string
  english_name?: string
  serial_no?: string
  manufacturer?: string
  model?: string
  notes?: string
  attachment?: string
  commissioned_date?: string
  supplier_start?: string
  supplier_end?: string
  grade?: string
  bookable: boolean
  enabled: boolean
  state: string
  source_row?: number
  original_code?: string
  limit_date?: string
  upcoming: number
}
type Plan = {
  pending_id?: number
  last_result?: string
  event_done?: string
  performer?: string
  event_attachment?: string
  event_notes?: string
  id: number
  version: number
  instrument_id: number
  task: string
  unit: string
  period: number
  last_done?: string
  due?: string
  active: boolean
  blocking: boolean
}
type Item = Plan & { device: Device }
const api = '/reagent/instrument-booking/'
const can = checkPermi(['reagent:instrument-booking:maintain'])
const message = useMessage(),
  route = useRoute(),
  user = useUserStore()
const states = ['在用', '停用', '维修', '待放行', '转移', '退役']
const fields = [
  ['code', '仪器编号'],
  ['name', '中文名称'],
  ['englishName', '英文名称'],
  ['model', '型号'],
  ['manufacturer', '生产厂家'],
  ['serialNo', '序列号']
]
const categories = computed(() => getStringDictOptions('reagent_instrument_category'))
const label = (v: string) => categories.value.find((c) => c.value === v)?.label || v
const { mode = 'list' } = defineProps<{ mode?: 'list' | 'care' | 'plans' }>()
const recent = '近期待办'
const dueRange = ref<string[]>([])
const shortcuts = [
  { text: '今天', value: () => [new Date(), new Date()] },
  ...[7, 30].map((n) => ({
    text: '未来' + n + '天',
    value: () => [dayjs().add(1, 'day').toDate(), dayjs().add(n, 'day').toDate()]
  })),
  ...[0, 1].map((offset) => ({
    text: offset ? '下月' : '本月',
    value: () => {
      const month = dayjs().add(offset, 'month')
      return [month.startOf('month').toDate(), month.endOf('month').toDate()]
    }
  }))
]
function changeRange() {
  applyKeyword()
  if (dueRange.value?.length && bucket.value === recent) bucket.value = '全部可登记'
}
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

const planScope = ref('全部计划'),
  detailTab = ref('plans')
const tab = ref<string>(mode),
  keyword = ref(''),
  search = ref(''),
  state = ref(''),
  category = ref(''),
  only = ref(false),
  responsible = ref(''),
  task = ref(''),
  bucket = ref(recent)
const page = ref(1),
  size = ref(20),
  picked = ref<Item[]>([])
const devices = ref<Device[]>([]),
  plans = ref<Plan[]>([]),
  users = ref<UserSimpleRespVO[]>([])
const names = computed(() => new Map(users.value.map((u) => [u.id, u.nickname])))
const owner = (d: Device) => names.value.get(d.owner_id || 0) || d.primary_label || '未分配'
const backup = (d: Device) => names.value.get(d.secondary_id || 0) || d.secondary_label || ''
function personKey(id?: number, label?: string) {
  return id ? 'id:' + id : label?.trim() ? 'name:' + label.trim() : ''
}
const responsibleOptions = computed(() => {
  const people = new Map<string, string>()
  for (const d of devices.value) {
    const primary = personKey(d.owner_id, d.primary_label)
    const secondary = personKey(d.secondary_id, d.secondary_label)
    if (primary) people.set(primary, owner(d))
    if (secondary) people.set(secondary, backup(d))
  }
  const labels = new Set<string>()
  const duplicates = new Set<string>()
  for (const name of people.values()) {
    if (labels.has(name)) duplicates.add(name)
    labels.add(name)
  }
  return [...people]
    .map(([value, name]) => ({
      value,
      label: duplicates.has(name)
        ? name + (value.startsWith('id:') ? ' · ' + value.slice(3) : ' · 导入姓名')
        : name
    }))
    .sort((a, b) => collator.compare(a.label, b.label))
    .concat({ value: 'none', label: '未分配负责人' })
})
function matchesOwner(d: Device) {
  if (!responsible.value) return true
  const keys = [
    personKey(d.owner_id, d.primary_label),
    personKey(d.secondary_id, d.secondary_label)
  ]
  return responsible.value === 'none' ? !keys.some(Boolean) : keys.includes(responsible.value)
}
const terms = computed(() => search.value.toLowerCase().trim().split(/\s+/).filter(Boolean))
const options = computed(() =>
  devices.value.map((d) => ({ value: d.id, label: d.code + ' · ' + d.name, disabled: archived(d) }))
)
const filtered = computed(() =>
  devices.value.filter(
    (d) =>
      (tab.value === 'records' || d.state !== '已删除') &&
      matchesOwner(d) &&
      (!category.value || d.category === category.value) &&
      (!state.value || d.state === state.value) &&
      (!only.value ||
        (d.bookable && d.enabled && d.state === '在用' && delta(d.limit_date) >= 0)) &&
      terms.value.every((term) =>
        [
          d.code,
          d.name,
          d.english_name,
          d.serial_no,
          d.location,
          owner(d),
          backup(d),
          d.model,
          d.manufacturer
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)
      )
  )
)
const care = computed(() => {
  const byId = new Map(devices.value.map((d) => [d.id, d]))
  return plans.value
    .filter((p) => byId.has(p.instrument_id))
    .map((p) => ({ ...p, device: byId.get(p.instrument_id)! }))
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) ||
        (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31') ||
        collator.compare(a.device.code, b.device.code) ||
        collator.compare(a.task, b.task) ||
        a.id - b.id
    )
})
const tasks = computed(() => [
  ...new Set([
    ...getStringDictOptions('reagent_instrument_task').map((o) => o.label),
    ...plans.value.map((p) => p.task)
  ])
])
const cycle = (p: Plan) => (p.unit === '不定期' ? p.unit : '每 ' + p.period + ' ' + p.unit)
const today = ref(dayjs().format('YYYY-MM-DD'))
const delta = (d?: string) => (d ? dayjs(d).diff(dayjs(today.value), 'day') : Infinity)
const tone = (d?: string) => (delta(d) < 0 ? 'danger' : delta(d) <= 7 ? 'warning' : 'info')
const stateTone = (value: string) =>
  value === '在用' ? 'success' : value === '退役' ? 'info' : 'warning'
const archived = (d: Device) => ['转移', '退役', '已删除'].includes(d.state)
const available = (p: Item) => p.active && !archived(p.device)
function planStatus(p: Item) {
  if (archived(p.device)) return '已归档'
  return p.active ? '已启用' : '已暂停'
}
// 停用送检时仍可登记结果，只有在用仪器参与到期提醒。
const tracksDue = (p: Item) => p.active && p.device.state === '在用'
function progress(p: Item) {
  if (archived(p.device)) return '设备已' + p.device.state
  if (p.pending_id) return '待确认'
  if (p.last_result === '不合格') return p.active ? '待复检' : '待复检，计划已暂停'
  if (canRestore(p.device)) return '待恢复使用'

  if (!p.active) return '已暂停'
  if (!tracksDue(p)) return '设备' + p.device.state + '，暂停提醒'
  if (!p.due) return '未设日期'
  const n = delta(p.due)
  return n < 0 ? '逾期 ' + -n + ' 天' : n === 0 ? '今天到期' : '剩余 ' + n + ' 天'
}
const nearest = computed(() => {
  const result = new Map<number, Item>()
  for (const p of care.value)
    if (tracksDue(p) && p.due && !result.has(p.instrument_id)) result.set(p.instrument_id, p)
  return result
})
const buckets = [
  recent,
  '全部可登记',
  '已逾期',
  '即将到期',
  '待确认',
  '待复检',
  '待放行',
  '未设日期'
]
const needsReview = (p: Item) => !!p.pending_id || p.last_result === '不合格'
const canBatchRegister = (p: Item) => available(p) && !p.pending_id
const registerLabel = (p: Item) =>
  p.pending_id
    ? '确认结果'
    : !p.active
      ? '启用计划'
      : p.last_result === '不合格'
        ? '登记复检'
        : '登记'
function matchExecution(p: Item) {
  if (archived(p.device) || (!p.active && !needsReview(p))) return false
  const [start, end] = dueRange.value || []
  if (start && end && (!p.due || p.due < start || p.due > end)) return false
  const days = delta(p.due)
  switch (bucket.value) {
    case '待确认':
      return !!p.pending_id
    case '待复检':
      return p.last_result === '不合格'
    case '待放行':
      return p.device.state === '待放行'
    case '未设日期':
      return !p.due
    case '已逾期':
      return !needsReview(p) && tracksDue(p) && days < 0
    case '即将到期':
      return !needsReview(p) && tracksDue(p) && days >= 0 && days <= 7
    case recent:
      return (
        needsReview(p) ||
        (canRestore(p.device) &&
          plansByDevice.value.get(p.instrument_id)?.find(available)?.id === p.id) ||
        (tracksDue(p) && days <= 7)
      )
    default:
      return true
  }
}
const matchingPlans = computed(() => {
  const ids = new Set(filtered.value.map((d) => d.id))
  return care.value.filter((p) => {
    if (!ids.has(p.instrument_id) || (task.value && task.value !== p.task)) return false
    if (tab.value === 'care') return matchExecution(p)
    return planScope.value === '全部计划' || planStatus(p) === planScope.value
  })
})
const showMissing = computed(() => tab.value === 'plans' && planScope.value === '未配置')
watch(state, (value) => {
  if (value && value !== '在用') only.value = false
})
function supplierPeriod(d: Device) {
  if (!d.supplier_start && !d.supplier_end) return '未填写'
  return [d.supplier_start || '起始日期未知', d.supplier_end || '到期日期未知'].join(' 至 ')
}
function bookingStatus(d: Device) {
  if (!d.bookable) return '未开放预约'
  if (!d.enabled || d.state !== '在用') return '暂停预约'
  if (d.limit_date && delta(d.limit_date) < 0) return '维护逾期，暂停预约'
  return d.limit_date ? '可约至 ' + d.limit_date : '开放预约'
}
function maintenanceSummary(d: Device) {
  if (archived(d)) return '已归档'
  const list = plansByDevice.value.get(d.id) || []
  const active = list.filter(available)
  const labels: string[] = []
  const add = (n: number, label: string) => {
    if (n) labels.push(n + ' 项' + label)
  }
  add(list.filter((p) => p.pending_id).length, '待确认')
  add(list.filter((p) => p.last_result === '不合格').length, '待复检')
  const tracked = active.filter((p) => tracksDue(p) && !needsReview(p))
  add(tracked.filter((p) => delta(p.due) < 0).length, '逾期')
  add(tracked.filter((p) => delta(p.due) >= 0 && delta(p.due) <= 7).length, '近期到期')
  add(tracked.filter((p) => !p.due && p.unit !== '不定期').length, '未设日期')
  if (labels.length) return labels.join(' · ')
  if (!active.length) return '已暂停'
  return d.state === '在用' ? '正常 · ' + active.length + ' 项' : '暂停提醒'
}
const copyTarget = ref<Device>()
function openCopy(device: Device) {
  copyTarget.value = device
  batchOpen.value = true
}
function closeBatch() {
  batchOpen.value = false
  copyTarget.value = undefined
}
const chosen = ref<Device[]>([])
const batchOpen = ref(false)
function batchSaved() {
  closeBatch()
  return load()
}
const editablePicked = computed(() => picked.value.filter((p) => !archived(p.device)))
const batchSelected = computed(() =>
  showMissing.value
    ? chosen.value
    : [...new Map(editablePicked.value.map((p) => [p.instrument_id, p.device])).values()]
)
const batchFiltered = computed(() => {
  if (showMissing.value) return missing.value
  return [...new Map(matchingPlans.value.map((p) => [p.instrument_id, p.device])).values()]
})
const missing = computed(() => {
  const configured = new Set(
    plans.value.filter((p) => !task.value || task.value === p.task).map((p) => p.instrument_id)
  )
  return filtered.value.filter((d) => !['退役', '转移'].includes(d.state) && !configured.has(d.id))
})
const missingPage = computed(() => paginate(missing.value))
const candidates = computed(() =>
  showMissing.value
    ? missing.value
    : filtered.value.filter((d) => !['退役', '转移'].includes(d.state))
)
const rows = computed(() =>
  tab.value === 'list' ? filtered.value : showMissing.value ? missing.value : matchingPlans.value
)
function paginate<T>(list: T[]) {
  return list.slice((page.value - 1) * size.value, page.value * size.value)
}
const devicePage = computed(() => paginate(filtered.value))
const groupByDevice = computed(() => tab.value === 'plans' && !showMissing.value)
const ledgerSelection = ref<Device[]>([])
function indexPlans(items: Item[]) {
  const byDevice = new Map<number, Item[]>()
  for (const plan of items) {
    const group = byDevice.get(plan.instrument_id)
    if (group) group.push(plan)
    else byDevice.set(plan.instrument_id, [plan])
  }
  return byDevice
}
const plansByDevice = computed(() => indexPlans(care.value))
const currentPlans = computed(() =>
  current.value ? plansByDevice.value.get(current.value.id) || [] : []
)
const planGroups = computed(() => {
  const byDevice = indexPlans(matchingPlans.value)
  return filtered.value
    .map((device) => byDevice.get(device.id))
    .filter((group): group is Item[] => !!group)
})
const pageGroups = computed(() => paginate(planGroups.value))
const groupRows = computed(() =>
  pageGroups.value.map((items) => ({
    id: items[0].instrument_id,
    device: items[0].device,
    items,
    summary: items.map((p) => p.task).join('、')
  }))
)
function selectGroups(groups: { items: Item[] }[]) {
  picked.value = groups.flatMap((g) => g.items)
}
const planPage = computed(() => paginate(matchingPlans.value))
function canRestore(d: Device) {
  return d.state === '待放行' && !(plansByDevice.value.get(d.id) || []).some(needsReview)
}
async function restore(d: Device) {
  await message.confirm('确认 ' + d.code + ' 已完成检查并恢复在用？')
  await request.post({ url: api + 'restore', params: { instrumentId: d.id } })
  await load()
  message.success('已恢复在用')
}
watch(
  [tab, planScope, search, state, category, only, responsible, dueRange, task, bucket, size],
  () => {
    page.value = 1

    chosen.value = []
    picked.value = []
  }
)
const personKeyword = ref('')
const historyFilter = reactive({ range: [] as string[], task: '', result: '', person: '' })
function applyKeyword() {
  search.value = keyword.value.trim()
  historyFilter.person = personKeyword.value.trim()
  page.value = 1
}
function searchOnEnter(event: Event) {
  if (event instanceof KeyboardEvent && event.isComposing) return
  event.preventDefault()
  void runSearch()
}
async function runSearch() {
  if (loading.value) return
  applyKeyword()
  await load()
}
function reset() {
  keyword.value = ''
  personKeyword.value = ''
  Object.assign(historyFilter, { range: [], task: '', result: '', person: '' })
  page.value = 1
  planScope.value = '全部计划'
  search.value = state.value = category.value = task.value = ''
  bucket.value = recent
  only.value = false
  responsible.value = ''
  dueRange.value = []
  void load()
}
const loading = ref(false),
  saving = ref(false),
  dialog = ref(false),
  show = ref(false),
  title = ref(''),
  kind = ref('')
const form = ref<Record<string, any>>({})
const current = ref<Device>(),
  events = ref<Record<string, unknown>[]>([]),
  historyRows = ref<Record<string, unknown>[]>([]),
  qr = ref('')
const safe = (url?: string) => !!url && /^(https?:\/\/|\/[^/])/i.test(url)
const future = (d: Date) => dayjs(d).isAfter(dayjs(), 'day')
let loadId = 0
async function load() {
  today.value = dayjs().format('YYYY-MM-DD')
  const id = ++loadId
  loading.value = true
  try {
    const [ds, ps, us] = await Promise.all([
      request.get<Device[]>({
        url: api + 'instruments',
        params: { inventory: true, history: mode === 'care' }
      }),
      request.get<Plan[]>({ url: api + 'plans' }),
      getSimpleUserList()
    ])
    if (id !== loadId) return
    devices.value = ds.sort(
      (a, b) =>
        Number(a.state === '退役') - Number(b.state === '退役') ||
        Number(archived(a)) - Number(archived(b)) ||
        collator.compare(a.code, b.code) ||
        a.id - b.id
    )
    plans.value = ps
    users.value = us
    if (recordList.value) await recordList.value.load()
    if (show.value && current.value) {
      const d = ds.find((d) => d.id === current.value?.id)
      if (d) await detail(d)
    }
  } finally {
    if (id === loadId) loading.value = false
  }
}
async function detail(d: Device, initialTab?: string) {
  if (!show.value) detailTab.value = initialTab || (tab.value === 'records' ? 'records' : 'plans')
  current.value = d
  events.value = []
  historyRows.value = []
  qr.value = ''
  show.value = true
  const params = { instrumentId: d.id }
  const [es, hs, img] = await Promise.all([
    request.get<Record<string, unknown>[]>({ url: api + 'events', params }),
    request.get<Record<string, unknown>[]>({ url: api + 'history', params }),
    QRCode.toDataURL(window.location.href.split('?')[0] + '?instrumentId=' + d.id)
  ])
  if (current.value?.id === d.id) {
    events.value = es
    historyRows.value = hs
    qr.value = img
  }
}
async function deleteInstrument(d: Device) {
  if (Number(d.upcoming) > 0)
    return message.warning('该仪器还有 ' + d.upcoming + ' 条未结束的预约，请先取消或提前结束')
  const count = plansByDevice.value.get(d.id)?.length || 0
  await message.confirm(
    '确认删除仪器「' +
      d.code +
      ' · ' +
      d.name +
      '」？将一并删除全部维护计划（当前 ' +
      count +
      ' 项），保留历史预约和维护记录。'
  )
  await request.delete({ url: api + 'instrument/' + d.id })
  if (current.value?.id === d.id) show.value = false
  await load()
  message.success('仪器已删除')
}
async function deletePlan(p: Item) {
  if (p.last_done || p.last_result)
    return message.warning('已有执行记录，请编辑计划并关闭计划启用开关')
  const effect = p.blocking && p.active ? '同时移除此计划的预约限制。' : ''
  await message.confirm('确认删除「' + p.device.code + '」的「' + p.task + '」计划？' + effect)
  await request.delete({
    url: api + 'plan/' + p.id,
    params: { instrumentId: p.instrument_id, version: p.version }
  })
  await load()
  message.success('维护计划已删除')
}
function edit(d?: Device) {
  kind.value = 'device'
  title.value = d ? '编辑仪器' : '新增仪器'
  form.value = d
    ? {
        ...d,
        englishName: d.english_name,
        ownerId: d.owner_id,
        secondaryId: d.secondary_id,
        serialNo: d.serial_no,
        commissioned: d.commissioned_date,
        supplierStart: d.supplier_start,
        supplierEnd: d.supplier_end,
        attachment: d.attachment || ''
      }
    : { state: '在用', bookable: false, attachment: '' }
  dialog.value = true
}
const templates = computed(() => {
  const ids = new Set(form.value.instruments || [])
  const cats = new Set(devices.value.filter((d) => ids.has(d.id)).map((d) => d.category))
  const unique = new Map<string, Item>()
  for (const p of care.value) {
    if (!available(p) || (cats.size && !cats.has(p.device.category))) continue
    unique.set(JSON.stringify([p.device.category, p.task, p.period, p.unit, p.blocking]), p)
  }
  return [...unique.values()]
})
function applyTemplate(id: number) {
  const p = templates.value.find((p) => p.id === id)
  if (p)
    Object.assign(form.value, {
      task: p.task,
      period: p.period,
      unit: p.unit,
      blocking: p.blocking
    })
}
function configure(p?: Item, ids?: number[]) {
  kind.value = 'plan'
  title.value = p ? '设置维护计划' : '新增维护计划'
  form.value = p
    ? { ...p, instruments: [p.instrument_id] }
    : {
        instruments: ids || (showMissing.value ? chosen.value.map((d) => d.id) : []),
        task: task.value || undefined,
        unit: '月',
        period: 12,
        blocking: false,
        active: true
      }
  dialog.value = true
}
const mixedTasks = computed(() => new Set(picked.value.map((p) => p.task)).size > 1)
const registrationItems = ref<Item[]>([])
function nextDue(p: Item) {
  if (form.value.nextDue) return form.value.nextDue
  if (!form.value.done || p.unit === '不定期') return '—'
  const unit = p.unit === '天' ? 'day' : p.unit === '月' ? 'month' : 'year'
  return dayjs(form.value.done).add(p.period, unit).format('YYYY-MM-DD')
}
function register(items: Item[]) {
  if (items.length === 1 && !items[0].active && !items[0].pending_id) {
    configure(items[0])
    return
  }
  if (new Set(items.map((p) => p.task)).size !== 1) return message.warning('请勾选同一检查项目')
  registrationItems.value = [...items]
  kind.value = 'done'
  const pending = items[0].pending_id ? items[0] : undefined
  title.value = pending ? '确认维护结果' : '登记检查维护'
  form.value = {
    targets: items.map(({ id, version }) => ({ id, version })),
    summary: items[0].task + ' · ' + items.length + ' 台仪器',
    pendingId: pending?.pending_id,
    done: pending?.event_done || dayjs().format('YYYY-MM-DD'),
    performer: pending?.performer || user.getUser.nickname,
    notes: pending?.event_notes,
    attachment: pending?.event_attachment || ''
  }
  dialog.value = true
}
async function save(after?: 'plans' | 'another') {
  const data = { ...form.value }
  if (
    kind.value === 'device' &&
    data.supplierStart &&
    data.supplierEnd &&
    data.supplierStart > data.supplierEnd
  )
    return message.warning('维保到期日期不能早于开始日期')
  if (kind.value === 'device' && (!data.code?.trim() || !data.name?.trim() || !data.category))
    return message.warning('请填写编号、名称和分类')
  if (kind.value === 'plan' && (!data.instruments.length || !data.task?.trim() || !data.period))
    return message.warning('请选择仪器并填写项目和周期')
  if (kind.value === 'done' && (!data.done || !data.result || !data.performer?.trim()))
    return message.warning('请填写日期、执行人和结果')
  if (kind.value === 'done' && data.result !== '合格') data.nextDue = null
  if (kind.value === 'plan' && data.instruments.length > 1)
    await message.confirm(
      '确认向 ' + data.instruments.length + ' 台仪器添加“' + data.task + '”计划？'
    )
  saving.value = true
  try {
    const result = await request.post<number | boolean>({
      url:
        api +
        (kind.value === 'device' ? 'instrument' : kind.value === 'plan' ? 'plan' : 'complete'),
      data
    })
    message.success(
      kind.value === 'plan' && !data.id
        ? '新增 ' + result + ' 条，跳过重复 ' + (data.instruments.length - Number(result)) + ' 条'
        : '已保存'
    )
    dialog.value = false
    await load()
    if (after === 'another') {
      edit()
      Object.assign(form.value, {
        category: data.category,
        location: data.location,
        ownerId: data.ownerId,
        secondaryId: data.secondaryId
      })
    }
    if (after === 'plans') {
      const device = devices.value.find((d) => d.id === result)
      if (!device) return
      detailTab.value = 'plans'
      void detail(device)
      if (!plansByDevice.value.has(device.id)) configure(undefined, [device.id])
    }
  } finally {
    saving.value = false
  }
}
const { exporting, exportExcel } = useExcelExport()
const recordList = ref<InstanceType<typeof MaintenanceRecords>>()
const exportCount = computed(() =>
  tab.value === 'records' ? recordList.value?.count : rows.value.length
)
const exportUnit = '台仪器'
const selectedCount = computed(() =>
  tab.value === 'list'
    ? ledgerSelection.value.length
    : showMissing.value
      ? chosen.value.length
      : new Set(picked.value.map((p) => p.instrument_id)).size
)
function exportRows(scope = 'all') {
  const selected = scope === 'selected'

  if (tab.value === 'records') {
    if (recordList.value) return exportExcel(recordList.value.report())
    return
  }
  if (showMissing.value)
    return exportExcel({
      title: '未配置维护计划',
      columns: ['仪器编号', '仪器名称', '分类', '位置', '负责人', '设备状态', '缺少的计划'],
      rows: (selected ? chosen.value : missing.value).map((d) => [
        d.code,
        d.name,
        label(d.category),
        d.location,
        owner(d),
        d.state,
        task.value || '尚无计划'
      ])
    })
  if (tab.value === 'list') {
    const devicesToExport = selected ? ledgerSelection.value : filtered.value
    const details = devicesToExport.flatMap((d) => plansByDevice.value.get(d.id) || [])
    return exportExcel({
      sheets: [matrixReport(details, devicesToExport), planReport(details)],
      title: '仪器台账',
      columns: [
        '仪器编号',
        '仪器名称',
        '英文名称',
        '分类',
        '管理等级',
        '型号',
        '生产厂家',
        '序列号',
        '位置',
        '主要负责人',
        '第二负责人',
        '启用日期',
        '供应商维保开始日期',
        '供应商维保到期日期',
        '设备状态',
        '参与预约',
        '维护计划数',
        '维护项目',
        '最近到期',
        '备注',
        '档案附件',
        '原始编号'
      ],
      rows: devicesToExport.map((d) => [
        d.code,
        d.name,
        d.english_name,
        label(d.category),
        d.grade,
        d.model,
        d.manufacturer,
        d.serial_no,
        d.location,
        owner(d),
        backup(d),
        d.commissioned_date,
        d.supplier_start,
        d.supplier_end,
        d.state,
        d.bookable ? '是' : '否',
        plansByDevice.value.get(d.id)?.length || 0,
        plansByDevice.value
          .get(d.id)
          ?.map((p) => p.task)
          .join('、') || '未配置',
        nearest.value.get(d.id)?.due,
        d.notes,
        d.attachment,
        d.original_code
      ])
    })
  }
  const items = groupByDevice.value ? planGroups.value.flat() : matchingPlans.value
  const ids = new Set(picked.value.map((p) => p.id))
  const exported = selected ? items.filter((p) => ids.has(p.id)) : items
  if (groupByDevice.value) {
    const devices = [...new Map(exported.map((p) => [p.instrument_id, p.device])).values()]
    return exportExcel({ ...matrixReport(exported, devices), sheets: [planReport(exported)] })
  }
  return exportExcel(planReport(exported))
}
function matrixReport(items: Item[], devices: Device[]) {
  const projects = [...new Set(items.map((p) => p.task))].sort(collator.compare)
  const index = indexPlans(items)
  return {
    title: '维护到期汇总',
    columns: ['仪器编号', '仪器名称', '分类', '负责人', '设备状态', ...projects],
    rows: devices.map((d) => {
      const plans = new Map(index.get(d.id)?.map((p) => [p.task, p]))
      return [
        d.code,
        d.name,
        label(d.category),
        owner(d),
        d.state,
        ...projects.map((task) => {
          const plan = plans.get(task)
          if (!plan) return null
          if (!available(plan)) return planStatus(plan)
          return plan.due || '未设日期'
        })
      ]
    })
  }
}
function planReport(items: Item[]) {
  return {
    title: tab.value === 'care' ? '维护登记清单' : '维护计划',
    columns: [
      '仪器编号',
      '仪器名称',
      '分类',
      '位置',
      '负责人',
      '检查项目',
      '周期',
      '上次完成',
      '下次到期',
      '进度',
      tab.value === 'care' ? '计划启用' : '计划状态',
      '逾期限制预约',
      '设备状态'
    ],
    rows: items.map((p) => [
      p.device.code,
      p.device.name,
      label(p.device.category),
      p.device.location,
      owner(p.device),
      p.task,
      cycle(p),
      p.last_done,
      p.due,
      progress(p),
      tab.value === 'care' ? (p.active ? '是' : '否') : planStatus(p),
      p.blocking ? '是' : '否',
      p.device.state
    ])
  }
}
function openRecordDevice(id: number) {
  const d = devices.value.find((d) => d.id === id)
  if (d) void detail(d)
}
let activated = false
onActivated(() => {
  if (activated) void load()
  activated = true
})
onMounted(async () => {
  await load()
  const d = devices.value.find((d) => d.id === Number(route.query.instrumentId))
  if (d) await detail(d)
})
</script>
<style scoped>
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 12px 0;
}

.plan-details {
  padding: 0 36px 8px;
}
.inventory-query {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}
.inventory-query :deep(.el-form-item) {
  margin: 0;
}
.inventory-query :deep(.el-form-item__label) {
  padding-right: 8px;
}
.inventory-actions {
  margin: 0 0 8px;
  color: var(--el-text-color-secondary);
}
.tools :deep(.el-button + .el-button) {
  margin-left: 0;
}
.grow {
  flex: 1;
}
.sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 0 12px;
}
.fields .section,
.fields .el-alert {
  grid-column: 1 / -1;
  margin-bottom: 15px;
}
.fields .section {
  padding: 6px 12px;
  background: var(--el-fill-color-light);
}
.fields :deep(.el-date-editor) {
  width: 100%;
}
.el-pagination {
  margin-top: 14px;
  flex-wrap: wrap;
}
</style>
