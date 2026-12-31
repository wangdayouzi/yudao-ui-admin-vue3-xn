// Run from the Web repository with node --test scripts/quality-regression.cjs.
// Compile the real Vue scripts and templates and exercise their state without a live backend.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const vue = require('vue')
const { parse, compileScript, compileTemplate } = require('vue/compiler-sfc')

const root = path.resolve(__dirname, '../src/views/quality')
const read = (name) => fs.readFileSync(path.resolve(root, name), 'utf8')
const noop = () => {}

function harness(api = {}, tenant = 1) {
  const messages = []
  const provided = new Map()
  const mounted = []
  const activated = []
  const deactivated = []
  const events = new EventTarget()
  const switchTenant = (id, event = 'tenant:change') => {
    tenant = id
    events.dispatchEvent(new Event(event))
  }
  const runtime = {
    ...vue,
    nextTick: noop,
    provide: (k, v) => provided.set(k, v),
    inject: (k) => provided.get(k) ?? (k.description === 'quality-tenant' ? () => true : undefined),
    onMounted: (fn) => mounted.push(fn),
    onActivated: (fn) => activated.push(fn),
    onBeforeUnmount: noop,
    onDeactivated: (fn) => deactivated.push(fn),
    window: Object.assign(events, {
      isSecureContext: true,
      showDirectoryPicker: api.showDirectoryPicker || noop
    })
  }
  const deps = {
    vue,
    dayjs: require('dayjs'),
    'element-plus': {
      ElMessage: { success: api.success || noop, warning: (m) => messages.push(m) },
      ElMessageBox: { confirm: api.confirm || (() => Promise.resolve()), prompt: api.prompt }
    },
    '@/store/modules/user': { useUserStore: () => ({ getUser: { id: 10 } }) },
    '@/utils/auth': { getTenantId: () => api.homeTenantId ?? 1, getVisitTenantId: () => tenant },
    '@/utils/permission': { checkPermi: api.checkPermi || (() => true) },
    '@/config/axios': {
      get: api.get,
      post: api.post,
      upload: api.upload,
      download: api.download,
      cancelRequest: api.cancelRequest || noop
    },
    '@/hooks/web/useEmitt': {
      useEmitt: ({ name, callback }) => events.addEventListener(name, callback)
    },
    '@/hooks/web/useClipboard': { useClipboard: () => ({ copy: api.copy }) },
    '@/utils/download': { file: api.saveFile },
    '@/api/system/user': { getSimpleUserList: api.getSimpleUserList }
  }
  function compile(source) {
    const code = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true
      }
    }).outputText
    const result = {}
    const imports =
      'const {ref, computed, shallowRef, nextTick, provide, inject, onMounted, onActivated, onBeforeUnmount, onDeactivated, window} = runtime;'
    new Function('exports', 'require', 'runtime', imports + code)(
      result,
      (name) => deps[name] || {},
      runtime
    )
    return result
  }
  deps['@/api/quality'] = { ...compile(read('../../api/quality/index.ts')), ...api }
  deps['../projectNumber'] = deps['./projectNumber'] = compile(read('projectNumber.ts'))
  deps['../replyTiming'] = deps['./replyTiming'] = compile(read('replyTiming.ts'))
  deps['../replyScope'] = deps['./replyScope'] = compile(read('replyScope.ts'))
  deps['../useQualityTenant'] = deps['./useQualityTenant'] = compile(read('useQualityTenant.ts'))
  deps['../useQualityPlatforms'] = compile(read('useQualityPlatforms.ts'))
  const users = compile(read('useQualityUsers.ts'))
  deps['../useQualityUsers'] = deps['./useQualityUsers'] = users
  const archive = (deps['./reportArchive'] = compile(read('review/reportArchive.ts')))
  function component(name, props = {}, emit = noop) {
    // 单独挂载抽屉时模拟父页面提供的回复人目录，人员权限用例使用真实 provider。
    if (name === 'review/ReportDrawer' && !provided.has(users.qualityUsersKey)) {
      provided.set(users.qualityUsersKey, {
        loadResponders: async () => true,
        canRespond: (id) => id != null
      })
    }
    const filename = name + '.vue'
    const { descriptor, errors } = parse(read(filename), { filename })
    assert.deepEqual(errors, [])
    const script = compileScript(descriptor, { id: 'qc' })
    const template = compileTemplate({
      id: 'qc',
      filename,
      source: descriptor.template.content,
      compilerOptions: { bindingMetadata: script.bindings }
    })
    assert.deepEqual(template.errors, [])
    const view = compile(script.content).default
    return vue.proxyRefs(
      view.setup({ platforms: [{ value: 'IMMUNE' }], ...props }, { expose: noop, emit })
    )
  }
  return {
    component,
    messages,
    archive,
    mounted,
    activated,
    deactivated,
    users,
    quality: deps['@/api/quality'],
    scope: deps['./replyScope'],
    switchTenant
  }
}

test('QC changes show both row positions and translate only category codes', () => {
  const table = harness().component('review/ChangeTable', { rows: [] })
  assert.equal(table.position({ beforeNo: 2, afterNo: 1 }), '第 2 条 → 第 1 条')
  assert.equal(table.position({ afterNo: 1 }), '第 1 条')
  assert.equal(table.position({ beforeNo: 3 }), '第 3 条')
  assert.equal(table.position({ beforeNo: 3, afterNo: 3 }), '第 3 条')
  assert.equal(table.position({}), '')
  assert.equal(table.show('REPORT', '类别'), '报告')
  assert.equal(table.show('OTHER', '分类'), '其他')
  assert.equal(table.show('REPORT', '回复'), 'REPORT')
  assert.equal(table.show('OTHER', '审核内容'), 'OTHER')
  assert.equal(table.show('constructor', '发现描述'), 'constructor')
  assert.equal(
    table.show({ 分类: 'REPORT', 发现描述: 'OTHER', 回复: 'FOLDER' }, '整行'),
    '分类：报告\n发现描述：OTHER\n回复：FOLDER'
  )
})

test('changing tenants cancels old QC work and ignores delayed confirmation, lists and users', async () => {
  const canceled = []
  const posts = []
  let accept
  const h = harness(
    {
      cancelRequest: (key) => canceled.push(key),
      confirm: () => new Promise((resolve) => (accept = resolve)),
      getReview: async (path) =>
        path === 'get'
          ? { review: { lockVersion: 3 }, version: { snapshot: { form: {} } } }
          : { list: [{ id: 10, reviewId: 10, baseId: 'A' }], total: 1 },
      getSimpleUserList: async () => [{ id: 1, nickname: '原回复人' }],
      getPlatforms: async () => [{ value: 'ORIGINAL' }],
      writeReview: async (action) => posts.push(action)
    },
    124
  )
  const page = h.component('review/index')
  const drawer = h.component('review/ReportDrawer')
  const project = h.component('ProjectSelect')
  const user = h.component('QualityUserSelect')
  const calls = h.mounted.map((fn) => fn())
  calls.push(project.load('', 1), drawer.open({ reviewId: 10 }))
  calls.push(page.remind({ reviewId: 10, allowedActions: ['remind'] }))
  h.switchTenant(124, 'storage')
  assert.equal(page.tenantActive, true)
  h.switchTenant(1)
  accept()
  await Promise.all(calls)
  assert.deepEqual(canceled, ['quality:1:124'])
  assert.equal(page.tenantActive, false)
  assert.deepEqual(posts, [])
  assert.deepEqual(page.rows, [])
  assert.deepEqual(page.platforms, [])
  assert.deepEqual(project.list, [])
  assert.deepEqual(user.visibleOptions, [])
  assert.equal(drawer.visible, false)
  h.switchTenant(124)
  assert.equal(page.tenantActive, false)
})

test('cross-tab tenant changes stop exports and pending folder selections', async () => {
  const files = []
  const h = harness({
    showDirectoryPicker: async () => mockArchiveDirectory().root,
    archiveFile: async () => files.push('archive'),
    download: async () => new Blob(['PK-mock']),
    saveFile: (_, name) => files.push(name)
  })
  const page = h.component('review/index')
  const archive = h.component('review/ArchiveDialog')
  archive.manifest = { items: [{ filename: 'A', directory: ['1'] }] }
  const tasks = [
    h.quality.downloadReport('docx', { reportNo: 'A-QC-P001', versionNo: 1 }),
    h.quality.excel({}),
    archive.start()
  ]
  h.switchTenant(124, 'storage')
  await Promise.all(tasks)
  assert.equal(page.tenantActive, false)
  assert.equal(archive.stopped, true)
  assert.deepEqual(files, [])
})

test('QC saves the same new draft once on retry, sends no signatures and skips weekends', async () => {
  const attempts = []
  const { component } = harness({
    writeReview: async (action, body) => {
      attempts.push({ action, body })
      if (attempts.length === 1) throw Error('timeout')
      return { reviewId: 4, draftId: 8, lockVersion: 1 }
    }
  })
  const drawer = component('review/ReportDrawer')
  await drawer.open()
  assert.equal(drawer.replyDeadline('2026-12-25'), '2027-01-01')
  assert.equal(drawer.replyDeadline('2026-12-26'), '2027-01-01')
  assert.equal(drawer.form.qcUserId, 10)
  Object.assign(drawer.form, { baseId: 'A', sdUserId: 20, platformCode: 'IMMUNE' })
  drawer.form.items[0].content = '审核'
  await drawer.chooseFinding(true)
  assert.deepEqual(drawer.form.response.userIds, [])
  drawer.form.response.userIds = [20]
  drawer.changeSD(21)
  assert.deepEqual(drawer.form.response.userIds, [20])
  Object.assign(drawer.form.findings[0], {
    itemKey: drawer.form.items[0].itemKey,
    description: '发现',
    reply: '历史',
    replyAuthorId: 11,
    expectedDate: '2027-02-03',
    overdueReason: '不能由 QC 预填',
    firstAnsweredAt: '2026-12-27 16:32:00',
    overdueMode: 'OVERDUE',
    adjustmentReason: '不能通过常规修改提交'
  })
  drawer.syncTypes()
  await assert.rejects(drawer.save(false), /timeout/)
  await drawer.save(false)
  assert.equal(attempts.length, 2)
  assert.ok(attempts[0].body.requestId)
  assert.equal(attempts[0].body.requestId, attempts[1].body.requestId)
  assert.deepEqual(Object.keys(attempts[0].body.form.findings[0]).sort(), [
    'description',
    'findingKey',
    'findingType',
    'itemKey'
  ])
  const visitor = harness({}, 124).component('review/ReportDrawer')
  await visitor.open()
  assert.equal(visitor.form.qcUserId, undefined)
})

function reviewDetail({ draftId, versionId }, lockVersion, templateVersion, overrides = {}) {
  return {
    review: {
      status: draftId ? 'DRAFT' : 'CONFIRMED',
      lockVersion,
      reportNo: draftId ? null : 'A-QC-P001',
      current: draftId ? null : 42
    },
    version: {
      id: draftId || versionId || 42,
      status: draftId ? 'EDITING' : versionId ? 'SUPERSEDED' : 'EFFECTIVE',
      number: draftId ? 0 : 1,
      templateVersion,
      snapshot: {
        form: {
          baseId: 'A',
          sdUserId: 20,
          qcUserId: 21,
          platformCode: 'IMMUNE',
          reviewDate: '2026-12-25',
          sentDate: '2026-12-25',
          dueDate: '2027-01-01',
          items: [{ itemType: 'DTS', content: '分析批' }],
          hasFinding: false,
          findings: [],
          ...overrides
        }
      }
    }
  }
}

test('changing the SD on a submitted report leaves its designated responders intact', async () => {
  const writes = []
  const { component } = harness({
    getReview: async (action, query) =>
      action === 'responder-ids'
        ? [20, 23]
        : reviewDetail(query, 4, 'tpl3', {
            baseId: '0001-Test',
            hasFinding: true,
            items: [{ itemKey: 'a', itemType: 'DTS', content: '分析批' }],
            findings: [
              { findingKey: 'f', itemKey: 'a', findingType: 'DTS', description: '核对日期' }
            ],
            response: { userIds: [20], required: true }
          }),
    writeReview: async (action, body) => writes.push({ action, body })
  })
  const drawer = component('review/ReportDrawer')
  await drawer.open({ reviewId: 10, versionId: 42, status: 'CONFIRMED', lockVersion: 4 }, true)
  drawer.changeSD(23)
  await drawer.save(true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].action, 'update-confirmed')
  const form = writes[0].body.form
  assert.equal(form.sdUserId, 23)
  assert.deepEqual(form.response.userIds, [20])
  assert.equal(form.baseId, '0001-Test')
  assert.equal('projectId' in form, false)
})

test('confirmed reports ignore old draft ids, edit only the effective version and keep history read-only', async () => {
  const reads = []
  const writes = []
  const { component, messages } = harness({
    getSimpleUserList: async () => [{ id: 20, nickname: '专题负责人' }],
    getReview: async (action, query) => {
      if (action === 'responder-ids') return [20]
      assert.equal(action, 'get')
      reads.push(query)
      return reviewDetail(query, 4, 'tpl2')
    },
    writeReview: async (action, body) => writes.push({ action, body })
  })
  const page = component('review/index')
  const drawer = component('review/ReportDrawer')
  const row = {
    reviewId: 10,
    status: 'CONFIRMED',
    reportNo: 'A-QC-P001',
    versionId: 42,
    lockVersion: 4,
    draftId: 77,
    editorId: 10,
    allowedActions: ['revise', 'confirm', 'discard', 'delete']
  }
  assert.equal(page.canDeleteDraft(row), false)
  await page.deleteDraft(row)
  await drawer.submitDraft(row)
  assert.deepEqual(reads, [])
  await drawer.open(row, true)
  assert.deepEqual(reads, [{ reviewId: 10 }])
  drawer.form.items[0].content = '修改审核内容'
  await drawer.save(true)
  assert.equal(writes.length, 1)
  const { action, body } = writes[0]
  assert.equal(action, 'update-confirmed')
  assert.equal(body.reviewId, 10)
  assert.equal(body.versionId, 42)
  assert.equal(body.lockVersion, 4)
  assert.equal(body.form.items[0].content, '修改审核内容')
  assert.equal(Object.hasOwn(body, 'draftId'), false)
  await drawer.open({ ...row, lockVersion: 3 }, true)
  assert.equal(drawer.visible, false)
  assert.match(messages.at(-1), /报告已更新/)
  await drawer.open(row, false, 33)
  assert.deepEqual(reads.at(-1), { reviewId: 10, versionId: 33 })
  assert.equal(drawer.readonly, true)
  await drawer.save(true)
  assert.equal(writes.length, 1)
})

test('initial drafts still allow editing, list submission, owner deletion and admin deletion with a reason', async () => {
  const writes = []
  const { component } = harness({
    getSimpleUserList: async () => [{ id: 20, nickname: '专题负责人' }],
    getReview: async (action, query) => {
      if (action === 'responder-ids') return [20]
      if (action === 'page') return { list: [], total: 0 }
      assert.deepEqual(query, { reviewId: 10, draftId: 12 })
      return reviewDetail(query, 5, 'tpl2')
    },
    writeReview: async (action, body) => {
      writes.push({ action, body })
      return { reviewId: 10, draftId: 12, lockVersion: 6, reportNo: 'A-QC-P001' }
    },
    prompt: async (_, title) => {
      assert.equal(title, '删除草稿')
      return { value: '代删重复草稿' }
    }
  })
  const page = component('review/index')
  const drawer = component('review/ReportDrawer')
  const row = {
    reviewId: 10,
    draftId: 12,
    editorId: 10,
    lockVersion: 5,
    status: 'DRAFT',
    allowedActions: ['update', 'delete', 'confirm']
  }
  await drawer.open(row, true)
  await drawer.save(false)
  await drawer.submitDraft(row)
  assert.equal(drawer.confirmVisible, true)
  await drawer.confirm()
  await page.deleteDraft({ ...row, allowedActions: ['update'] })
  await page.deleteDraft(row)
  await page.deleteDraft({ ...row, editorId: 20 })
  assert.deepEqual(
    writes.map(({ action }) => action),
    ['save-draft', 'confirm', 'discard-draft', 'discard-draft']
  )
  for (const { body } of writes) {
    assert.equal(body.draftId, 12)
    assert.equal(Object.hasOwn(body, 'versionId'), false)
  }
  assert.equal(writes[2].body.reason, '')
  assert.equal(writes[3].body.reason, '代删重复草稿')
})

test('QC record submission uses the visited tenant for new reports and the pinned built-in template for history', async () => {
  for (const [homeTenantId, visit, days] of [
    [123, null, 10],
    [124, null, 7],
    [1, '123', 10],
    [123, 124, 7]
  ]) {
    const drawer = harness({ homeTenantId }, visit).component('review/ReportDrawer')
    await drawer.open()
    drawer.form.items[0].itemType = 'FOLDER'
    assert.ok(drawer.questions[0].label.includes(days + ' 个工作日'))
    assert.ok(drawer.errors.submittedOnTime.includes(days + ' 个工作日'))
    await drawer.answer(drawer.questions[0], false)
    assert.ok(drawer.errors.submittedOnTime.includes(days + ' 个工作日内提交的理由'))
    assert.match(drawer.questions[1].label, /15 个工作日/)
    assert.equal(drawer.replyDeadline('2026-12-25'), '2027-01-01')
  }
  let templateVersion = 'v6'
  const h = harness(
    {
      getReview: async (_, query) =>
        reviewDetail(query, 5, templateVersion, {
          items: [{ itemType: 'FOLDER', content: '记录本' }]
        })
    },
    123
  )
  const drawer = h.component('review/ReportDrawer')
  const row = { reviewId: 10, lockVersion: 5, status: 'CONFIRMED' }
  const draft = { ...row, draftId: 12, status: 'DRAFT' }
  await drawer.open(row, false, 9)
  assert.match(drawer.questions[0].label, /7 个工作日/)
  drawer.visible = false
  await drawer.submitDraft(draft)
  assert.match(h.messages.at(-1), /10 个工作日/)
  await drawer.open(draft, true)
  assert.match(drawer.questions[0].label, /10 个工作日/)
  for (const [template, days] of [
    ['tpl1', 7],
    ['tpl1-sh', 10],
    ['tpl2', 7],
    ['tpl2-sh', 10],
    ['tpl3', 7],
    ['tpl3-sh', 10],
    ['t14', 10],
    ['v6', 7]
  ]) {
    templateVersion = template
    drawer.visible = false
    await drawer.open(row, true)
    assert.ok(drawer.questions[0].label.includes(days + ' 个工作日'))
  }
  drawer.visible = false
  await drawer.open()
  assert.match(drawer.questions[0].label, /10 个工作日/)
})

test('Shanghai keeps the date until explicitly cleared and restores it for new findings', async () => {
  const writes = []
  const drawer = harness(
    {
      writeReview: async (_, data) => {
        writes.push(data)
        return { reviewId: 11, draftId: 2, lockVersion: 1 }
      }
    },
    123
  ).component('review/ReportDrawer')
  await drawer.open()
  Object.assign(drawer.form, { baseId: 'A', sdUserId: 20, qcUserId: 21, platformCode: 'IMMUNE' })
  drawer.form.items[0].content = '分析批'
  const suggested = drawer.replyDeadline(drawer.form.sentDate)
  assert.equal(drawer.dueOptional, false)
  await drawer.chooseFinding(false)
  assert.equal(drawer.form.dueDate, suggested)
  assert.equal(drawer.dueOptional, true)
  drawer.form.dueDate = '2020-01-01'
  assert.equal(drawer.errors.due, '回复截止日期不能早于发送日期')
  drawer.form.dueDate = null
  assert.equal(drawer.errors.due, undefined)
  await drawer.chooseFinding(true)
  assert.equal(drawer.form.dueDate, suggested)
  assert.equal(drawer.dueOptional, false)
  drawer.form.dueDate = null
  assert.equal(drawer.errors.due, '请选择回复截止日期')
  drawer.form.dueDate = '2099-01-01'
  await drawer.chooseFinding(false)
  assert.equal(drawer.form.dueDate, '2099-01-01')
  drawer.form.dueDate = null
  await drawer.save(true)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].form.dueDate, null)
  assert.equal(drawer.confirmVisible, true)
})

test('QC deadline validation agrees across drafts, list submission and pinned versions', async () => {
  for (const tenant of [123, 124]) {
    let templateVersion = 'v6'
    const h = harness(
      {
        getReview: async (_, query) =>
          reviewDetail(query, 1, templateVersion, { dueDate: undefined })
      },
      tenant
    )
    const drawer = h.component('review/ReportDrawer')
    const row = { reviewId: 3, lockVersion: 1, status: 'CONFIRMED' }
    const draft = { ...row, draftId: 2, status: 'DRAFT' }
    await drawer.submitDraft(draft)
    assert.equal(drawer.confirmVisible, tenant === 123)
    drawer.confirmVisible = false
    await drawer.open(draft, true)
    assert.equal(drawer.dueOptional, tenant === 123)
    assert.equal(!!drawer.errors.due, tenant !== 123)
    drawer.visible = false
    await drawer.open(row, true)
    assert.equal(drawer.dueOptional, false)
    assert.equal(drawer.errors.due, '请选择回复截止日期')
    for (templateVersion of ['t42', tenant === 123 ? 'tpl1-sh' : 'tpl1']) {
      drawer.visible = false
      await drawer.open(row, false, 8)
      assert.equal(drawer.dueOptional, tenant === 123)
    }
  }
})

test('replies submit only changed rows and never erase another respondent’s existing text', async () => {
  const posts = []
  const form = {
    findings: [
      { findingKey: 'a' },
      { findingKey: 'b', reply: '已核对', replyAuthorId: 20, answeredAt: '2026-12-23 12:00:00' }
    ]
  }
  const { component } = harness({
    getReview: async (path) =>
      path === 'reply-page'
        ? { list: [], total: 0 }
        : { review: { id: 2, lockVersion: 3 }, version: { snapshot: { form } } },
    writeReview: async (action, data) => posts.push({ action, data })
  })
  const page = component('reply/index')
  await page.open({ reviewId: 2 })
  assert.equal(page.replyStatus, '部分回复')
  page.replies.a = '  已补充 '
  page.replies.b = '  '
  await page.submit()
  assert.equal(posts.length, 0)
  page.replies.b = '已核对'
  await page.submit()
  assert.deepEqual(posts, [
    {
      action: 'answer',
      data: { reviewId: 2, lockVersion: 3, replies: [{ findingKey: 'a', reply: '已补充' }] }
    }
  ])
})

test('Excel uses the chosen overdue filter for both selected and all matching findings', async () => {
  const files = []
  const requests = []
  const h = harness({
    download: async (request) => {
      requests.push(request)
      return new Blob(['PK-mock'])
    },
    saveFile: (_, name) => files.push(name)
  })
  const dates = { startDate: '2026-12-01', endDate: '2026-12-31', mode: 'FINDINGS' }
  for (const [type, label] of [
    ['PENDING', '逾期未回复'],
    ['DEFERRED', '已登记延期'],
    ['DEFERRING', '已延期，待回复'],
    ['PAST_EXPECTED', '已超预计完成日期'],
    ['OPEN', '未回复'],
    ['ANSWERED', '已回复']
  ]) {
    for (const selectedFindings of [undefined, ['4:2']]) {
      const params = { ...dates, overdueType: type, selectedFindings }
      await h.quality.excel(params)
      const request = requests.at(-1)
      assert.deepEqual(selectedFindings ? request.data : request.params, params)
      assert.equal(files.at(-1), `QC${label}发现项_2026-12-01_2026-12-31.xlsx`)
    }
  }
})

test('a late finding accepts a plan alone, enforces required fields and submits each row independently', async () => {
  const posts = []
  const form = {
    findings: [
      { findingKey: 'a' },
      {
        findingKey: 'b',
        expectedDate: '2026-01-01',
        overdueReason: '已改为正常'
      },
      { findingKey: 'c' }
    ]
  }
  const h = harness({
    getReview: async (path) =>
      path === 'reply-page'
        ? { list: [], total: 0 }
        : {
            review: { id: 2, lockVersion: 5 },
            version: { snapshot: { form } },
            findingTimings: {
              a: { overdue: true, normalReplyAllowed: false },
              b: { overdue: false, normalReplyAllowed: false },
              c: { overdue: true }
            }
          },
    post: async (request) => posts.push(request)
  })
  const page = h.component('reply/index')
  await page.open({ reviewId: 2 })
  assert.equal(page.replyStatus, '待回复')
  page.replies.a = '已核对'
  await page.submit()
  assert.match(h.messages.at(-1), /预计完成日期/)
  page.delays.a.expectedDate = '2000-01-01'
  await page.submit()
  assert.match(h.messages.at(-1), /不能早于今天/)
  page.delays.a.expectedDate = '2099-01-01'
  page.delays.a.overdueReason = '   '
  await page.submit()
  assert.match(h.messages.at(-1), /延期原因/)
  assert.equal(posts.length, 0)
  page.replies.a = ''
  page.delays.a.overdueReason = ' 等待确认 '
  assert.equal(page.savingDelayOnly, true)
  await Promise.all([page.submit(), page.submit()])
  assert.equal(posts.length, 1)
  const plan = { findingKey: 'a', reply: '', expectedDate: '2099-01-01', overdueReason: '等待确认' }
  assert.equal(posts[0].url, '/quality/review/answer')
  assert.deepEqual(posts[0].data, { reviewId: 2, lockVersion: 5, replies: [plan] })
  Object.assign(form.findings[0], plan, { expectedDate: '2000-01-01' })
  await page.open({ reviewId: 2 })
  assert.equal(page.replyStatus, '待回复')
  assert.equal(page.changedLines.length, 0)
  page.replies.a = '已确认'
  page.replies.b = '按时完成'
  await page.submit()
  assert.deepEqual(posts[1].data.replies, [
    { ...plan, expectedDate: '2000-01-01', reply: '已确认' },
    { findingKey: 'b', reply: '按时完成', expectedDate: '2026-01-01', overdueReason: '已改为正常' }
  ])
  assert.doesNotMatch(read('reply/index.vue'), /adjust-overdue|allow-normal-reply|overdueMode/)
})

test('late plan backfill preserves the original reply and blocks read-only staff', async () => {
  for (const allowed of [true, false]) {
    const calls = []
    const original = '  按记录核对  '
    const h = harness({
      checkPermi: () => allowed,
      getReview: async (path) =>
        path === 'reply-page'
          ? { list: [], total: 0 }
          : {
              review: { id: 1, lockVersion: 2 },
              version: {
                snapshot: {
                  form: {
                    findings: [
                      {
                        findingKey: 'x',
                        reply: original,
                        replyAuthorId: 20,
                        answeredAt: '2026-12-24 09:00:00'
                      }
                    ]
                  }
                }
              },
              findingTimings: { x: { overdue: false, missingDelay: true } }
            },
      writeReview: async (_, data) => calls.push(data)
    })
    const page = h.component('reply/index')
    await page.open({ reviewId: 1 })
    assert.equal(page.replyStatus, '已回复')
    page.delays.x = { expectedDate: '2099-02-01', overdueReason: '补录' }
    await page.submit()
    assert.equal(calls.length, allowed ? 1 : 0)
    if (allowed) assert.equal(calls[0].replies[0].reply, original)
  }
})

test('only permitted QC can allow normal reply for a current overdue finding, requires a reason and refreshes the report', async () => {
  const posts = []
  const events = []
  const source = {
    review: { id: 2, lockVersion: 5, current: 7, reportNo: 'A-QC-P001', status: 'CONFIRMED' },
    version: {
      id: 7,
      number: 1,
      status: 'EFFECTIVE',
      snapshot: { form: { items: [], findings: [{ findingKey: 'x' }] } }
    },
    findingTimings: { x: { normalReplyAllowed: false, overdue: true } }
  }
  const h = harness({
    getReview: async () => structuredClone(source),
    post: async (request) => {
      posts.push(request)
      source.review.lockVersion++
      source.review.current++
      source.version.id++
      source.version.number++
      source.findingTimings.x = { overdue: false, normalReplyAllowed: true }
      source.version.snapshot.form.findings[0] = { findingKey: 'x', adjustmentReason: request.data.reason }
    }
  })
  const drawer = h.component('review/ReportDrawer', {}, (name) => events.push(name))
  const row = { reviewId: 2, lockVersion: 5, allowedActions: ['adjust-overdue'] }
  await drawer.open(row)
  drawer.adjust(0)
  assert.equal(drawer.adjustment.key, 'x')
  for (const value of ['', '   ', 'x'.repeat(301)]) {
    drawer.adjustment.reason = value
    await drawer.saveAdjustment()
  }
  assert.equal(posts.length, 0)
  drawer.adjustment.reason = ' 已线下按时回复 '
  await Promise.all([drawer.saveAdjustment(), drawer.saveAdjustment()])
  assert.equal(posts.length, 1)
  assert.equal(posts[0].url, '/quality/review/allow-normal-reply')
  assert.deepEqual(posts[0].data, {
    reviewId: 2,
    lockVersion: 5,
    findingKey: 'x',
    reason: '已线下按时回复'
  })
  assert.equal(drawer.timings.x.overdue, false)
  assert.equal(drawer.timings.x.normalReplyAllowed, true)
  assert.equal(drawer.meta.lockVersion, 6)
  assert.deepEqual(events, ['changed'])
  drawer.adjust(0)
  assert.equal(drawer.adjustment, undefined)
  source.findingTimings.x = { overdue: true, normalReplyAllowed: false }
  for (const [permit, version, status, actions] of [
    [false, undefined, 'CONFIRMED', ['adjust-overdue']],
    [true, 7, 'CONFIRMED', ['adjust-overdue']],
    [true, undefined, 'VOID', ['adjust-overdue']],
    [true, undefined, 'CONFIRMED', []]
  ]) {
    source.review.status = status
    const view = harness({
      getReview: async () => structuredClone(source),
      checkPermi: (permissions) => permit || !permissions.includes('quality:review:adjust-overdue')
    }).component('review/ReportDrawer')
    await view.open({ ...row, allowedActions: actions }, false, version)
    view.adjust(0)
    assert.equal(view.canAdjust, false)
    assert.equal(view.adjustment, undefined)
  }
})

test('late history responses cannot mix reports and concurrent load-more clicks share a cursor', async () => {
  const calls = []
  const page = harness({
    getReview: (_, params) => new Promise((resolve) => calls.push({ resolve, params }))
  }).component('review/index')
  const a = page.history({ reviewId: 1 })
  const b = page.history({ reviewId: 2 })
  calls[1].resolve(Array.from({ length: 20 }, (_, i) => ({ id: 50 - i })))
  await b
  calls[0].resolve([{ id: 800 }])
  await a
  assert.equal(page.active.reviewId, 2)
  assert.equal(page.events.length, 20)
  const more = page.history(page.active, true)
  await page.history(page.active, true)
  assert.equal(calls.length, 3)
  assert.equal(calls[2].params.beforeId, 31)
  calls[2].resolve([{ id: 30 }])
  await more
  assert.equal(page.events.at(-1).id, 30)
})

test('manual mail confirms all designated responders, prevents repeats and preserves selection', async () => {
  const prompts = []
  const requests = []
  const messages = []
  let accept
  let finish
  const page = harness({
    confirm: (message, title, options) => {
      prompts.push({ message, title, options })
      return new Promise((resolve) => (accept = resolve))
    },
    writeReview: (action, body) => {
      requests.push({ action, body })
      return new Promise((resolve) => (finish = resolve))
    },
    success: (message) => messages.push(message)
  }).component('review/index')
  const row = {
    reviewId: 12,
    versionId: 44,
    lockVersion: 5,
    reportNo: 'A-QC-P002',
    replyNames: '王一、李二',
    findingCount: 3,
    repliedCount: 1,
    allowedActions: ['remind']
  }
  page.selectedIds = [12, 13]
  await page.remind({ ...row, allowedActions: ['download'] })
  assert.equal(prompts.length, 0)
  const task = page.remind(row)
  await page.remind(row)
  assert.equal(prompts.length, 1)
  assert.match(
    prompts[0].message,
    /A-QC-P002.*2 条发现项未回复.*指定回复人.*王一、李二.*已停用或无回复权限的人员将自动跳过/
  )
  assert.ok(!prompts[0].options.dangerouslyUseHTMLString)
  assert.equal(requests.length, 0)
  accept()
  await vue.nextTick()
  await page.remind(row)
  assert.deepEqual(requests, [
    { action: 'remind', body: { reviewId: 12, versionId: 44, lockVersion: 5 } }
  ])
  assert.deepEqual(messages, [])
  finish()
  await task
  assert.deepEqual(messages, ['已提交邮件提醒'])
  assert.deepEqual(page.selectedIds, [12, 13])
  assert.equal(page.reminding.size, 0)
})

test('cancelled or failed mail reminders allow a new attempt and do not show success', async () => {
  let cancel = true
  let calls = 0
  const messages = []
  const page = harness({
    confirm: async () => {
      if (cancel) throw Error('cancel')
    },
    writeReview: async () => {
      calls++
      throw Error('报告已变化')
    },
    success: (message) => messages.push(message)
  }).component('review/index')
  const row = {
    reviewId: 15,
    allowedActions: ['remind'],
    reportNo: 'A-QC-P003',
    findingCount: 1,
    repliedCount: 0
  }
  await page.remind(row)
  assert.equal(calls, 0)
  cancel = false
  await assert.rejects(page.remind(row), /报告已变化/)
  assert.equal(calls, 1)
  assert.deepEqual(messages, [])
  assert.equal(page.reminding.size, 0)
})

test('archive and export require the applied filters including explicit false values', () => {
  const { component, messages } = harness()
  const filters = component('QualityFilters')
  const page = component('review/index')
  const stats = component('statistics/index')
  const match = { matches: filters.matches }
  page.filters = match
  stats.filtersRef = match
  page.applied = filters.currentFilters()
  stats.filter = filters.currentFilters()
  let archives = 0
  page.archive = { open: () => archives++ }
  filters.form.hasFinding = false
  page.openArchive()
  stats.chooseExport()
  assert.equal(archives, 0)
  assert.equal(stats.exportVisible, false)
  assert.equal(messages.length, 2)
  filters.form = { platformCode: '' }
  page.openArchive()
  stats.chooseExport()
  assert.equal(archives, 1)
  assert.deepEqual(stats.selectedSheets, ['monthly'])
})

test('QC gives one actionable headline and counts elapsed calendar days per report or finding', () => {
  const { component } = harness()
  const report = {
    asOfDate: '2027-01-03',
    dueDate: '2026-12-26',
    findingCount: 5,
    repliedCount: 2,
    replyStatus: '部分回复',
    overdue: true,
    latePendingCount: 1,
    deferredPendingCount: 2,
    nextExpectedDate: '2026-12-31',
    pastExpectedCount: 1
  }
  const status = (changes = {}, finding = false) =>
    component('ReplyProgress', { row: { ...report, ...changes }, finding }).progress
  const active = status()
  assert.equal(active.text, '部分回复')
  assert.equal(active.aside, '2/5')
  assert.equal(active.late, '1 条逾期 8 天')
  assert.equal(active.sub, '已延期，待回复 2 条')
  assert.equal(active.estimate, '1 条超预计')
  assert.ok(active.detail.some((x) => x.includes('超过预计完成日期仍未回复')))
  const plans = { overdue: false, latePendingCount: 0, deferredPendingCount: 3 }
  assert.equal(status(plans).text, '部分回复')
  assert.equal(status(plans).sub, '已延期，待回复 3 条')
  assert.equal(status(plans).estimate, '1 条超预计')
  assert.ok(status(plans).passed)
  assert.equal(
    status({ ...plans, nextExpectedDate: '2027-01-03', pastExpectedCount: 0 }).estimate,
    '最早预计今天完成'
  )
  assert.equal(
    status({
      ...plans,
      nextExpectedDate: '2027-01-05',
      pastExpectedCount: 0,
      deferredPendingCount: 1,
      repliedCount: 4
    }).estimate,
    '预计 2027-01-05'
  )
  assert.equal(status({ dueDate: '2027-01-09' }).late, '1 条逾期')
  assert.equal(status({ overdue: false, latePendingCount: 0 }).text, '部分回复')
  assert.equal(status({ status: 'VOID' }).text, '已作废')
  assert.equal(status({ status: 'DRAFT' }).text, '草稿')
  assert.equal(status({ overdue: false, findingCount: 0 }).text, '无需回复')
  const completed = {
    overdue: false,
    latePendingCount: 0,
    replyStatus: '已回复',
    repliedCount: 5,
    deferredPendingCount: 0
  }
  assert.equal(status({ ...completed, missingDelayCount: 1 }).note, '1 条缺少延期信息')
  assert.equal(status(completed).text, '已回复')
  assert.equal(status(completed).sub, '')
  assert.equal(status({ findingOverdue: false }, true).text, '待回复')
  const overdue = status({ findingOverdue: true }, true)
  assert.equal(overdue.text, '逾期未回复')
  assert.equal(overdue.sub, '回复截止 2026-12-26 · 逾期 8 天')
  assert.equal(status({ findingOverdue: false, normalReplyAllowed: true }, true).text, '待回复')
  const late = status(
    {
      findingOverdue: true,
      firstAnsweredAt: '2026-12-28 23:00:00',
      answeredAt: '2027-01-02 01:00:00',
      expectedDate: '2026-12-28',
      overdueReason: '复核'
    },
    true
  )
  assert.equal(late.text, '已回复')
  assert.equal(late.sub, '')
  assert.ok(late.detail.some((x) => x.includes('复核')))
  const pending = status(
    {
      findingOverdue: true,
      findingDeferred: true,
      expectedDate: '2026-12-31',
      expectedDatePassed: true
    },
    true
  )
  assert.equal(pending.text, '已延期，待回复')
  assert.equal(pending.sub, '已超过预计完成日期 3 天')
  assert.equal(status({ findingOverdue: true, dueDate: '2027-01-10' }, true).text, '逾期未回复')
})

test('finding status explains the cutoff separately from the estimate and freezes historical dates', () => {
  const { component } = harness()
  const props = {
    dueDate: '2026-12-24',
    frozenOn: '2026-12-30',
    timing: { overdue: true, normalReplyAllowed: false, expectedDatePassed: false },
    row: {
      expectedDate: '2026-12-28',
      overdueReason: '等待核对',
      reply: '已核对',
      replyAuthorId: 1,
      firstAnsweredAt: '2026-12-25 11:21:00',
      answeredAt: '2026-12-29 09:00:00'
    }
  }
  const label = (changes = {}) => component('FindingReplyStatus', { ...props, ...changes }).status
  assert.equal(label().text, '已回复')
  assert.equal(label().due, undefined)
  assert.equal(
    label({ row: { expectedDate: '2026-12-28', overdueReason: '核对' } })
      .text,
    '已延期，待回复'
  )
  assert.match(label().reference, /首次回复 2026-12-25/)
  const waiting = label({ row: { expectedDate: '2026-12-28' } })
  assert.equal(waiting.text, '逾期未回复')
  assert.equal(waiting.due, '回复截止 2026-12-24 · 逾期 6 天')
  assert.equal(waiting.reference, '截至 2026-12-30')
  const adjusted = label({ row: {}, timing: { overdue: false, normalReplyAllowed: true } })
  assert.equal(adjusted.text, '待回复')
  assert.equal(
    label({ row: {}, timing: { overdue: false }, dueDate: props.frozenOn }).reference,
    '截至 2026-12-30'
  )
  const expected = component('review/ReviewDetail', {
    form: {
      items: [],
      findings: [{ findingKey: 'a', expectedDate: '2026-12-28', overdueReason: '等待核对' }]
    },
    frozenOn: props.frozenOn,
    timings: { a: { overdue: true, expectedDatePassed: true } }
  })
  assert.equal(expected.findings[0].expected, '已超过预计完成日期 2 天')
})

test('QC reply shortcuts use a single scope, keep the assignment filter and clear incompatible progress', () => {
  const page = harness({ getReview: async () => ({ list: [], total: 0 }) }).component('reply/index')
  for (const key of ['OPEN', 'PENDING', 'DEFERRING', 'PAST_EXPECTED', 'DEFERRED', '']) {
    page.filters = { qcUserId: 8, replyStatus: '已回复' }
    page.pageNo = 4
    page.changeScope(key)
    assert.equal(page.applied.replyScope, key || undefined)
    assert.equal(page.applied.replyStatus, !key || key === 'DEFERRED' ? '已回复' : undefined)
    assert.equal(page.applied.qcUserId, 8)
    assert.equal(page.pageNo, 1)
    page.filters.replyStatus = '部分回复'
    page.changeScope(key)
    assert.equal(page.applied.replyStatus, '部分回复')
  }
  page.reset()
  assert.equal(page.applied.replyScope, undefined)
})

test('report and reply dialogs locate the same saved findings without renumbering or hiding other rows', async () => {
  const deferred = { expectedDate: '2026-12-30', overdueReason: '核对' }
  const answer = { reply: '已核对', replyAuthorId: 16, answeredAt: '2026-12-26 11:00:00' }
  const form = {
    items: [],
    findings: [
      { findingKey: 'a', ...deferred, ...answer },
      { findingKey: 'b' },
      { findingKey: 'c', ...deferred },
      { findingKey: 'd', ...deferred },
      { findingKey: 'e', overdueReason: '   ', expectedDate: '2027-01-05' }
    ]
  }
  const detail = {
    review: { id: 1, current: 10, status: 'CONFIRMED' },
    version: { id: 10, status: 'EFFECTIVE', snapshot: { form } },
    findingTimings: {
      a: { overdue: true, expectedDatePassed: true },
      b: { overdue: true },
      c: { expectedDatePassed: true },
      d: {},
      e: {}
    }
  }
  const { component, scope } = harness({ getReview: async () => detail })
  const reply = component('reply/index')
  const sets = {
    OPEN: [2, 3, 4, 5],
    PENDING: [2],
    DEFERRING: [3, 4],
    PAST_EXPECTED: [3],
    DEFERRED: [1, 3, 4]
  }
  for (const [key, expected] of Object.entries(sets)) {
    assert.deepEqual(scope.matchingNumbers(key, form, detail.findingTimings), expected)
    const drawer = component('review/ReportDrawer', { replyScope: key })
    await drawer.open({ reviewId: 1 })
    assert.deepEqual(drawer.matchNos, expected)
    assert.equal(drawer.focusNo, expected[0])
    reply.applied = { replyScope: key }
    await reply.open({ reviewId: 1 })
    assert.equal(reply.focusNo, expected[0])
    assert.equal(reply.replyStatus, '部分回复')
    assert.equal(reply.lines.length, 5)
    reply.replies.c = '尚未保存'
    assert.deepEqual(reply.matchNos, expected)
    reply.visible = false
  }
  const filter = component('ReplyScopeFilter', { modelValue: 'PAST_EXPECTED' })
  assert.ok(filter.plan)
  assert.deepEqual(
    filter.options.map((o) => o.scope),
    ['OPEN', 'PENDING', 'DEFERRING', 'DEFERRED']
  )
  const locator = component('FindingLocator', { scope: 'DEFERRING', numbers: [3, 4], current: 4 })
  assert.equal(locator.index, 1)
})

test('deferred reports keep project numbers and span all dates on the report list', () => {
  const { component } = harness()
  let applied
  const filters = component('QualityFilters', { review: true }, (event, query) => {
    if (event === 'search') applied = query
  })
  filters.range = ['2026-10-01', '2026-10-31']
  filters.form.baseId = 'SH-1'
  filters.form.replyStatus = '已回复'
  filters.changeScope('DEFERRED')
  assert.deepEqual(applied, { baseId: 'SH-1', replyScope: 'DEFERRED', replyStatus: '已回复' })
  assert.ok(filters.matches(applied))
  for (const key of ['OPEN', 'PAST_EXPECTED', 'DEFERRING', 'PENDING']) {
    filters.changeScope(key)
    assert.deepEqual(applied, { baseId: 'SH-1', replyScope: key })
    assert.ok(filters.matches(applied))
  }
  filters.changeScope('')
  assert.deepEqual(applied, { baseId: 'SH-1', startDate: '2026-10-01', endDate: '2026-10-31' })
  filters.form.baseId = undefined
  filters.submit()
  assert.equal(applied.baseId, undefined)
})

test('QC overdue reports span months and restoring the date range includes all statuses', async () => {
  const { component } = harness({ getReview: async () => ({ list: [], total: 0 }) })
  const page = component('review/index')
  const filters = component('QualityFilters', { review: true }, (event, query) => {
    if (event === 'search') page.search(query)
  })
  filters.range = ['2026-10-01', '2026-10-31']
  page.selectedIds = [9]
  page.params.pageNo = 3
  filters.form = {
    baseId: 'SH7',
    replyUserId: 8,
    status: 'DRAFT',
    hasFinding: false,
    replyStatus: '已回复'
  }
  filters.changeScope('PENDING')
  await vue.nextTick()
  assert.deepEqual(page.applied, { baseId: 'SH7', replyUserId: 8, replyScope: 'PENDING' })
  assert.ok(filters.matches(page.applied))
  assert.deepEqual(page.selectedIds, [])
  assert.equal(page.params.pageNo, 1)
  filters.changeScope('')
  assert.equal(page.params.startDate, '2026-10-01')
  assert.equal(page.params.endDate, '2026-10-31')
  assert.equal(page.params.replyScope, undefined)
  filters.form.replyStatus = '部分回复'
  filters.changeScope('DEFERRING')
  assert.equal(page.params.replyStatus, '部分回复')
  filters.form = { status: 'DRAFT' }
  filters.submit()
  assert.equal(page.params.replyScope, undefined)
  assert.equal(page.params.status, 'DRAFT')
  assert.equal(page.params.startDate, '2026-10-01')
  assert.doesNotMatch(read('QualityFilters.vue'), /mineDraft|我的草稿/)
})

test('QC report checks follow the same tenant workday rule as the entry form', () => {
  for (const [homeTenantId, visit, days] of [
    [124, 123, 10],
    [123, 124, 7],
    [123, null, 10],
    [124, null, 7]
  ]) {
    const { component } = harness({ homeTenantId }, visit)
    const page = component('statistics/index')
    assert.equal(component('review/ReportDrawer').submitDays, days)
    assert.deepEqual(page.reportChecks, [
      { key: 'submittedOnTime', label: `记录 ${days} 个工作日内提交` },
      { key: 'reviewedOnTime', label: 'QC 15 个工作日内审核' },
      { key: 'pagesMatch', label: '打印页数匹配' }
    ])
    assert.deepEqual(page.checkAnswers, { YES: '是', NO: '否', EMPTY: '未填写' })
  }
})

test('report checks apply to summary, drill-down, matching and selected Excel exports, and reset', async () => {
  const calls = []
  const downloads = []
  const { component, messages } = harness(
    {
      stats: async (path, query) => {
        calls.push({ path, ...query })
        return { totals: {}, groups: [], list: [], total: 1 }
      },
      download: async (request) => {
        downloads.push(request)
        return new Blob(['PK-mock'])
      },
      saveFile: noop
    },
    124
  )
  const stats = component('statistics/index')
  const filters = component('QualityFilters', {}, (event, query) => {
    if (event === 'search') stats.search(query)
    if (event === 'reset') stats.resetFilters()
  })
  stats.filtersRef = filters
  const checks = { submittedOnTime: 'NO', reviewedOnTime: 'YES', pagesMatch: 'EMPTY' }
  function values(query) {
    return Object.fromEntries(Object.entries(query).filter(([key]) => key in checks))
  }
  stats.tab = 'summary'
  stats.groupBy = 'PROJECT'
  assert.deepEqual(values(filters.currentFilters()), {})
  for (const [key, answer] of Object.entries(checks)) stats.setCheck(filters.form, key, answer)
  assert.equal(calls.length, 0)
  filters.submit()
  await vue.nextTick()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, 'summary')
  assert.deepEqual(values(calls[0]), checks)
  stats.chooseExport()
  assert.deepEqual(stats.exportLabels, [
    '记录 7 个工作日内提交 否',
    'QC 15 个工作日内审核 是',
    '打印页数匹配 未填写'
  ])
  await stats.exportFile()
  assert.equal(downloads[0].params.mode, 'FULL')
  assert.deepEqual(values(downloads[0].params), checks)

  stats.drill('REPORT')
  await vue.nextTick()
  assert.equal(calls.at(-1).kind, 'REPORT')
  assert.deepEqual(values(calls.at(-1)), checks)
  stats.back()
  await vue.nextTick()
  assert.deepEqual(values(calls.at(-1)), checks)
  stats.drill('FINDING', { groupKey: '001', label: '001' }, 'DTS')
  await vue.nextTick()
  assert.equal(calls.at(-1).baseId, '001')
  assert.equal(calls.at(-1).findingType, 'DTS')
  assert.deepEqual(values(calls.at(-1)), checks)
  stats.chooseExport()
  await stats.exportFile()
  assert.equal(downloads[1].params.mode, 'FINDINGS')
  assert.deepEqual(values(downloads[1].params), checks)
  stats.selectionChanged([{ versionId: 44, findingNo: 2 }])
  stats.chooseExport()
  await stats.exportFile()
  assert.equal(downloads[2].method, 'POST')
  assert.deepEqual(downloads[2].data.selectedFindings, ['44:2'])
  assert.deepEqual(values(downloads[2].data), checks)

  stats.setCheck(filters.form, 'pagesMatch', '')
  stats.setCheck(filters.form, 'reviewedOnTime', undefined)
  stats.chooseExport()
  assert.equal(stats.exportVisible, false)
  assert.match(messages.at(-1), /请先查询/)
  filters.submit()
  assert.deepEqual(values(calls.at(-1)), { submittedOnTime: 'NO' })
  assert.deepEqual(stats.selectedKeys, [])
  filters.reset()
  assert.deepEqual(values(calls.at(-1)), {})
  assert.deepEqual(stats.exportLabels, [])
})

test('QC summary drills into overdue reports and detail exports keep only overdue findings', async () => {
  const calls = []
  const downloads = []
  const { component } = harness({
    stats: async (path, query) => {
      calls.push({ path, ...query })
      return { totals: { overdueCount: 1 }, list: [], total: 0 }
    },
    excel: async (query) => downloads.push(query)
  })
  const stats = component('statistics/index')
  const filters = component('QualityFilters', {}, (event, query) => {
    if (event === 'search') stats.search(query)
    if (event === 'reset') stats.resetFilters()
  })
  stats.filtersRef = filters
  filters.range = ['2026-10-01', '2026-10-31']
  filters.form.qcUserId = 3
  stats.tab = 'summary'
  filters.submit()
  await vue.nextTick()
  stats.drill('PENDING')
  assert.equal(calls.at(-1).kind, 'REPORT')
  assert.equal(calls.at(-1).replyScope, 'PENDING')
  assert.equal(calls.at(-1).startDate, '2026-10-01')
  assert.equal(calls.at(-1).qcUserId, 3)
  stats.back()
  assert.equal(calls.at(-1).path, 'summary')
  assert.equal(calls.at(-1).overdue, undefined)
  await vue.nextTick()
  stats.drill('DEFERRED')
  assert.equal(calls.at(-1).kind, 'REPORT')
  assert.equal(calls.at(-1).replyScope, 'DEFERRED')
  assert.equal(calls.at(-1).overdue, undefined)
  assert.equal(calls.at(-1).startDate, '2026-10-01')
  stats.back()
  await vue.nextTick()
  stats.groupBy = 'PROJECT'
  stats.drill('FINDING', { groupKey: 'NB001', label: 'NB001' })
  assert.equal(calls.at(-1).baseId, 'NB001')
  assert.equal(calls.at(-1).projectId, undefined)
  stats.back()
  stats.tab = 'details'
  stats.switchTab()
  assert.equal(calls.at(-1).overdue, undefined)
  stats.selectedKeys = ['4:2']
  stats.pageNo = 3
  stats.overdueType = 'PENDING'
  stats.keyword = '试验'
  filters.submit()
  assert.equal(calls.at(-1).kind, 'FINDING')
  assert.equal(calls.at(-1).overdueType, 'PENDING')
  assert.equal(calls.at(-1).overdue, undefined)
  assert.equal(calls.at(-1).pageNo, 1)
  assert.deepEqual(stats.selectedKeys, [])
  stats.selectionChanged([{ versionId: 6, findingNo: 1 }])
  stats.chooseExport()
  await stats.exportFile()
  assert.deepEqual(downloads[0].selectedFindings, ['6:1'])
  assert.equal(downloads[0].overdueType, 'PENDING')
  assert.equal(downloads[0].overdue, undefined)
  assert.equal(downloads[0].keyword, '试验')
  assert.equal(downloads[0].endDate, '2026-10-31')
  for (const type of ['OPEN', 'ANSWERED', 'DEFERRING', 'PAST_EXPECTED', 'DEFERRED']) {
    stats.overdueType = type
    stats.chooseExport()
    assert.equal(stats.exportVisible, false)
    filters.submit()
    assert.equal(calls.at(-1).overdueType, type)
    assert.equal(calls.at(-1).overdue, undefined)
    stats.chooseExport()
    await stats.exportFile()
    assert.equal(downloads.at(-1).overdueType, type)
    assert.equal(downloads.at(-1).selectedFindings, undefined)
  }
  filters.reset()
  assert.equal(calls.at(-1).overdueType, undefined)
  assert.equal(calls.at(-1).overdue, undefined)
  assert.equal(calls.at(-1).keyword, '')
})

test('switching QC menus reloads the applied query once, without replacing unsaved replies', async () => {
  const calls = []
  const { component, activated, deactivated, mounted } = harness({
    getSimpleUserList: async () => [],
    getReview: async (_, p) => {
      calls.push(p)
      return { list: [], total: 0 }
    }
  })
  const page = component('reply/index')
  page.applied = { replyScope: 'PENDING', baseId: 'NB-1' }
  for (const hook of mounted) await hook()
  for (const hook of activated) await hook()
  assert.equal(calls.length, 1)
  page.filters.baseId = 'not submitted'
  for (const hook of deactivated) hook()
  for (const hook of activated) await hook()
  assert.equal(calls.length, 2)
  assert.equal(calls.at(-1).baseId, 'NB-1')
  page.visible = true
  page.replies = { a: '未保存' }
  for (const hook of deactivated) hook()
  for (const hook of activated) await hook()
  assert.equal(calls.length, 2)
  assert.equal(page.replies.a, '未保存')
})

test('report status, assignees and finding filters cannot silently conflict with reply progress', () => {
  const filters = harness().component('QualityFilters', { review: true })
  filters.form = { status: 'DRAFT', replyStatus: '部分回复' }
  filters.normalizeProgress()
  assert.equal(filters.unpublished, true)
  assert.equal(filters.form.replyStatus, undefined)
  filters.form = { status: 'CONFIRMED', hasFinding: false, replyStatus: '已回复' }
  filters.normalizeProgress()
  assert.equal(filters.form.replyStatus, undefined)
  assert.equal(filters.disabledProgress('无需回复'), false)
  filters.form.replyStatus = '无需回复'
  filters.form.replyUserId = 8
  filters.normalizeProgress()
  assert.equal(filters.form.hasFinding, undefined)
  assert.equal(filters.disabledProgress('无需回复'), true)
  assert.equal(filters.form.replyStatus, undefined)
})

test('summary progress and follow-up drill into matching reports, findings and exports without widening scope', async () => {
  const calls = []
  const downloads = []
  const { component, scope } = harness({
    stats: async (_, query) => {
      calls.push(query)
      return { totals: {}, groups: [{ groupKey: 'FLOW', label: '流式' }], list: [], total: 1 }
    },
    excel: async (q) => downloads.push(q)
  })
  const page = component('statistics/index')
  const filters = component('QualityFilters', {}, (event, query) => {
    if (event === 'search') page.search(query)
  })
  page.filtersRef = filters
  filters.range = ['2026-11-01', '2026-11-30']
  filters.form.platformCode = 'FLOW'
  page.tab = 'summary'
  filters.submit()
  await vue.nextTick()
  page.byReply = true
  const past = page.sections[1].columns.find((x) => x.key === 'pastExpectedReportCount')
  page.drill(past.kind, { child: true, groupKey: 'NB02', platformCode: 'FLOW' })
  await vue.nextTick()
  assert.equal(calls.at(-1).replyScope, 'PAST_EXPECTED')
  assert.equal(calls.at(-1).baseId, 'NB02')
  page.matchingFindings()
  await vue.nextTick()
  assert.equal(calls.at(-1).baseId, 'NB02')
  assert.equal(calls.at(-1).platformCode, 'FLOW')
  assert.equal(calls.at(-1).overdueType, 'PAST_EXPECTED')
  page.back()
  await vue.nextTick()
  for (const { scope: key } of scope.scopeMetrics) {
    page.drill(key)
    assert.equal(calls.at(-1).replyScope, key)
    assert.equal(calls.at(-1).kind, 'REPORT')
    await vue.nextTick()
    page.matchingFindings()
    await vue.nextTick()
    assert.equal(calls.at(-1).kind, 'FINDING')
    assert.equal(calls.at(-1).overdueType, key)
    assert.equal(calls.at(-1).replyScope, undefined)
    page.chooseExport()
    await page.exportFile()
    const file = downloads.at(-1)
    assert.equal(file.overdueType, key)
    assert.equal(file.platformCode, 'FLOW')
    assert.equal(file.startDate, '2026-11-01')
    page.back()
    await vue.nextTick()
  }
  for (const { label } of scope.replyMetrics) {
    page.drill(label)
    assert.equal(calls.at(-1).replyStatus, label)
    assert.equal(calls.at(-1).kind, 'REPORT')
    await vue.nextTick()
    page.matchingFindings()
    assert.equal(calls.at(-1).kind, label === '无需回复' ? 'REPORT' : 'FINDING')
    assert.equal(calls.at(-1).replyStatus, label)
    page.back()
    await vue.nextTick()
  }
  page.drill('已回复')
  await vue.nextTick()
  page.changeReportScope('DEFERRING')
  assert.equal(calls.at(-1).replyScope, 'DEFERRING')
  assert.equal(calls.at(-1).replyStatus, undefined)
})

test('one shared directory supports multiple user pickers and department search', async () => {
  let requests = 0
  const { users, mounted, component } = harness({
    getSimpleUserList: async () => {
      requests++
      return [
        { id: 3, nickname: '张三', deptName: '免疫' },
        { id: 4, nickname: '李四', deptName: '分析' }
      ]
    }
  })
  users.provideQualityUsers(() => true)
  const a = component('QualityUserSelect')
  const b = component('QualityUserSelect')
  await Promise.all(mounted.map((fn) => fn()))
  a.filter('免疫')
  assert.equal(requests, 1)
  assert.deepEqual(
    a.visibleOptions.map((o) => o.value),
    [3]
  )
  assert.equal(b.visibleOptions.length, 2)
})

test('a late project lookup does not replace the counter being edited', async () => {
  const pending = new Map()
  let saved
  const dialog = harness({
    getOpening: (id) => new Promise((resolve) => pending.set(id, resolve)),
    saveOpening: async (body) => {
      saved = body
      return { nextNo: 'B-QC-P026' }
    }
  }).component('review/OpeningDialog')
  const old = dialog.selectProject('A')
  const current = dialog.selectProject('B')
  pending.get('B')({ baseId: 'B', lastNo: 15, issued: false })
  await current
  pending.get('A')({ baseId: 'A', lastNo: 2, issued: false })
  await old
  assert.equal(dialog.nextNo, 'B-QC-P016')
  dialog.lastNo = '999'
  assert.equal(dialog.canSave, false)
  dialog.lastNo = '25'
  await dialog.submit()
  assert.deepEqual(saved, { baseId: 'B', expectedLastNo: 15, lastNo: 25 })
})

test('manual numbers and suggestions share one text field and the same opening counter', async () => {
  const calls = []
  const lookedUp = []
  const dialog = harness({
    getOpening: async (baseId) => {
      lookedUp.push(baseId)
      return {
        baseId: baseId === 'old' ? 'replaced' : baseId,
        lastNo: baseId === 'QC-X' ? 20 : 0,
        issued: false
      }
    },
    saveOpening: async (req) => {
      calls.push(req)
      return { nextNo: req.baseId + '-QC-P032' }
    }
  }).component('review/OpeningDialog')
  dialog.open()
  for (const input of ['　 ', 'x'.repeat(93)]) {
    await dialog.selectProject(input)
    assert.equal(dialog.canSave, false)
  }
  assert.deepEqual(lookedUp, [])
  await dialog.selectProject('old')
  assert.equal(dialog.current, undefined)
  assert.equal(dialog.canSave, false)
  await dialog.selectProject('  001-ABC　')
  dialog.lastNo = '0'
  assert.equal(dialog.nextNo, '001-ABC-QC-P001')
  await dialog.submit()
  dialog.open()
  await dialog.selectProject(' QC-X ')
  dialog.lastNo = '31'
  await dialog.submit()
  assert.deepEqual(calls, [
    { baseId: '001-ABC', expectedLastNo: 0, lastNo: 0 },
    { baseId: 'QC-X', expectedLastNo: 20, lastNo: 31 }
  ])
})

test('QC selection accepts typed text and keeps the last platform suggestion without binding any ID', async () => {
  const events = []
  const h = harness({
    getReview: async () => ({
      list: ['ABC'],
      total: 1,
      defaults: [{ baseId: 'ABC', platformCode: 'FLOW' }]
    })
  })
  const project = h.component('ProjectSelect', { includeDefaults: true }, (event, value) =>
    events.push([event, value])
  )
  await project.load('', 1)
  await project.change('ABC')
  await project.change('  000123  ')
  await project.change()
  assert.deepEqual(events, [
    ['update:modelValue', 'ABC'],
    ['selected', { baseId: 'ABC', platformCode: 'FLOW' }],
    ['update:modelValue', '000123'],
    ['selected', { baseId: '000123' }],
    ['update:modelValue', undefined],
    ['selected', undefined]
  ])
})

test('typing immediately clears the old opening counter and invalidates an in-flight shift preview', async () => {
  let finish
  const h = harness({
    getOpening: async (baseId) => ({ baseId, lastNo: 5, issued: baseId === '001-A' }),
    previewOpening: () => new Promise((resolve) => (finish = resolve)),
    saveOpening: () => assert.fail('unconfirmed input must not save the previous counter')
  })
  const dialog = h.component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('001-A')
  const project = h.component('ProjectSelect', { modelValue: '001-A' }, (event, value) => {
    if (event === 'update:modelValue') dialog.selectProject(value)
  })
  dialog.mode = 'SHIFT'
  dialog.lastNo = '20'
  const preview = dialog.submit()
  project.edit('001-a')
  assert.equal(dialog.current, undefined)
  assert.equal(dialog.canSave, false)
  assert.equal(dialog.nextNo, '')
  finish({ token: 'obsolete' })
  await preview
  assert.equal(dialog.preview, undefined)
  await project.change(' 001-a　')
  assert.equal(dialog.baseId, '001-a')
  assert.equal(dialog.nextNo, '001-a-QC-P006')
  project.edit('unconfirmed')
  await dialog.submit()
  assert.equal(dialog.canSave, false)
  assert.match(read('ProjectSelect.vue'), /@input="edit"/)
  assert.match(read('review/OpeningDialog.vue'), /预留的空号也会一起移动/)
})

test('QC project numbers retain case and leading zeros and cannot submit long or invalid text', async () => {
  const selections = []
  const h = harness()
  const project = h.component('ProjectSelect', {}, (event, value) => {
    if (event === 'update:modelValue') selections.push(value)
  })
  const full = '000aB' + '9'.repeat(87)
  for (const text of [full, '\ufeff 000aB　\u00a0', '000Ab', '0', '   ']) await project.change(text)
  assert.deepEqual(selections, [full, '000aB', '000Ab', '0', undefined])
  for (const text of [full + '9', 'a\nb', 'a\u2028b', 'a\u2029b', 'a\u200bb']) {
    await project.change(text)
    assert.equal(selections.at(-1), undefined)
  }
  assert.equal(h.messages.length, 5)
})

test('project suggestions retain paging and ignore stale searches and delayed platform defaults', async () => {
  const calls = []
  const picks = []
  const h = harness({
    getReview: (path, params) => {
      assert.equal(path, 'project-options')
      return new Promise((resolve) => calls.push({ ...params, resolve }))
    }
  })
  const project = h.component('ProjectSelect', { includeDefaults: true }, (event, value) => {
    if (event === 'selected') picks.push(value)
  })
  const first = project.search(' A ')
  const second = project.search('00')
  calls[1].resolve({ list: ['001'], total: 32 })
  await second
  calls[0].resolve({ list: ['A'], total: 1 })
  await first
  assert.equal(project.pages, 2)
  assert.equal(project.list[0].baseId, '001')
  const next = project.load(project.keyword, 2)
  assert.equal(calls[2].keyword, '00')
  assert.equal(calls[2].pageNo, 2)
  calls[2].resolve({ list: ['002'], total: 32 })
  await next
  assert.equal(project.list[0].baseId, '002')
  project.edit('001-a')
  assert.equal(project.list.length, 0)
  const earlyEnter = project.change('001-a')
  project.edit('001-A')
  const latest = project.search('001-A')
  const confirm = project.change('001-A')
  assert.equal(calls.length, 5)
  assert.equal(calls[4].includeDefaults, true)
  calls[4].resolve({
    list: ['001-A', '001-a'],
    total: 2,
    defaults: [
      { baseId: '001-a', platformCode: 'GENE' },
      { baseId: '001-A', platformCode: 'FLOW' }
    ]
  })
  await Promise.all([latest, confirm])
  calls[3].resolve({
    list: ['001-a'],
    total: 1,
    defaults: [{ baseId: '001-a', platformCode: 'GENE' }]
  })
  await earlyEnter
  assert.deepEqual(picks, [{ baseId: '001-A', platformCode: 'FLOW' }])
})

test('typed project numbers survive blur and only explicit suggestions replace the text', async () => {
  const requests = []
  const h = harness({
    getReview: (_, params) => new Promise((resolve) => requests.push({ ...params, resolve }))
  })
  const drawer = h.component('review/ReportDrawer', {
    platforms: [{ value: 'IMMUNE' }, { value: 'FLOW' }]
  })
  const project = h.component('ProjectSelect', { includeDefaults: true }, (event, value) => {
    if (event === 'update:modelValue') drawer.updateProject(value)
    if (event === 'selected') drawer.selectProject(value)
  })
  const suggestion = { baseId: '001-ABC', platformCode: 'FLOW' }
  project.edit('  001-A　')
  assert.equal(drawer.form.baseId, '001-A')
  const blur = project.commitText()
  requests[0].resolve({ list: ['001-ABC'], defaults: [suggestion], total: 1 })
  await blur
  assert.equal(drawer.form.baseId, '001-A')
  assert.equal(drawer.form.platformCode, undefined)
  await project.pick(suggestion)
  assert.equal(drawer.form.baseId, '001-ABC')
  assert.equal(drawer.form.platformCode, 'FLOW')
  project.edit('000B')
  assert.equal(drawer.form.platformCode, undefined)
  const confirm = project.pick({ value: '000B' })
  assert.equal(drawer.form.baseId, '000B')
  drawer.selectPlatform('IMMUNE')
  requests[1].resolve({ defaults: [{ baseId: '000B', platformCode: 'FLOW' }] })
  await confirm
  assert.equal(drawer.form.platformCode, 'IMMUNE')
  assert.match(read('ProjectSelect.vue'), /:highlight-first-item="false"/)
})

test('QC can release a registered plan only on an unanswered finding', async () => {
  const finding = {
    findingKey: 'a',
    itemKey: 'it',
    description: '核对',
    reply: '已补录',
    replyAuthorId: 44,
    answeredAt: '2026-12-10 16:00:00'
  }
  const form = {
    items: [{ itemKey: 'it', itemType: 'DTS', content: '记录' }],
    findings: [finding],
    dueDate: '2026-12-09'
  }
  const timings = { a: { overdue: false, normalReplyAllowed: true } }
  const h = harness({
    getReview: async () => ({
      review: { id: 5, lockVersion: 3, current: 9, status: 'CONFIRMED' },
      version: { id: 9, number: 1, status: 'EFFECTIVE', snapshot: { form } },
      findingTimings: timings
    }),
    writeReview: () => assert.fail('blocked while the previous reply has no plan')
  })
  const drawer = h.component('review/ReportDrawer')
  await drawer.open({ reviewId: 5, versionId: 9, findingNo: 1 })
  assert.equal(drawer.focusNo, 1)
  drawer.adjust(0)
  assert.equal(drawer.adjustment, undefined)
  await drawer.saveAdjustment()
  Object.assign(drawer.form.findings[0], {
    expectedDate: '2026-12-11',
    overdueReason: '核实原始记录'
  })
  drawer.adjust(0)
  assert.equal(drawer.adjustment, undefined)
  drawer.form.findings.push({ findingKey: 'b', expectedDate: '2026-12-12', overdueReason: '核查' })
  drawer.timings.b = { overdue: false, normalReplyAllowed: false }
  drawer.form.findings.push({ findingKey: 'c' })
  drawer.timings.c = { overdue: false, normalReplyAllowed: false }
  drawer.adjust(2)
  assert.equal(drawer.adjustment, undefined)
  drawer.adjust(1)
  assert.equal(drawer.adjustment.key, 'b')
  assert.equal(drawer.cancelingDelay, true)
  assert.equal(drawer.adjustmentValid, false)
  drawer.adjustment.reason = '计划取消'
  assert.equal(drawer.adjustmentValid, true)
  const detail = h.component('review/ReviewDetail', {
    form: drawer.form,
    timings,
    questions: [],
    snapshot: {}
  })
  assert.equal(detail.findings[0].registered, true)
  assert.equal(
    h.component('FindingReplyStatus', {
      row: detail.findings[0].row,
      dueDate: form.dueDate,
      timing: timings.a
    }).status.text,
    '已回复'
  )
  assert.equal(detail.findings[0].item.content, '记录')
  assert.equal(detail.showChecks, false)
  assert.doesNotMatch(read('review/ReviewDetail.vue'), /<el-(input|select|date-picker|radio)/)
})

test('issued QC numbers shift only after preview, explicit confirmation and a reason', async () => {
  const calls = []
  const events = []
  const current = { baseId: 'SH', lastNo: 5, issued: true, nextNo: 'SH-QC-P006' }
  const changes = Array.from({ length: 5 }, (_, i) => ({
    reviewId: i + 1,
    oldNo: 'SH-QC-P00' + (i + 1),
    newNo: 'SH-QC-P02' + (i + 1),
    versionNo: 1,
    status: i === 2 ? 'VOID' : 'CONFIRMED'
  }))
  let finish
  const h = harness(
    {
      getOpening: async () => current,
      post: async (options) => {
        calls.push(options)
        if (options.url.endsWith('/preview'))
          return {
            mode: 'SHIFT',
            token: 'p1',
            lastNo: 25,
            nextNo: 'SH-QC-P026',
            offset: 20,
            changes
          }
        return new Promise((resolve) => (finish = resolve))
      }
    },
    123
  )
  const dialog = h.component('review/OpeningDialog', {}, (name) => events.push(name))
  dialog.open()
  await dialog.selectProject('SH')
  assert.equal(dialog.mode, 'ADVANCE')
  dialog.mode = 'SHIFT'
  dialog.lastNo = '20'
  await Promise.all([dialog.submit(), dialog.submit()])
  const data = { baseId: 'SH', expectedLastNo: 5, lastNo: 20, mode: 'SHIFT' }
  assert.deepEqual(calls, [
    { url: '/quality/review/opening/preview', data, requestKey: 'quality:1:123' }
  ])
  assert.equal(dialog.preview.changes.length, 5)
  assert.equal(dialog.preview.nextNo, 'SH-QC-P026')
  assert.equal(dialog.preview.changes[2].status, 'VOID')
  dialog.reason = '补录历史末号'
  assert.equal(dialog.canApply, false)
  await dialog.applyAdjustment()
  assert.equal(calls.length, 1)
  dialog.confirmReuse = true
  for (const invalid of ['', '   ', 'x'.repeat(301)]) {
    dialog.reason = invalid
    assert.equal(dialog.canApply, false)
    await dialog.applyAdjustment()
  }
  dialog.reason = '  补录历史末号  '
  assert.equal(dialog.canApply, true)
  await dialog.submit()
  assert.equal(calls.length, 1)
  const saving = dialog.applyAdjustment()
  await dialog.applyAdjustment()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], {
    url: '/quality/review/opening/adjust',
    data: { ...data, reason: '补录历史末号', token: 'p1', confirmReuse: true },
    requestKey: 'quality:1:123'
  })
  finish({ ...current, lastNo: 25, nextNo: 'SH-QC-P026' })
  await saving
  assert.deepEqual(events, ['changed'])
  assert.equal(dialog.visible, false)
  assert.equal(dialog.preview, undefined)
})

test('opening correction from 9 to 8 requires preview only after issuance', async () => {
  const saved = []
  const adjusted = []
  let issued = false
  const dialog = harness({
    getOpening: async (baseId) => ({ baseId, lastNo: issued ? 10 : 9, issued }),
    saveOpening: async (data) => {
      saved.push(data)
      return { nextNo: 'A-QC-P009' }
    },
    previewOpening: async (data) => {
      assert.deepEqual(data, { baseId: 'A', lastNo: 8, expectedLastNo: 10, mode: 'SHIFT' })
      return {
        mode: 'SHIFT',
        nextNo: 'A-QC-P010',
        lastNo: 9,
        offset: -1,
        token: 'correct',
        changes: [{ oldNo: 'A-QC-P010', newNo: 'A-QC-P009' }]
      }
    },
    adjustOpening: async (data) => {
      adjusted.push(data)
      return { nextNo: 'A-QC-P010' }
    }
  }).component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('A')
  dialog.lastNo = '8'
  assert.equal(dialog.nextNo, 'A-QC-P009')
  await dialog.submit()
  assert.deepEqual(saved, [{ baseId: 'A', expectedLastNo: 9, lastNo: 8 }])
  issued = true
  dialog.open()
  await dialog.selectProject('A')
  dialog.mode = 'SHIFT'
  dialog.lastNo = '8'
  await dialog.submit()
  assert.match(dialog.reuseWarning, /下一份报告.*A-QC-P010/)
  dialog.reason = '实际历史末号是 8'
  await dialog.applyAdjustment()
  assert.equal(adjusted.length, 0)
  dialog.confirmReuse = true
  assert.equal(dialog.canApply, true)
  dialog.invalidatePreview()
  assert.equal(dialog.confirmReuse, false)
  await dialog.submit()
  dialog.reason = '实际历史末号是 8'
  assert.equal(dialog.canApply, false)
  dialog.confirmReuse = true
  await dialog.applyAdjustment()
  assert.deepEqual(adjusted, [
    {
      baseId: 'A',
      expectedLastNo: 10,
      lastNo: 8,
      mode: 'SHIFT',
      token: 'correct',
      reason: '实际历史末号是 8',
      confirmReuse: true
    }
  ])
  assert.equal(dialog.confirmReuse, false)
})

test('issued opening can move back from P999 to start at P001 and warns on overlapping numbers', async () => {
  const dialog = harness({
    getOpening: async (baseId) => ({
      baseId,
      lastNo: 999,
      maxIssuedNo: 999,
      issued: true,
      nextNo: null
    }),
    previewOpening: async (data) => {
      assert.equal(data.mode, 'SHIFT')
      assert.equal(data.lastNo, 0)
      return {
        mode: 'SHIFT',
        nextNo: 'A-QC-P999',
        lastNo: 998,
        offset: -1,
        token: 'correct',
        changes: [
          { oldNo: 'A/QC/P002', newNo: 'A-QC-P001' },
          { oldNo: 'A-QC-P003', newNo: 'A-QC-P002' },
          { oldNo: 'A-QC-P999', newNo: 'A-QC-P998' }
        ]
      }
    }
  }).component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('A')
  assert.equal(dialog.cannotAdjustNext, true)
  assert.equal(dialog.mode, 'SHIFT')
  dialog.lastNo = '0'
  assert.equal(dialog.canSave, true)
  await dialog.submit()
  assert.match(dialog.reuseWarning, /1 个旧编号.*A-QC-P002/)
})

test('only the unissued tail may be released, including a reservation through P998', async () => {
  const adjusted = []
  const dialog = harness({
    getOpening: async (baseId) => ({
      baseId,
      lastNo: 998,
      maxIssuedNo: 5,
      issued: true,
      nextNo: baseId + '-QC-P999'
    }),
    previewOpening: async (data) => {
      assert.deepEqual(data, { baseId: 'A', lastNo: 5, expectedLastNo: 998, mode: 'ADVANCE' })
      return { ...data, nextNo: 'A-QC-P006', changes: [], token: 'lower' }
    },
    adjustOpening: async (data) => {
      adjusted.push(data)
      return { nextNo: 'A-QC-P006' }
    }
  }).component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('A')
  assert.equal(dialog.cannotAdjustNext, false)
  assert.equal(dialog.mode, 'ADVANCE')
  assert.equal(dialog.minimum, 5)
  for (const value of ['0', '4', '998', '999', '5.5']) {
    dialog.lastNo = value
    assert.equal(dialog.canSave, false)
    await dialog.submit()
  }
  dialog.lastNo = '8'
  assert.equal(dialog.nextNo, 'A-QC-P009')
  dialog.lastNo = '5'
  assert.equal(dialog.nextNo, 'A-QC-P006')
  await dialog.submit()
  assert.equal(dialog.canApply, false)
  dialog.reason = '撤回多填的预留号'
  assert.equal(dialog.canApply, true)
  await dialog.applyAdjustment()
  assert.deepEqual(adjusted, [
    {
      baseId: 'A',
      lastNo: 5,
      expectedLastNo: 998,
      mode: 'ADVANCE',
      token: 'lower',
      reason: '撤回多填的预留号',
      confirmReuse: false
    }
  ])
})

test('next number cannot overlap issued numbers and failed adjustments invalidate their preview', async () => {
  const dialog = harness({
    getOpening: async () => ({ baseId: 'QC-X', lastNo: 20, maxIssuedNo: 20, issued: true }),
    previewOpening: async (data) => {
      assert.deepEqual(data, {
        baseId: 'QC-X',
        lastNo: 25,
        expectedLastNo: 20,
        mode: 'ADVANCE'
      })
      return { mode: 'ADVANCE', nextNo: 'QC-X-QC-P026', changes: [], token: 'preview' }
    },
    adjustOpening: async () => {
      throw Error('报告已更新')
    }
  }).component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('QC-X')
  for (const value of ['0', '19', '20', '999', '2.5']) {
    dialog.lastNo = value
    assert.equal(dialog.canSave, false)
    await dialog.submit()
  }
  dialog.lastNo = '25'
  assert.equal(dialog.nextNo, 'QC-X-QC-P026')
  await dialog.submit()
  dialog.reason = '补录历史末号'
  await assert.rejects(dialog.applyAdjustment(), /报告已更新/)
  assert.equal(dialog.visible, true)
  assert.equal(dialog.saving, false)
  assert.equal(dialog.preview, undefined)
  assert.equal(dialog.canApply, false)
})

test('stale QC previews cannot be applied after changing input, project or tenant', async () => {
  let complete
  const h = harness(
    {
      getOpening: async (baseId) => ({ baseId, lastNo: 5, issued: true }),
      previewOpening: () => new Promise((resolve) => (complete = resolve)),
      adjustOpening: () => assert.fail('must not adjust stale preview')
    },
    123
  )
  h.component('review/index')
  const dialog = h.component('review/OpeningDialog')
  dialog.open()
  await dialog.selectProject('A1')
  dialog.lastNo = '25'
  const delayed = dialog.submit()
  dialog.lastNo = '26'
  complete({ token: 'stale' })
  await delayed
  assert.equal(dialog.preview, undefined)
  const prepare = async () => {
    dialog.lastNo = '26'
    const result = dialog.submit()
    complete({ token: 'ready' })
    await result
    dialog.reason = '补录历史末号'
    if (dialog.mode === 'SHIFT') dialog.confirmReuse = true
    assert.equal(dialog.canApply, true)
  }
  await prepare()
  dialog.mode = 'SHIFT'
  assert.equal(dialog.preview, undefined)
  assert.equal(dialog.lastNo, '')
  await prepare()
  await dialog.selectProject('A2')
  assert.equal(dialog.preview, undefined)
  assert.equal(dialog.reason, '')
  await prepare()
  h.switchTenant(124)
  await dialog.applyAdjustment()
})

test('history uses the new number for every version and stale downloads and archives are rejected', async () => {
  const names = []
  const reportNo = 'SH-QC-P021'
  const h = harness({
    getReview: async () => [
      { action: '编号顺延', reason: '补录历史末号', reportNo },
      { versionId: 8, versionNo: 1, reportNo },
      { versionId: 9, versionNo: 2, reportNo }
    ],
    download: async ({ params }) => {
      if (params.expectedReportNo !== reportNo) throw Error('编号已变更')
      return new Blob(['PK-mock'])
    },
    saveFile: (_, name) => names.push(name)
  })
  const page = h.component('review/index')
  const stale = { reviewId: 7, reportNo: 'SH-QC-P001', versionId: 9, versionNo: 2, status: 'VOID' }
  await page.history(stale)
  assert.equal(page.active.reportNo, reportNo)
  for (const event of page.events.filter((e) => e.versionId)) {
    await h.quality.downloadReport('docx', page.active, event.versionId, event.versionNo)
  }
  assert.deepEqual(names, ['SH-QC-P021-V1-已作废.docx', 'SH-QC-P021-V2-已作废.docx'])
  await assert.rejects(h.quality.downloadReport('docx', stale), /编号已变更/)
  const signal = new AbortController().signal
  await assert.rejects(h.quality.archiveFile(stale, 'docx', signal), /编号已变更/)
  await h.quality.archiveFile({ ...stale, reportNo }, 'docx', signal)
})

test('failed queries clear stale totals, selections and actionable results', async () => {
  const fail = async () => {
    throw Error('offline')
  }
  const { component } = harness({ stats: fail, getReview: fail })
  const page = component('review/index')
  page.rows = [{ reviewId: 3 }]
  page.selectedIds = [3]
  page.total = 1
  await assert.rejects(page.load(), /offline/)
  assert.equal(page.total, 0)
  assert.equal(page.applied, undefined)
  assert.equal(page.selectedIds.length, 0)
  const stats = component('statistics/index')
  stats.summary = { totals: { reportCount: 18 } }
  await assert.rejects(stats.load(), /offline/)
  assert.equal(stats.summary.totals, undefined)
  stats.selectedKeys = ['7:2']
  stats.total = 6
  await assert.rejects(stats.details(), /offline/)
  assert.equal(stats.total, 0)
  assert.equal(stats.selectedKeys.length, 0)
})

test('a changed selection cannot silently produce a partial archive', async () => {
  const dialog = harness({
    archiveManifest: async () => ({ items: [{ reviewId: 2 }], skipped: 0, incomplete: 1 })
  }).component('review/ArchiveDialog')
  dialog.open({ platformCode: 'IMMUNE' }, [1, 2])
  await vue.nextTick()
  assert.match(dialog.error, /重新查询/)
  assert.equal(dialog.manifest, undefined)
  assert.equal(dialog.total, 0)
})

function mockArchiveDirectory() {
  let directories = 0
  const files = new Map()
  const folder = (prefix) => ({
    async *keys() {
      // 模拟再次打开不区分大小写的文件夹，返回盘上已有的真实目录名。
      const children = new Set()
      for (const path of files.keys()) {
        if (path.startsWith(prefix)) children.add(path.slice(prefix.length).split('/')[0])
      }
      yield* children
    },
    getDirectoryHandle: async (name) => {
      directories++
      return folder(prefix + name + '/')
    },
    getFileHandle: async (name, options) => {
      const path = prefix + name
      if (!files.has(path) && !options?.create) throw new DOMException('absent', 'NotFoundError')
      return {
        getFile: async () => files.get(path) || new Blob(),
        createWritable: async () => ({
          write: async (blob) => files.set(path, blob),
          close: async () => {},
          abort: async () => {}
        })
      }
    }
  })
  return { root: folder(''), files, directoryCalls: () => directories }
}

test('QC templates use the active tenant, multipart version check and explicit reset', async () => {
  const builtin = { version: 'v6', filename: '报告.docx', builtin: true }
  const custom = { version: 'abc', filename: '上海.DOCX', builtin: false }
  const requests = []
  const saved = []
  let confirmed = false
  const h = harness(
    {
      get: async (options) => {
        requests.push(options)
        return builtin
      },
      upload: async (options) => {
        requests.push(options)
        return { data: custom }
      },
      download: async (options) => {
        requests.push(options)
        return new Blob(['PK-template'])
      },
      saveFile: (_, name) => saved.push(name),
      confirm: () => (confirmed ? Promise.resolve() : Promise.reject('cancel')),
      post: async (options) => {
        requests.push(options)
        return builtin
      }
    },
    124
  )
  assert.equal(h.component('review/index').canManageTemplate, true)
  const dialog = h.component('review/TemplateDialog')
  assert.equal(requests.length, 0)
  await dialog.open()
  await dialog.download()
  assert.deepEqual(saved, ['报告.docx'])
  assert.equal(requests[1].params.version, 'v6')
  const file = new File(['PK-test'], '上海.DOCX')
  dialog.choose({ target: { files: [file] } })
  await Promise.all([dialog.activate(), dialog.activate()])
  assert.deepEqual(dialog.current, custom)
  assert.equal(dialog.selected, undefined)
  const data = requests[2].data
  assert.ok(data instanceof FormData)
  assert.equal(data.get('expectedVersion'), 'v6')
  assert.equal(data.get('file').name, file.name)
  await dialog.reset()
  assert.equal(requests.length, 3)
  confirmed = true
  await dialog.reset()
  assert.deepEqual(dialog.current, builtin)
  assert.deepEqual(requests[3].params, { expectedVersion: 'abc' })
  assert.deepEqual(
    requests.map((q) => q.url.split('/').at(-1)),
    ['get', 'download', 'upload', 'reset']
  )
  assert.ok(
    requests.every(
      (q) => q.url.startsWith('/quality/review/template/') && q.requestKey === 'quality:1:124'
    )
  )
})

test('QC template validation and tenant changes keep a stale template from being applied', async () => {
  const blocked = harness({ checkPermi: (ids) => !ids.includes('quality:review:manage') })
  assert.equal(blocked.component('review/index').canManageTemplate, false)
  let uploads = 0
  let resets = 0
  const h = harness({
    getReportTemplate: async () => ({ version: 'active', builtin: false, filename: '模板.docx' }),
    uploadReportTemplate: async () => {
      uploads++
      throw new Error('模板已更新，请重新下载')
    },
    resetReportTemplate: async () => resets++
  })
  h.component('review/index')
  const dialog = h.component('review/TemplateDialog')
  await dialog.open()
  for (const [name, size] of [
    ['bad.pdf', 50],
    ['zero.docx', 0],
    ['large.docx', 5 * 1024 * 1024 + 1]
  ]) {
    dialog.choose({ target: { files: [{ name, size }] } })
    await dialog.activate()
    assert.ok(dialog.error)
    assert.equal(dialog.selected, undefined)
  }
  assert.equal(uploads, 0)
  dialog.choose({ target: { files: [{ name: 'ok.docx', size: 5 * 1024 * 1024 }] } })
  await dialog.activate()
  assert.equal(uploads, 1)
  assert.equal(dialog.current.version, 'active')
  assert.match(dialog.error, /模板已更新/)
  const reset = dialog.reset()
  h.switchTenant(124)
  await reset
  await dialog.activate()
  assert.equal(resets, 0)
  assert.equal(uploads, 1)
})

test('QC template help copies exact placeholders and the example download stays in its original tenant', async () => {
  const copied = []
  const saved = []
  const requests = []
  const h = harness(
    {
      getReportTemplate: async () => ({ version: 't12', builtin: false, filename: '已启用.docx' }),
      copy: async (value) => copied.push(value),
      download: async (options) => {
        requests.push(options)
        return new Blob(['PK-example'])
      },
      saveFile: (_, name) => saved.push(name)
    },
    123
  )
  h.component('review/index')
  const dialog = h.component('review/TemplateDialog')
  await dialog.open()
  for (const group of dialog.fieldGroups) {
    for (const name of Object.keys(group.fields)) await dialog.copyField(name)
  }
  assert.deepEqual(
    copied,
    [
      'projectNo sdName reportNo items reviewDate qcName sentDate dueDate',
      'submitYes submitNo submitReason reviewYes reviewNo reviewReason',
      'pagesYes pagesNo pagesReason hasFindings noFindings findings',
      'platform itemsWithType noFindingNA #hasFindings /hasFindings',
      'normalNo normalReply overdueNo expectedDate overdueReason overdueReply'
    ].flatMap((group) => group.split(' ').map((name) => '{{' + name + '}}'))
  )
  await dialog.downloadExample()
  assert.equal(requests[0].url, '/quality/review/template/example')
  assert.equal(requests[0].params, undefined)
  assert.equal(requests[0].requestKey, 'quality:1:123')
  assert.deepEqual(saved, ['QC项目审核报告-占位符模板.docx'])
  assert.equal(dialog.current.version, 't12')
  const pending = dialog.downloadExample()
  h.switchTenant(124)
  await pending
  assert.equal(requests.length, 2)
  assert.equal(saved.length, 1)
})

test('single downloads use the archive name and include the selected version', async () => {
  const names = []
  const headers = {}
  const { quality } = harness({
    download: async ({ params, transformResponse }) =>
      transformResponse(new Blob([params.format === 'pdf' ? '%PDF-1.7' : 'PK-doc']), headers),
    saveFile: (_, name) => names.push(name)
  })
  const row = { reviewId: 1, reportNo: 'NB-test-QC-P001', versionNo: 4 }
  await quality.downloadReport('docx', row)
  await quality.downloadReport('pdf', row, 2, 1)
  await quality.downloadReport('docx', { ...row, reportNo: 'text /QC/P001' })
  headers['content-disposition'] =
    "attachment; filename*=UTF-8''" + encodeURIComponent('项目-A-QC-P001-V4.pdf')
  await quality.downloadReport('pdf', row)
  assert.deepEqual(names, [
    'NB-test-QC-P001-V4.docx',
    'NB-test-QC-P001-V1.pdf',
    'text-QC-P001-V4.docx',
    '项目-A-QC-P001-V4.pdf'
  ])
})

test('归档时仅大小写不同的项目不会相互覆盖，跨平台不冲突', async () => {
  const { root, files } = mockArchiveDirectory()
  const { archive } = harness()
  const writer = () =>
    archive.createArchiveWriter(root, new AbortController().signal, () =>
      assert.fail('不能提示覆盖')
    )
  const report = (project, platform = '免疫') => ({
    directory: ['124', '2026年', platform, project],
    filename: project + '-QC-P001-V1'
  })
  const content = async () => new Blob(['PK-old'])
  const write = writer()
  const item = report('NB001')
  assert.equal(await write(item, 'docx', content), 'saved')
  assert.equal(await write(item, 'docx', content), 'skipped')
  await assert.rejects(write(report('nb001'), 'docx', content), /NB001.*大小写冲突.*另选/)
  assert.equal(await write(report('nb001', '流式'), 'docx', content), 'saved')
  assert.equal(files.size, 2)
})

test('再次归档能够识别盘上目录和文件的大小写冲突', async () => {
  const { root, files } = mockArchiveDirectory()
  const { archive } = harness()
  const write = archive.createArchiveWriter(root, new AbortController().signal, () =>
    assert.fail('不能提示覆盖')
  )
  const item = { directory: ['124', '2026年', '免疫', 'Abc'], filename: 'Abc-QC-P001-V1' }
  const old = new Blob(['PK-old'])
  files.set('124/2026年/免疫/Abc/Abc-QC-P001-V1.docx', old)
  const changed = async () => new Blob(['PK-new'])
  await assert.rejects(
    write({ ...item, directory: ['124', '2026年', '免疫', 'ABC'] }, 'docx', changed),
    /Abc.*大小写冲突/
  )
  await assert.rejects(
    write({ ...item, filename: 'abc-QC-P001-V1' }, 'docx', changed),
    /Abc-QC-P001-V1.docx.*大小写冲突/
  )
  assert.equal(await write(item, 'docx', async () => old), 'skipped')
  assert.equal(files.size, 1)
})

test('archive skips only matching bytes, keeps conflicts and offers individual replacement', async () => {
  const { root, files } = mockArchiveDirectory()
  const existing = '2026年/基因/QCDEMO06/QCDEMO06-QC-P004-V1.docx'
  const other = '2026年/免疫/text/text-QC-P004-V1.docx'
  const pdf = existing.replace('.docx', '.pdf')
  const next = existing.replace('V1', 'V2')
  const makeItem = (path) => {
    const directory = path.split('/')
    const filename = directory.pop().replace('.docx', '')
    return { directory, filename }
  }
  files.set(existing, new Blob(['PK-old']))
  // Even a file with the same name in another directory must not prevent a download.
  files.set(other.replace('免疫', '基因'), new Blob(['PK-old']))
  let downloads = 0
  const prompts = []
  const dialog = harness({
    showDirectoryPicker: async () => root,
    confirm: async (message) => prompts.push(message),
    archiveFile: async (_, format) => {
      downloads++
      return new Blob([format === 'pdf' ? '%PDF-1.7' : 'PK-new'])
    }
  }).component('review/ArchiveDialog')
  dialog.manifest = { items: [makeItem(existing), makeItem(other)], skipped: 0, incomplete: 0 }
  await dialog.start()
  assert.equal(dialog.skipped, 0)
  assert.deepEqual(dialog.kept, [existing])
  assert.equal(dialog.processed, 4)
  assert.deepEqual(prompts, [])
  assert.equal(dialog.saved, 3)
  for (const path of [pdf, other, other.replace('.docx', '.pdf')]) assert.ok(files.has(path))
  assert.equal(downloads, 4)
  assert.equal(await files.get(existing).text(), 'PK-old')
  dialog.askOnConflict = true
  await dialog.start()
  assert.equal(dialog.skipped, 3)
  assert.equal(dialog.replaced, 1)
  assert.equal(dialog.kept.length, 0)
  assert.equal(prompts.length, 1)
  assert.ok(prompts[0].includes(existing))
  assert.equal(await files.get(existing).text(), 'PK-new')
  await dialog.start()
  assert.equal(dialog.skipped, 4)
  assert.equal(dialog.saved, 0)
  assert.equal(dialog.replaced, 0)
  assert.equal(prompts.length, 1)
  assert.equal(downloads, 12)
  dialog.formats = ['docx']
  dialog.manifest = { items: [makeItem(next)], skipped: 0, incomplete: 0 }
  await dialog.start()
  assert.ok(files.has(next))
  assert.equal(dialog.skipped, 0)
  assert.equal(downloads, 13)
})

test('archive respects declined conflicts and never replaces a file modified during confirmation', async () => {
  const { archive } = harness()
  const { root, files } = mockArchiveDirectory()
  const name = '1/P001-V1.docx'
  files.set(name, new Blob(['PK-old']))
  const item = { filename: 'P001-V1', directory: ['1'] }
  const doc = async () => new Blob(['PK-new'])
  const signal = new AbortController().signal
  const keep = archive.createArchiveWriter(root, signal, async () => false)
  assert.equal(await keep(item, 'docx', doc), 'kept')
  assert.equal(await files.get(name).text(), 'PK-old')
  const write = archive.createArchiveWriter(root, signal, async () => {
    files.set(name, new Blob(['PK-xyz']))
    return true
  })
  await assert.rejects(write(item, 'docx', doc), /原文件已变化/)
  assert.equal(await files.get(name).text(), 'PK-xyz')
})

test('folder export reuses directories, skips complete files, rejects invalid paths and respects stop', async () => {
  const { archive } = harness()
  const { root, files, directoryCalls } = mockArchiveDirectory()
  let downloads = 0
  const controller = new AbortController()
  const write = archive.createArchiveWriter(root, controller.signal)
  const item = { filename: 'A-V1', directory: ['2026年', '免疫', 'A'] }
  const doc = async () => {
    downloads++
    return new Blob(['PK-Word'])
  }
  assert.equal(await write(item, 'docx', doc), 'saved')
  assert.equal(await write(item, 'pdf', async () => new Blob(['%PDF-1.7'])), 'saved')
  assert.equal(await write(item, 'docx', doc), 'skipped')
  assert.equal(directoryCalls(), 3)
  assert.equal(downloads, 2)
  files.set('2026年/免疫/A/A-V1.docx', new Blob())
  assert.equal(await write(item, 'docx', doc), 'saved')
  assert.equal(downloads, 3)
  assert.equal(directoryCalls(), 3)
  await assert.rejects(write({ ...item, directory: ['..'] }, 'docx', doc), /无效/)
  await assert.rejects(write({ ...item, filename: 'A-V2' }, 'pdf', doc), /格式异常/)
  controller.abort()
  await assert.rejects(write({ ...item, filename: 'A-V2' }, 'docx', doc), { name: 'AbortError' })
  assert.equal(files.size, 2)
})

test('an SD without reply permission is not assigned by default and historical staff retain their names', async () => {
  const h = harness({
    getSimpleUserList: async () => [
      { id: 20, nickname: '张三', deptName: '免疫' },
      { id: 21, nickname: '李四', deptName: '分析' }
    ],
    getReview: async (path) => {
      assert.equal(path, 'responder-ids')
      return [21]
    }
  })
  h.users.provideQualityUsers(() => true)
  const drawer = h.component('review/ReportDrawer')
  await drawer.open()
  drawer.changeSD(20)
  await drawer.chooseFinding(true)
  assert.deepEqual(drawer.form.response.userIds, [])
  assert.ok(drawer.errors.people)
  drawer.changeSD(21)
  assert.deepEqual(drawer.form.response.userIds, [])
  drawer.form.response.userIds = [21]
  drawer.changeSD(20)
  assert.deepEqual(drawer.form.response.userIds, [21])
  assert.equal(drawer.form.sdUserId, 20)
  const pick = h.component('QualityUserSelect', { multiple: true, responder: true })
  assert.deepEqual(
    pick.visibleOptions.map((row) => row.value),
    [21]
  )
  const sd = h.component('QualityUserSelect', { modelValue: 30, fallbackLabel: '原负责人' })
  assert.deepEqual(
    sd.visibleOptions.map((row) => row.value),
    [20, 21, 30]
  )
  assert.deepEqual(sd.visibleOptions.slice(0, 2).map((row) => row.label), ['张三', '李四'])
  assert.equal(sd.visibleOptions[2].label, '原负责人（历史）')
  assert.equal(sd.visibleOptions[2].disabled, true)
})

test('responder lookup failures discard stale permissions and allow retry', async () => {
  let failed = false
  const h = harness({
    getSimpleUserList: async () => [{ id: 20, nickname: '原负责人' }],
    getReview: async () => {
      if (failed) throw Error('unavailable')
      return [21]
    }
  })
  const users = h.users.provideQualityUsers(() => true)
  const picker = h.component('QualityUserSelect', {
    multiple: true,
    responder: true,
    modelValue: [20]
  })
  assert.equal(await users.loadResponders(), true)
  assert.equal(users.canRespond(21), true)
  assert.match(picker.visibleOptions[0].label, /已失效/)
  failed = true
  assert.equal(await users.loadResponders(), false)
  assert.equal(users.canRespond(21), false)
  assert.deepEqual(picker.visibleOptions, [])
  failed = false
  assert.equal(await users.loadResponders(), true)
  assert.equal(users.canRespond(21), true)
})

test('reply submission refreshes server timing across midnight without losing any edits', async () => {
  const writes = []
  let nextDay = false
  const h = harness({
    getReview: async (path) =>
      path === 'reply-page'
        ? { list: [], total: 0 }
        : {
            review: { id: 8, lockVersion: 5 },
            version: {
              id: 15,
              snapshot: {
                form: { findings: ['a', 'b', 'c'].map((findingKey) => ({ findingKey })) }
              }
            },
            findingTimings: {
              a: { overdue: nextDay },
              b: { overdue: true },
              c: { overdue: false, normalReplyAllowed: nextDay }
            }
          },
    writeReview: async (_, data) => writes.push(data)
  })
  const page = h.component('reply/index')
  await page.open({ reviewId: 8 })
  page.replies.a = '已核实记录'
  page.delays.b = { expectedDate: '2099-02-08', overdueReason: '等待确认' }
  page.replies.c = '已线下交付'
  nextDay = true
  await page.submit()
  assert.equal(writes.length, 0)
  assert.equal(page.visible, true)
  assert.equal(page.saving, false)
  assert.equal(page.lines[0].timing.overdue, true)
  assert.equal(page.delayRequired(page.lines[0]), true)
  assert.equal(page.delayRequired(page.lines[2]), false)
  page.plans.c = true
  assert.equal(page.isDeferred(page.lines[2]), true)
  page.plans.c = false
  assert.equal(page.isDeferred(page.lines[2]), false)
  assert.match(h.messages.at(-1), /发现项 1.*预计完成日期/)
  assert.equal(page.replies.a, '已核实记录')
  assert.equal(page.delays.b.overdueReason, '等待确认')
  page.delays.a = { expectedDate: '2099-02-09', overdueReason: '补核对' }
  await Promise.all([page.submit(), page.submit()])
  assert.deepEqual(writes, [
    {
      reviewId: 8,
      lockVersion: 5,
      replies: [
        {
          findingKey: 'a',
          reply: '已核实记录',
          expectedDate: '2099-02-09',
          overdueReason: '补核对'
        },
        { findingKey: 'b', reply: '', expectedDate: '2099-02-08', overdueReason: '等待确认' },
        { findingKey: 'c', reply: '已线下交付' }
      ]
    }
  ])
})

test('a timing refresh never applies edits to a newer version or another tenant', async () => {
  for (const switchTenant of [false, true]) {
    const writes = []
    let pending
    const detail = {
      review: { id: 8, lockVersion: 5 },
      version: { id: 15, snapshot: { form: { findings: [{ findingKey: 'a' }] } } },
      findingTimings: { a: { overdue: false } }
    }
    let count = 0
    const h = harness({
      getReview: async () => {
        if (++count !== 2) return structuredClone(detail)
        return new Promise((resolve) => {
          pending = resolve
        })
      },
      writeReview: async (_, data) => writes.push(data)
    })
    const page = h.component('reply/index')
    await page.open({ reviewId: 8 })
    page.replies.a = '尚未提交'
    const saving = page.submit()
    if (switchTenant) h.switchTenant(2)
    else {
      detail.review.lockVersion++
      detail.version.id++
      Object.assign(detail.version.snapshot.form.findings[0], {
        reply: '其他人已核对',
        replyAuthorId: 21,
        answeredAt: '2026-12-29 12:00:00'
      })
    }
    pending(structuredClone(detail))
    await saving
    await page.submit()
    assert.equal(writes.length, 0)
    assert.equal(page.replies.a, '尚未提交')
    assert.equal(page.active.review.lockVersion, 5)
    if (!switchTenant) {
      assert.equal(page.stale, true)
      await page.close()
      await page.open({ reviewId: 8 })
      assert.equal(page.stale, false)
      assert.equal(page.replies.a, '其他人已核对')
    }
  }
})

test('QC keeps each drill dimension independent in the details and Excel export', async () => {
  const calls = []
  const downloads = []
  const { component, messages } = harness({
    stats: async (_, query) => {
      calls.push(query)
      return { groups: [{ groupKey: 'IMMUNE', label: '免疫' }], totals: {}, list: [], total: 2 }
    },
    excel: async (query) => downloads.push(query)
  })
  const stats = component('statistics/index')
  const filters = component('QualityFilters', {}, (event, query) => {
    if (event === 'search') stats.search(query)
    if (event === 'reset') stats.resetFilters()
  })
  stats.filtersRef = filters
  stats.platforms = [
    { value: 'IMMUNE', label: '免疫' },
    { value: 'FLOW', label: '流式' }
  ]
  const child = { child: true, platformCode: 'IMMUNE', groupKey: '001', label: '001' }
  stats.tab = 'summary'
  filters.submit()
  await vue.nextTick()
  stats.drill('FINDING', child, 'DTS')
  await vue.nextTick()
  assert.deepEqual(
    stats.scope.map((item) => item.label),
    ['平台 免疫', '项目 001']
  )
  stats.selectedKeys = ['7:1']
  filters.form.platformCode = 'FLOW'
  stats.chooseExport()
  assert.equal(stats.exportVisible, false)
  assert.match(messages.at(-1), /请先查询/)
  filters.submit()
  await vue.nextTick()
  assert.equal(calls.at(-1).baseId, '001')
  assert.equal(calls.at(-1).platformCode, 'FLOW')
  assert.deepEqual(stats.selectedKeys, [])
  assert.deepEqual(
    stats.scope.map((item) => item.label),
    ['项目 001']
  )
  stats.chooseExport()
  assert.deepEqual(stats.exportLabels, ['项目 001', '平台 流式', '类别 DTS'])
  await stats.exportFile()
  assert.equal(downloads.at(-1).baseId, '001')
  assert.equal(downloads.at(-1).platformCode, 'FLOW')
  assert.equal(downloads.at(-1).findingType, 'DTS')
  assert.equal(downloads.at(-1).selectedFindings, undefined)

  filters.reset()
  stats.back()
  await vue.nextTick()
  stats.drill('FINDING', child)
  filters.form.baseId = 'B_2%'
  filters.submit()
  await vue.nextTick()
  assert.equal(calls.at(-1).platformCode, 'IMMUNE')
  assert.equal(calls.at(-1).baseId, 'B_2%')
  assert.deepEqual(
    stats.scope.map((item) => item.label),
    ['平台 免疫']
  )
  stats.selectedKeys = ['8:1']
  stats.chooseExport()
  await stats.exportFile()
  assert.equal(downloads.at(-1).baseId, 'B_2%')
  assert.equal(downloads.at(-1).projectId, undefined)
  assert.equal(downloads.at(-1).platformCode, 'IMMUNE')
  assert.deepEqual(downloads.at(-1).selectedFindings, ['8:1'])
  stats.chooseExport()
  stats.clearSelection()
  await stats.exportFile()
  assert.equal(downloads.length, 2)
  assert.match(messages.at(-1), /勾选已清空/)
  stats.exportVisible = false
  stats.removeScope(0)
  assert.equal(calls.at(-1).platformCode, undefined)
  assert.equal(calls.at(-1).baseId, 'B_2%')
})

test('QC monthly drill displays and exports the intersection, then replaces both date bounds', async () => {
  const downloads = []
  const { component } = harness({
    stats: async () => ({ totals: {}, list: [], total: 1 }),
    excel: async (query) => downloads.push(query)
  })
  const stats = component('statistics/index')
  const filters = component('QualityFilters', {}, (event, query) => {
    if (event === 'search') stats.search(query)
  })
  stats.filtersRef = filters
  filters.range = ['2026-11-15', '2026-12-30']
  stats.tab = 'summary'
  stats.groupBy = 'MONTH'
  filters.submit()
  await vue.nextTick()
  stats.drill('FINDING', { groupKey: '2026-11', label: '2026-11' })
  filters.form.baseId = 'M1'
  filters.submit()
  await vue.nextTick()
  assert.equal(stats.effectiveFilter.startDate, '2026-11-15')
  assert.equal(stats.effectiveFilter.endDate, '2026-11-30')
  stats.chooseExport()
  await stats.exportFile()
  assert.equal(downloads[0].baseId, 'M1')
  assert.equal(downloads[0].endDate, '2026-11-30')
  filters.range = ['2026-12-01', '2026-12-30']
  filters.submit()
  await vue.nextTick()
  assert.equal(stats.scope.length, 0)
  assert.equal(stats.effectiveFilter.startDate, '2026-12-01')
  assert.equal(stats.effectiveFilter.endDate, '2026-12-30')
})

test('a mixed submission only includes changed findings, including an early plan without its reply', async () => {
  const calls = []
  const form = {
    dueDate: '2098-09-10',
    findings: ['a', 'b', 'c', 'd'].map((findingKey) => ({ findingKey }))
  }
  const h = harness({
    getReview: async (path) =>
      path === 'reply-page'
        ? { list: [], total: 0 }
        : {
            review: { id: 8, lockVersion: 2 },
            version: { id: 91, snapshot: { form } },
            findingTimings: {}
          },
    writeReview: async (_, data) => calls.push(data)
  })
  const page = h.component('reply/index')
  await page.open({ reviewId: 8 })
  page.replies.a = '如期完成'
  page.plans.b = true
  await page.submit()
  assert.match(h.messages.at(-1), /请选择预计完成日期/)
  page.delays.b = { expectedDate: form.dueDate, overdueReason: '待补记录' }
  await page.submit()
  assert.match(h.messages.at(-1), /晚于回复截止日期/)
  page.delays.b.expectedDate = '2098-09-11'
  page.plans.c = true
  page.delays.c = { expectedDate: '2098-09-14', overdueReason: '待归档' }
  page.replies.c = '一起回复'
  await page.submit()
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].replies, [
    { findingKey: 'a', reply: '如期完成' },
    { findingKey: 'b', reply: '', ...page.delays.b },
    { findingKey: 'c', reply: '一起回复', ...page.delays.c }
  ])
})

test('report date sorting is sent to the API from page one and does not alter archive filters', async () => {
  const requests = []
  const page = harness({
    getReview: async (_, params) => {
      requests.push(params)
      return { list: [], total: 0 }
    }
  }).component('review/index')
  page.params = { pageNo: 4, pageSize: 20, baseId: 'NB001' }
  page.sortBySentDate({ order: 'ascending' })
  await vue.nextTick()
  assert.equal(requests[0].sentDateAsc, true)
  assert.equal(requests[0].pageNo, 1)
  assert.deepEqual(page.applied, { baseId: 'NB001' })
  page.sortBySentDate({ order: 'descending' })
  assert.equal(requests[1].sentDateAsc, false)
})

test('manual no-finding notification names the SD without assigning a reply', async () => {
  const prompts = []
  const sent = []
  const page = harness({
    confirm: async (message) => prompts.push(message),
    writeReview: async (action, body) => sent.push({ action, body })
  }).component('review/index')
  await page.remind({
    reviewId: 3,
    versionId: 9,
    lockVersion: 4,
    sdName: '模拟SD',
    reportNo: 'Q-QC-P001',
    replyStatus: '无需回复',
    findingCount: 0,
    repliedCount: 0,
    allowedActions: ['remind']
  })
  assert.match(prompts[0], /模拟SD.*无发现项.*无需回复/)
  assert.deepEqual(sent, [
    { action: 'remind', body: { reviewId: 3, versionId: 9, lockVersion: 4 } }
  ])
})
