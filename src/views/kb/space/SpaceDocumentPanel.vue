<template>
  <component
    :is="standalone ? 'section' : detailDialog"
    v-model="detailOpen"
    v-bind="
      standalone
        ? {}
        : { title: '文档详情', width: '900px', scroll: true, maxHeight: 'calc(100dvh - 180px)' }
    "
  >
    <template v-if="document">
      <div
        ref="documentHeader"
        class="mb-8px border-0 border-b border-solid border-[var(--el-border-color-lighter)] pb-8px"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-12px gap-y-6px">
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-10px gap-y-4px">
            <h3 class="m-0 min-w-0 truncate text-20px font-600" :title="document.node.title">
                <KbSearchText :text="document.node.title" :keyword="documentSearchKeyword" />
            </h3>
          </div>
          <div class="flex flex-wrap items-center gap-8px [&_.el-button]:!ml-0">
            <el-button
              v-if="canPublishDraft"
              size="small"
              type="primary"
              :loading="publishingDraft"
              @click="publishDraft"
            >
              发布
            </el-button>
            <el-button
              v-if="document.type === 'RICH_TEXT'"
              size="small"
              :type="showMarkdownSource ? 'primary' : undefined"
              @click="showMarkdownSource = !showMarkdownSource"
            >
              {{ showMarkdownSource ? '返回阅读' : '查看原文' }}
            </el-button>
            <el-button size="small" @click="openVersions">
              <Icon icon="ep:clock" class="mr-4px" />历史版本
            </el-button>
            <el-button
              v-if="document.publishedAt && checkPermi(['kb:review:query'])"
              size="small"
              @click="metadataPanel?.openReview()"
            >
              有效性审阅
            </el-button>
            <el-button
              v-if="metadataPanel?.canEditMetadata"
              v-hasPermi="['kb:document:update']"
              size="small"
              @click="metadataPanel?.edit()"
              >{{ metadataPanel?.hasAttributes ? '编辑属性' : '编辑标签' }}</el-button
            >
            <el-button
              v-if="document.node.actions.includes('EDIT')"
              v-hasPermi="['kb:document:update']"
              size="small"
              @click="openEdit"
            >
              <Icon icon="ep:edit" class="mr-4px" />{{
                document.type === 'FILE' ? '编辑附件' : '编辑'
              }}
            </el-button>
            <el-button
              v-if="standalone && document.node.actions.includes('GRANT')"
              v-hasPermi="['kb:node:grant']"
              size="small"
              @click="emit('collaborate', document.node, document.canManageDraftCollaborators)"
            >
              <Icon icon="ep:user" class="mr-4px" />协作
            </el-button>
            <PersonalActions
              v-if="checkPermi(['kb:document:query'])"
              :skip-recent="!document.publishedAt"
              :key="document.node.id"
              target="NODE"
              :id="document.node.id"
              follow
              :known-favorite="favoriteIds?.has(document.node.id)"
              @favorite-change="(id, selected) => emit('favoriteChange', id, selected)"
            />
            <DocumentShares
              v-if="!shareBlockedReason"
              :key="document.node.id"
              :id="document.node.id"
              :organizations="organizations"
            />
            <el-tooltip v-else :content="shareBlockedReason">
              <span><el-button size="small" disabled>分享</el-button></span>
            </el-tooltip>
            <el-button
              v-if="
                document.attachment &&
                document.node.actions.includes('PREVIEW') &&
                (officeFile.test(document.attachment.filename) ||
                  inlineFile.test(document.attachment.filename) ||
                  isVideoAttachment(document.attachment.filename))
              "
              size="small"
              @click="showFile(document, true)"
              >放大预览</el-button
            >
            <el-button
              v-if="document.attachment && document.node.actions.includes('DOWNLOAD')"
              size="small"
              @click="showFile(document, false)"
              >下载文件</el-button
            >
            <el-dropdown
              v-if="standalone"
              trigger="click"
              @command="handleDocumentCommand"
            >
              <el-button size="small" aria-label="更多文档操作"
                ><Icon icon="ep:more-filled"
              /></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-for="action in documentMenu"
                    :key="action.command"
                    :command="action.command"
                    :divided="action.command === 'recycle'"
                    >{{ action.label }}</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>
      </div>

      <div
        ref="documentContent"
        class="kb-document-content relative"
        :class="{ 'kb-document-content--standalone': standalone }"
        :style="
          inlinePreviewHeight ? { '--kb-available-preview-height': inlinePreviewHeight } : undefined
        "
      >
        <KbWatermark v-if="document.watermarkEnabled" />
        <template v-if="document.type === 'RICH_TEXT' && (standalone || detailOpen)">
          <pre
            v-if="showMarkdownSource"
            class="kb-rich-content m-0 whitespace-pre-wrap break-words rounded-4px bg-[var(--el-fill-color-light)] p-12px font-mono"
            aria-label="Markdown 源码"
            v-text="document.body ?? ''"
          ></pre>
          <KbMarkdownBody
            v-else-if="document.body"
            class="kb-rich-content"
            :body="document.body"
            :search-keyword="documentSearchKeyword"
            :can-copy-code="document.node.actions.includes('DOWNLOAD')"
            :node-id="document.node.id"
            :version="document.versionNo"
          />
        </template>
        <KbOfficeViewer
          v-if="currentOffice && !previewOpen"
          :key="document.node.id + ':' + document.versionNo"
          :id="document.node.id"
          :version-no="document.versionNo"
          class="kb-current-preview"
        />
        <KbVideoPlayer
          v-else-if="currentVideo && !previewOpen"
          :id="document.node.id"
          :version-no="document.versionNo"
          style="--kb-video-height: var(--kb-available-preview-height, 65vh)"
        />
        <iframe
          v-else-if="currentPreview && !previewOpen"
          :src="currentPreview.url"
          title="当前文件预览"
          class="kb-current-preview w-full border-0"
          :sandbox="currentPreview.pdf ? undefined : ''"
        ></iframe>
        <el-alert
          v-else-if="document.attachment && currentPreviewError"
          :title="currentPreviewError"
          type="info"
          :closable="false"
          show-icon
        />
        <el-empty v-if="!document.body && !document.attachment" description="暂无正文" />
      </div>

      <div>
        <DocumentInteractions
          :key="document.node.id"
          :id="document.node.id"
          :published="Boolean(document.publishedAt)"
          :can-comment="document.node.actions.includes('COMMENT')"
          :can-moderate="document.node.actions.includes('GRANT')"
        >
          <DocumentMetadata
            ref="metadataPanel"
            :id="document.node.id"
            :space-id="spaceId"
            :published="Boolean(document.publishedAt)"
            :can-edit="document.node.actions.includes('EDIT')"
            :number="document.number"
            :published-at="document.publishedAt"
            :version-no="document.versionNo"
            :creator="document.creatorName || (document.creatorId ? '用户 ' + document.creatorId : '—')"
            :created-at="document.createdAt"
            @changed="emit('changed')"
          />
        </DocumentInteractions>
      </div>
    </template>
  </component>

  <!-- 编辑页：标题、正文、属性、标签、发布同屏，避免保存后再跳到另一个页面补属性。 -->
  <Dialog
    v-model="editorOpen"
    :title="editorTitle"
    fullscreen
    default-fullscreen
    scroll
    :before-close="beforeCloseEditor"
    destroy-on-close
    class="kb-document-editor"
  >
    <template #title>
      <div class="flex min-w-0 flex-wrap items-center gap-10px pr-100px">
        <span class="shrink-0 font-600">{{ editorTitle }}</span>
        <span class="truncate text-12px text-[var(--el-text-color-secondary)]">{{
          editorHint
        }}</span>
      </div>
    </template>

    <div v-if="recoverableDraft" class="mx-auto mb-12px w-full max-w-1500px">
      <el-alert title="此标签页有一份未提交的编辑内容" type="warning" :closable="false">
        <el-button link type="primary" @click="restoreLocalDraft">恢复标题和正文</el-button>
        <el-button link @click="discardLocalDraft">丢弃备份</el-button>
      </el-alert>
    </div>
    <el-form label-width="0" class="kb-document-editor-form mx-auto w-full max-w-1500px">
      <div
        class="mb-16px grid grid-cols-[minmax(0,2fr)_minmax(240px,1fr)] gap-16px max-[800px]:grid-cols-1"
      >
        <div class="min-w-0">
          <div class="mb-6px text-13px text-[var(--el-text-color-secondary)]">文档标题</div>
          <el-input
            v-model="form.title"
            size="large"
            maxlength="255"
            placeholder="请输入文档标题"
          />
        </div>
        <div class="min-w-0">
          <div class="mb-6px text-13px text-[var(--el-text-color-secondary)]">标签</div>
          <el-select
            v-model="form.labels"
            class="!w-full"
            multiple
            filterable
            allow-create
            default-first-option
            :reserve-keyword="false"
            placeholder="选择已有标签，或直接输入新标签"
          >
            <el-option v-for="name in labelOptions" :key="name" :label="name" :value="name" />
          </el-select>
        </div>
      </div>

      <div v-if="!editingId" class="mb-16px flex items-center gap-16px">
        <span class="text-13px text-[var(--el-text-color-secondary)]">内容类型</span>
        <el-radio-group v-model="form.type">
          <el-radio value="RICH_TEXT">Markdown 文档</el-radio>
          <el-radio value="FILE">上传文件</el-radio>
        </el-radio-group>
      </div>

      <template v-if="form.type === 'RICH_TEXT'">
        <div class="mb-6px text-13px text-[var(--el-text-color-secondary)]">正文内容</div>
        <KbMarkdownEditor
          v-if="editorOpen"
          v-model="form.body"
          :node-id="editingId"
          :version="editingId ? (workingDraftId ? 0 : expectedVersion) : undefined"
          :upload-image="uploadImage"
          @uploading="uploadingImages = $event"
        />
      </template>
      <template v-else>
        <input ref="fileInput" type="file" hidden :accept="attachmentAccept" @change="pickFile" />
        <div class="kb-upload-zone" @dragover.prevent @drop.prevent="dropFile">
          <template v-if="selectedFile || form.attachment">
            <div class="kb-upload-file">
              <Icon icon="ep:document" class="text-32px text-[var(--el-color-primary)]" />
              <div class="min-w-0 flex-1">
                <div class="truncate font-500" :title="selectedFile?.name || form.attachment?.filename">
                  {{ selectedFile?.name || form.attachment?.filename }}
                </div>
                <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]">
                  {{ formatSize(selectedFile?.size ?? form.attachment?.sizeBytes ?? 0) }}
                  · {{ selectedFile ? '保存时上传' : '当前版本' }}
                </div>
              </div>
              <el-button :disabled="saving" @click="fileInput?.click()">替换文件</el-button>
              <el-button v-if="selectedFile" :disabled="saving" text @click="selectedFile = undefined">撤销选择</el-button>
            </div>
          </template>
          <button v-else type="button" class="kb-upload-trigger" :disabled="saving" @click="fileInput?.click()">
            <Icon icon="ep:upload-filled" class="mb-12px text-40px text-[var(--el-color-primary)]" />
            <span class="text-15px font-500">将文件拖到这里，或点击选择</span>
            <span class="mt-8px text-12px text-[var(--el-text-color-secondary)]">普通附件限 200 MB。MP4、WebM、MOV、MKV、AVI 和 M4V 视频支持断点续传。</span>
          </button>
        </div>
      </template>

      <div v-if="attributeFields.length" class="mt-20px">
        <div class="mb-8px text-13px text-[var(--el-text-color-secondary)]">属性</div>
        <el-form label-width="130px" class="kb-document-editor-attributes">
          <DocumentAttributeFields
            ref="attributeFieldsRef"
            v-model="attributeValues"
            :definitions="attributeFields"
          />
        </el-form>
      </div>
    </el-form>

    <template #footer>
      <div class="flex flex-wrap items-center justify-end gap-8px">
        <span class="mr-auto text-12px text-[var(--el-text-color-secondary)]">{{
          videoUploadStatus || (dirty ? '有未保存的修改' : '')
        }}</span>
        <el-button @click="closeEditor">关闭</el-button>
        <el-button :loading="saving" :disabled="uploadingImages || !form.title.trim()" @click="save(false)">
          保存草稿
        </el-button>
        <el-button
          v-if="canPublish"
          v-hasPermi="['kb:document:publish']"
          type="primary"
          :loading="saving"
          :disabled="uploadingImages || !form.title.trim()"
          @click="save(true)"
        >
          发布
        </el-button>
      </div>
    </template>
  </Dialog>

  <Dialog
    v-model="versionsOpen"
    title="历史版本"
    width="min(96vw, 1400px)"
    align-center
    :scroll="document?.type === 'FILE'"
    max-height="min(735px, calc(100dvh - 132px))"
    @closed="clearVersion"
  >
    <el-radio-group v-if="legacyDrafts.length" v-model="showLegacyDrafts" class="mb-12px" @change="selectHistory">
      <el-radio-button :value="false">正式版本</el-radio-button>
      <el-radio-button :value="true">旧草稿记录</el-radio-button>
    </el-radio-group>
    <div v-if="document" class="grid gap-16px md:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
      <el-table
        :data="showLegacyDrafts ? legacyDrafts : versions"
        highlight-current
        :current-row-key="selectedVersionNo"
        row-key="versionNo"
        max-height="600"
        @row-click="(row) => openVersion(row.versionNo)"
      >
        <el-table-column label="版本" width="75">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="openVersion(row.versionNo)"
              >{{ row.versionNo < 0 ? Math.abs(row.versionNo) : 'v' + row.versionNo }}</el-button
            >
          </template>
        </el-table-column>
        <el-table-column prop="title" label="标题" min-width="110" show-overflow-tooltip />
        <el-table-column label="编辑时间" min-width="150">
          <template #default="{ row }">{{ kbTime(row.editedAt) }}</template>
        </el-table-column>
      </el-table>
      <section v-loading="versionLoading" class="relative min-h-240px min-w-0">
        <KbWatermark v-if="version && document.watermarkEnabled" />
        <template v-if="version">
          <div
            class="mb-12px flex flex-wrap items-start justify-between gap-8px border-0 border-b border-solid border-[var(--el-border-color-lighter)] pb-12px"
          >
            <div class="min-w-0 flex-1">
              <h3 class="m-0 break-words">{{ version.title }}</h3>
              <div class="mt-4px text-12px text-[var(--el-text-color-secondary)]">
                {{ version.versionNo < 0 ? '旧草稿 ' + Math.abs(version.versionNo) : 'v' + version.versionNo }}
                <span v-if="version.versionNo === document.versionNo">（当前）</span>
                · {{ kbTime(version.editedAt) }}
              </div>
            </div>
            <div class="flex flex-wrap gap-8px [&_.el-button]:!ml-0">
              <el-button v-if="!showLegacyDrafts && versions.length > 1" size="small" @click="comparisonOpen = true">
                对比版本
              </el-button>
              <el-button v-if="canExportMarkdown" size="small" @click="exportMarkdown(version)">
                导出此版本 Markdown
              </el-button>
              <el-button
                v-if="
                  version.versionNo > 0 && document.node.actions.includes('EDIT') && version.versionNo !== document.versionNo
                "
                v-hasPermi="['kb:document:update']"
                size="small"
                @click="restore(version.versionNo)"
              >
                恢复此版本
              </el-button>
            </div>
          </div>
          <KbMarkdownBody
            v-if="version.body"
            :body="version.body"
            :can-copy-code="document.node.actions.includes('DOWNLOAD')"
            :node-id="document.node.id"
            :version="version.versionNo"
          />
          <template v-if="version.attachment">
            <div class="mb-8px flex flex-wrap items-center gap-8px">
              <span>{{ version.attachment.filename }}</span>
              <el-button
                v-if="document.node.actions.includes('PREVIEW')"
                link
                type="primary"
                @click="showFile(version, true)"
                >放大预览</el-button
              >
              <el-button
                v-if="document.node.actions.includes('DOWNLOAD')"
                link
                type="primary"
                @click="showFile(version, false)"
                >下载此版本文件</el-button
              >
            </div>
            <KbOfficeViewer
              v-if="versionOffice"
              :key="version.versionNo"
              :id="document.node.id"
              :version-no="version.versionNo"
              style="--kb-preview-height: clamp(240px, calc(100dvh - 285px), 600px)"
            />
            <KbVideoPlayer
              v-else-if="!previewOpen && document.node.actions.includes('PREVIEW') && isVideoAttachment(version.attachment.filename)"
              :id="document.node.id"
              :version-no="version.versionNo"
            />
            <iframe
              v-else-if="versionPreview"
              :src="versionPreview.url"
              title="历史文件预览"
              class="h-480px w-full border-0"
              :sandbox="versionPreview.pdf ? undefined : ''"
            ></iframe>
          </template>
          <el-empty v-if="!version.body && !version.attachment" description="此版本暂无内容" />
        </template>
        <template v-else-if="!versionLoading">
          <el-button v-if="!showLegacyDrafts && versions.length > 1" size="small" @click="comparisonOpen = true">
            对比版本
          </el-button>
          <el-empty :description="(showLegacyDrafts ? legacyDrafts : versions).length ? '选择一条记录查看' : '暂无正式版本'" />
        </template>
      </section>
    </div>
  </Dialog>

  <KbVersionComparison
    v-if="comparisonOpen && versionsOpen && document"
    :node-id="document.node.id"
    :versions="versions"
    :watermark-enabled="document.watermarkEnabled"
    :current-version="document.versionNo"
    :selected-version="selectedVersionNo"
    :can-preview="document.node.actions.includes('PREVIEW')"
    :can-download="document.node.actions.includes('DOWNLOAD')"
    @close="comparisonOpen = false"
    @file="showFile"
  />

  <el-dialog
    v-model="previewOpen"
    title="附件预览"
    fullscreen
    append-to-body
    destroy-on-close
    @closed="releasePreview"
  >
    <div class="relative">
      <KbWatermark v-if="document?.watermarkEnabled" />
      <KbOfficeViewer
        v-if="officePreview && previewOpen"
        :id="officePreview.id"
        :version-no="officePreview.versionNo"
        class="kb-expanded-preview"
      />
      <KbVideoPlayer
        v-if="videoPreview && previewOpen"
        :id="videoPreview.id"
        :version-no="videoPreview.versionNo"
        style="--kb-video-height: calc(100dvh - 110px)"
      />
      <iframe
        v-if="expandedPreview"
        :src="expandedPreview.url"
        title="附件预览"
        class="kb-expanded-preview w-full border-0"
        :sandbox="expandedPreview.pdf ? undefined : ''"
      ></iframe>
    </div>
  </el-dialog>

  <Dialog v-model="numberOpen" title="编号规则" width="680px">
    <el-table :data="numberRules" empty-text="暂无共享流水号规则">
      <el-table-column label="位置">
        <template #default="{ row }">{{ numberScope(row.folderId) }}</template>
      </el-table-column>
      <el-table-column label="流水号规则">
        <template #default="{ row }">{{ numberRuleLabel(row.ruleId) }}</template>
      </el-table-column>
    </el-table>
    <el-form :disabled="savingNumberRule" class="mt-16px" label-width="100px">
      <p class="mb-12px text-12px text-[var(--el-text-color-secondary)]">
        规则在「基础设施 → 流水号规则」维护。首次发布时继承最近的目录规则或库默认规则，未配置时编号留空。
      </p>
      <el-form-item label="规则位置">
        <el-select v-model="numberForm.scope" filterable class="!w-full" @change="selectNumberScope">
          <el-option label="库默认" :value="0" />
          <el-option
            v-for="item in numberFolders"
            :key="item.id"
            :label="numberScope(item.id)"
            :value="item.id"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="流水号规则">
        <el-select v-model="numberForm.ruleId" clearable filterable class="!w-full"
          :placeholder="numberForm.scope ? '继承上级规则' : '不设置库默认规则'">
          <el-option v-if="unavailableNumberRuleId" :value="unavailableNumberRuleId"
            :label="numberRuleLabel(unavailableNumberRuleId)" disabled />
          <el-option v-for="rule in availableNumberRules" :key="rule.id" :value="rule.id"
            :label="formatNumberRule(rule)" />
        </el-select>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button type="primary" :loading="savingNumberRule" @click="saveNumber">保存</el-button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import KbWatermark from './KbWatermark.vue'
import { createAttachmentPreview } from './kbAttachmentPreview'
import { useMessage } from '@/hooks/web/useMessage'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { resolveComponent } from 'vue'
import { useRouter } from 'vue-router'
import request from '@/config/axios'
import DocumentInteractions from './DocumentInteractions.vue'
import type { KbOrganization } from '@/api/kb/space'
import DocumentShares from './DocumentShares.vue'
import * as api from '@/api/kb/document'
import * as metadataApi from '@/api/kb/metadata'
import { listLabels } from '@/api/kb/workspace'
import type { AttributeDefinition } from '@/api/kb/metadata'
import type {
  DocumentType,
  KbAttachment,
  KbDocument,
  KbSharedNumberRule,
  KbSharedNumberRuleOption,
  KbVersion,
  KbVersionHeader
} from '@/api/kb/document'
import type { KbAction } from '@/api/kb/space'
import type { KbNode } from '@/api/kb/node'
import KbOfficeViewer from './KbOfficeViewer.vue'
import KbVideoPlayer from './KbVideoPlayer.vue'
import { isVideoAttachment, ordinaryAttachmentLimit, stageKbAttachment, videoAttachmentExtensions } from './kbAttachmentUpload'
import KbVersionComparison from './KbVersionComparison.vue'
import KbMarkdownBody from './KbMarkdownBody.vue'
import KbSearchText from './KbSearchText.vue'
import { checkPermi } from '@/utils/permission'
import { getTenantId, getVisitTenantId } from '@/utils/auth'
import { useUserStore } from '@/store/modules/user'
import PersonalActions from './PersonalActions.vue'
import DocumentMetadata from './DocumentMetadata.vue'
import DocumentAttributeFields from './DocumentAttributeFields.vue'
import KbMarkdownEditor from './KbMarkdownEditor.vue'
import { kbTime } from './kbTime'
import { downloadBlob, safeFileName } from './kbExport'

const props = defineProps<{
  favoriteIds?: ReadonlySet<number>
  spaceId: number
  nodes: KbNode[]
  organizations: KbOrganization[]
  standalone?: boolean
}>()
type DocumentCommand = 'move' | 'rename' | 'recycle' | 'document' | 'upload'
type DocumentMenuCommand = DocumentCommand | 'export-markdown' | 'locate'
const emit = defineEmits<{
  changed: []
  favoriteChange: [id: number, selected: boolean]
  collaborate: [node: KbNode, canManageDraft: boolean]
  manage: [node: KbNode, command: DocumentCommand]
  locate: [id: number]
}>()
const message = useMessage()
const document = ref<KbDocument>()
const documentHeader = ref<HTMLElement>()
const documentContent = ref<HTMLElement>()
const inlinePreviewHeight = ref<string>()
const previewScrollArea = computed(() =>
  props.standalone ? documentContent.value?.closest<HTMLElement>('.el-scrollbar__wrap') : undefined
)

function updateInlinePreviewHeight() {
  const content = documentContent.value
  if (!props.standalone || !content?.getClientRects().length) return
  const scrollArea = previewScrollArea.value
  const bottom = Math.min(
    window.innerHeight,
    scrollArea?.getBoundingClientRect().bottom ?? window.innerHeight
  )
  const contentTop = content.getBoundingClientRect().top + (scrollArea?.scrollTop ?? window.scrollY)
  inlinePreviewHeight.value = `${Math.floor(bottom - contentTop - 16)}px`
}

// Recalculate when the title wraps, the app viewport changes, or this document opens.
useResizeObserver([documentHeader, previewScrollArea], updateInlinePreviewHeight)
useEventListener('resize', updateInlinePreviewHeight)
watch(documentContent, updateInlinePreviewHeight, { flush: 'post' })

const showMarkdownSource = ref(false)
const documentSearchKeyword = ref<string>()
const publishingDraft = ref(false)
const shareBlockedReason = computed(() => {
  const item = document.value
  if (!item?.publishedAt) return '发布文档后才能生成分享链接'
  if (!checkPermi(['kb:document:share'])) return '当前角色缺少文档分享权限'
  if (!item.node.actions.includes('SHARE')) return '当前文档未授予分享权限'
  return ''
})
const canPublishDraft = computed(() => {
  const item = document.value
  return Boolean(
    item &&
    !item.publishedAt &&
    item.node.actions.includes('EDIT') &&
    item.node.actions.includes('PUBLISH') &&
    checkPermi(['kb:document:update'])
  )
})
const canExportMarkdown = computed(() => {
  const item = document.value
  return item?.type === 'RICH_TEXT' && item.node.actions.includes('DOWNLOAD')
})
const documentMenu = computed(() => {
  const actions = document.value?.node.actions ?? []
  const menu: { command: DocumentMenuCommand; label: string }[] = [
    { command: 'locate', label: '所在目录' }
  ]
  if (document.value?.publishedAt && actions.includes('UPLOAD') && checkPermi(['kb:document:update'])) {
    menu.push(
      { command: 'document', label: '新建子文档' },
      { command: 'upload', label: '上传子文件' }
    )
  }
  if (actions.includes('EDIT') && checkPermi(['kb:document:update']))
    menu.push({ command: 'rename', label: '重命名' })
  if (actions.includes('MOVE') && checkPermi(['kb:node:update']))
    menu.push({ command: 'move', label: '移动' })
  if (canExportMarkdown.value) menu.push({ command: 'export-markdown', label: '导出 Markdown' })
  if (actions.includes('DELETE') && checkPermi(['kb:node:update']))
    menu.push({ command: 'recycle', label: '移入回收站' })
  return menu
})

function handleDocumentCommand(command: DocumentMenuCommand) {
  if (command === 'export-markdown') return exportMarkdown()
  const node = document.value?.node
  if (!node) return
  if (command === 'locate') return emit('locate', node.id)
  emit('manage', node, command)
}

function exportMarkdown(selected?: KbVersion) {
  const item = document.value
  if (!item || !canExportMarkdown.value) return
  const title = selected ? `v${selected.versionNo} - ${selected.title}` : item.node.title
  const filename = safeFileName(title + '.md', '知识库文档.md')
  const body = selected ? selected.body : item.body
  downloadBlob(new Blob([body ?? ''], { type: 'text/markdown;charset=utf-8' }), filename)
}

const version = ref<KbVersion>()
const versions = ref<KbVersionHeader[]>([])
const detailDialog = resolveComponent('Dialog')
const detailOpen = ref(false)

function formatSize(value?: number) {
  if (!value || value < 0) return ''
  if (value < 1024) return value + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB'
  return (value / 1024 / 1024).toFixed(1) + ' MB'
}
const router = useRouter()
const versionsOpen = ref(false)
const comparisonOpen = ref(false)
watch(versionsOpen, (open) => {
  if (!open) comparisonOpen.value = false
})
const metadataPanel = ref<InstanceType<typeof DocumentMetadata>>()
let documentRequest = 0
const selectedVersionNo = ref<number>()
const versionLoading = ref(false)
type AttachmentPreview = Awaited<ReturnType<typeof createAttachmentPreview>>
const versionPreview = ref<AttachmentPreview>()
const officeFile = /\.(pdf|docx?|xlsx?|pptx?)$/i
const inlineFile = /\.(png|jpe?g|gif|webp|txt)$/i
const currentOffice = computed(() => {
  const item = document.value
  return Boolean(
    item?.attachment &&
    item.node.actions.includes('PREVIEW') &&
    officeFile.test(item.attachment.filename)
  )
})
const currentVideo = computed(() => Boolean(document.value?.attachment &&
  document.value.node.actions.includes('PREVIEW') && isVideoAttachment(document.value.attachment.filename)))
const currentPreview = ref<AttachmentPreview>()
const currentPreviewError = ref('')
watch(document, async (item, _, onCleanup) => {
  currentPreview.value = undefined
  currentPreviewError.value = ''
  if (!item?.attachment) return
  if (!item.node.actions.includes('PREVIEW')) {
    currentPreviewError.value = '当前没有预览权限'
    return
  }
  if (officeFile.test(item.attachment.filename) || isVideoAttachment(item.attachment.filename)) return
  if (!inlineFile.test(item.attachment.filename)) {
    currentPreviewError.value = '此文件格式暂不支持在线预览'
    return
  }
  let active = true
  let preview: AttachmentPreview | undefined
  onCleanup(() => {
    active = false
    if (preview) URL.revokeObjectURL(preview.url)
  })
  try {
    preview = await createAttachmentPreview(
      await api.getAttachment(item.node.id, item.versionNo, true)
    )
    if (active) currentPreview.value = preview
    else URL.revokeObjectURL(preview.url)
  } catch {
    if (active) currentPreviewError.value = '文件预览加载失败，可点击放大预览重试'
  }
})
const versionOffice = ref(false)
let versionRequest = 0
const previewOpen = ref(false)
const expandedPreview = ref<AttachmentPreview>()
const officePreview = ref<{ id: number; versionNo: number }>()
const videoPreview = ref<{ id: number; versionNo: number }>()
const editorOpen = ref(false)
const uploadingImages = ref(false)
const editingId = ref<number>()
const editingPublished = ref(false)
const expectedVersion = ref(0)
const expectedRevision = ref(0)
const workingDraftId = ref<string | null>(null)
const legacyDrafts = ref<KbVersionHeader[]>([])
const showLegacyDrafts = ref(false)
const parentId = ref<number | null>(null)
const canPublish = ref(false)
const requestId = ref('')
const saving = ref(false)
const videoUploadStatus = ref('')
const selectedFile = shallowRef<File>()
const fileInput = ref<HTMLInputElement>()
const form = reactive({
  title: '',
  type: 'RICH_TEXT' as DocumentType,
  body: '',
  labels: [] as string[],
  attachment: null as KbAttachment | null
})
const attributeFields = ref<AttributeDefinition[]>([])
const attributeValues = ref<Record<string, string>>({})
const attributeFieldsRef = ref<InstanceType<typeof DocumentAttributeFields>>()
const labelOptions = ref<string[]>([])
/** 打开时的属性与标签快照，用于判断是否真的需要写回，避免每次发布都发一次元数据请求。 */
const metadataOriginal = ref({ labels: [] as string[], values: {} as Record<string, string> })
interface LocalDraft {
  title: string
  body: string
  baseVersion: number
  baseRevision?: number
}

const userStore = useUserStore()
const localDraftKey = ref('')
const recoverableDraft = ref<LocalDraft>()
const textBaseline = ref('')
const formKey = ref('')
const dirty = computed(() => JSON.stringify(snapshot()) !== formKey.value)
const editorTitle = computed(() => {
  if (editingId.value) return '编辑文档'
  return form.type === 'FILE' ? '上传文件' : '新建文档'
})
const editorHint = computed(() => {
  if (!editingId.value) return '填写标题与正文，可直接发布'
  return editingPublished.value
    ? `基于 v${expectedVersion.value} 编辑，发布前读者仍看到当前版本`
    : '当前文档尚未发布'
})
async function uploadImage(file: File) {
  const attachment = await api.stageAttachment(props.spaceId, parentId.value, file)
  return attachment.id
}

const numberOpen = ref(false)
const numberRules = ref<KbSharedNumberRule[]>([])
const availableNumberRules = ref<KbSharedNumberRuleOption[]>([])
const savingNumberRule = ref(false)
const numberForm = reactive<{ scope: number; ruleId?: number }>({ scope: 0 })
const numberFolders = computed(() => props.nodes.filter((node) => node.type === 'FOLDER'))
const unavailableNumberRuleId = computed(() => {
  const id = numberForm.ruleId
  return id && !availableNumberRules.value.some((rule) => rule.id === id) ? id : undefined
})

async function publishDraft() {
  const item = document.value
  if (!item || !canPublishDraft.value || publishingDraft.value) return
  const currentRequest = documentRequest
  publishingDraft.value = true
  try {
    await api.updateDocument(item.node.id, {
      expectedVersion: item.versionNo,
      expectedRevision: item.node.revision,
      title: item.node.title,
      body: item.body,
      attachmentId: item.attachment?.id ?? null,
      publish: true
    })
    message.success('已发布')
    emit('changed')
    if (currentRequest === documentRequest) await openDocument(item.node.id)
  } finally {
    publishingDraft.value = false
  }
}

async function openDocument(id: number, keyword?: string) {
  if (document.value?.node.id !== id) {
    versionsOpen.value = false
    clearVersion()
  }
  const requestId = ++documentRequest
  const selected = await api.getDocument(id)
  if (requestId !== documentRequest) return
  if (document.value?.node.id !== id || !detailOpen.value || keyword) showMarkdownSource.value = false
  documentSearchKeyword.value = keyword?.slice(0, 160)
  document.value = selected
  if (selected.publishedAt) {
    void request
      .put({ url: '/kb/interaction/personal', params: { id, kind: 'RECENT', selected: true } })
      .catch(() => undefined)
  }
  detailOpen.value = true
}

/** 编辑器打开前加载库级属性定义与标签候选，保证空库也能直接新建。 */
async function loadEditorOptions() {
  const spaceId = props.spaceId
  const [definitions, labels] = await Promise.all([
    metadataApi.listDefinitions(spaceId).catch(() => [] as AttributeDefinition[]),
    listLabels(spaceId)
      .then((items) => items.map((item) => item.name))
      .catch(() => [] as string[])
  ])
  if (spaceId !== props.spaceId) return
  attributeFields.value = definitions.filter((field) => field.enabled !== false)
  labelOptions.value = labels
}

function snapshot() {
  return {
    title: form.title,
    type: form.type,
    body: form.body,
    labels: form.labels,
    attachmentId: form.attachment?.id ?? null,
    values: attributeValues.value
  }
}

function startLocalDraft() {
  localDraftKey.value = ''
  recoverableDraft.value = undefined
  textBaseline.value = JSON.stringify([form.title, form.body])
  const userId = userStore.getUser.id
  if (!userId || form.type !== 'RICH_TEXT') return
  const target = editingId.value ? `document:${editingId.value}` : `new:${parentId.value ?? 0}`
  const key = `kb:draft:${getTenantId()}:${getVisitTenantId()}:${userId}:${props.spaceId}:${target}`
  localDraftKey.value = key
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return
    const draft: LocalDraft = JSON.parse(raw)
    if (
      typeof draft.title === 'string' &&
      typeof draft.body === 'string' &&
      Number.isSafeInteger(draft.baseVersion)
    ) {
      recoverableDraft.value = draft
    }
  } catch {
    // The editor remains usable when browser storage is unavailable.
  }
}

function discardLocalDraft() {
  recoverableDraft.value = undefined
  if (!localDraftKey.value) return
  try {
    sessionStorage.removeItem(localDraftKey.value)
  } catch {
    // Browser storage is optional.
  }
}

async function restoreLocalDraft() {
  const draft = recoverableDraft.value
  if (!draft) return
  const stale = draft.baseVersion !== expectedVersion.value ||
    (draft.baseRevision !== undefined && draft.baseRevision !== expectedRevision.value)
  if (stale || dirty.value) {
    try {
      await message.confirm(
        stale
          ? '服务器版本已更新。恢复会替换当前编辑器里的标题和正文，请核对后再保存。'
          : '恢复会替换当前编辑器里的标题和正文，是否继续？'
      )
    } catch {
      return
    }
  }
  if (!editorOpen.value || recoverableDraft.value !== draft) return
  recoverableDraft.value = undefined
  form.title = draft.title
  form.body = draft.body
}

watch(
  () => [form.title, form.body] as const,
  ([title, body]) => {
    if (!editorOpen.value || !localDraftKey.value || recoverableDraft.value) return
    if (JSON.stringify([title, body]) === textBaseline.value) {
      discardLocalDraft()
      return
    }
    try {
      const draft: LocalDraft = { title, body, baseVersion: expectedVersion.value, baseRevision: expectedRevision.value }
      sessionStorage.setItem(localDraftKey.value, JSON.stringify(draft))
    } catch {
      // Saving to the server remains available.
    }
  }
)

function resetMetadataState() {
  attributeValues.value = {}
  form.labels = []
  metadataOriginal.value = { labels: [], values: {} }
}

function openCreate(
  target: number | null,
  actions: KbAction[],
  type: KbDocument['type'] = 'RICH_TEXT'
) {
  uploadingImages.value = false
  editingId.value = undefined
  editingPublished.value = false
  parentId.value = target
  expectedVersion.value = 0
  expectedRevision.value = 0
  workingDraftId.value = null
  canPublish.value = actions.includes('PUBLISH')
  requestId.value = crypto.randomUUID()
  selectedFile.value = undefined
  videoUploadStatus.value = ''
  Object.assign(form, { title: '', type, body: '', attachment: null })
  resetMetadataState()
  formKey.value = JSON.stringify(snapshot())
  startLocalDraft()
  void loadEditorOptions()
  editorOpen.value = true
}

async function openEdit() {
  const item = document.value
  if (!item) return
  const draft = await api.getWorkingDraft(item.node.id)
  if (document.value?.node.id !== item.node.id) return
  uploadingImages.value = false
  editingId.value = item.node.id
  editingPublished.value = Boolean(item.publishedAt)
  parentId.value = item.node.parentId
  canPublish.value = item.node.actions.includes('PUBLISH')
  expectedVersion.value = draft.versionNo
  expectedRevision.value = draft.revision
  workingDraftId.value = draft.id
  selectedFile.value = undefined
  videoUploadStatus.value = ''
  resetMetadataState()
  await loadEditorOptions()
  const metadata = await metadataApi.getMetadata(item.node.id).catch(() => undefined)
  Object.assign(form, {
    title: draft.title,
    type: item.type,
    body: draft.body ?? '',
    labels: [...(draft.metadata?.labels ?? metadata?.labels ?? [])],
    attachment: draft.attachment
  })
  attributeValues.value = { ...(draft.metadata?.values ?? metadata?.values ?? {}) }
  metadataOriginal.value = {
    labels: [...form.labels],
    values: { ...attributeValues.value }
  }
  labelOptions.value = Array.from(new Set([...labelOptions.value, ...form.labels]))
  formKey.value = JSON.stringify(snapshot())
  startLocalDraft()
  editorOpen.value = true
}

const attachmentAccept = ['.pdf,.png,.jpg,.jpeg,.gif,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx',
  ...videoAttachmentExtensions].join(',')

function dropFile(event: DragEvent) {
  if (saving.value) return
  if (event.dataTransfer?.files.length !== 1) {
    message.warning('请一次选择一个文件')
    return
  }
  selectFile(event.dataTransfer.files[0])
}

function pickFile(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  field.value = ''
  if (!file) return
  selectFile(file)
}

function selectFile(file: File) {
  if (!attachmentAccept.split(',').includes('.' + file.name.split('.').pop()?.toLowerCase())) {
    message.warning('该文件格式不受支持')
    return
  }
  if (file.size === 0) {
    message.warning('请选择有内容的文件')
    return
  }
  if (!isVideoAttachment(file.name) && file.size > ordinaryAttachmentLimit) {
    message.warning('附件不能超过 200 MB')
    return
  }
  selectedFile.value = file
  videoUploadStatus.value = ''
  if (!form.title.trim() && !editingId.value) form.title = file.name
}

/** 属性与标签只在真正改过时提交，未配置属性的库不额外发请求。 */
function changedDraftMetadata() {
  const labels = form.labels.map((label) => label.trim()).filter(Boolean)
  const values = { ...attributeValues.value }
  const changed =
    JSON.stringify(labels) !== JSON.stringify(metadataOriginal.value.labels) ||
    JSON.stringify(values) !== JSON.stringify(metadataOriginal.value.values)
  return changed ? { values, labels } : undefined
  metadataOriginal.value = { labels, values }
}

async function save(publish: boolean) {
  if (saving.value || uploadingImages.value || !form.title.trim()) return
  saving.value = true
  videoUploadStatus.value = ''
  try {
    if (publish && canPublish.value) {
      const missing = missingAttribute()
      if (missing) {
        message.warning(`请填写属性「${missing}」后再发布`)
        return
      }
    }
    if (form.type === 'FILE' && selectedFile.value) {
      const file = selectedFile.value
      try {
        form.attachment = await stageKbAttachment(props.spaceId, parentId.value, file,
          (status) => { videoUploadStatus.value = status })
      } catch (error) {
        if (!isVideoAttachment(file.name)) throw error
        videoUploadStatus.value = error instanceof Error ? `${error.message}。再次保存可续传。` : '视频上传失败，重试可续传'
        return
      }
      videoUploadStatus.value = ''
      selectedFile.value = undefined
    }
    if (form.type === 'FILE' && !form.attachment) {
      message.warning('请选择文件')
      return
    }
    const data = {
      title: form.title.trim(),
      body: form.type === 'RICH_TEXT' ? form.body : null,
      attachmentId: form.type === 'FILE' ? (form.attachment?.id ?? null) : null,
      publish,
      metadata: changedDraftMetadata()
    }
    if (editingId.value) {
      await api.updateDocument(editingId.value, {
        ...data, expectedVersion: expectedVersion.value, expectedRevision: expectedRevision.value
      })
    } else {
      editingId.value = await api.createDocument({
        ...data,
        spaceId: props.spaceId,
        parentId: parentId.value,
        requestId: requestId.value,
        type: form.type
      })
    }
    discardLocalDraft()
    formKey.value = JSON.stringify(snapshot())
    editorOpen.value = false
    message.success(publish ? '已发布' : '已保存')
    emit('changed')
    if (props.standalone) await openDocument(editingId.value)
    else await router.push('/kb/node/' + editingId.value)
  } finally {
    saving.value = false
  }
}

function missingAttribute(): string | undefined {
  return attributeFieldsRef.value?.missingRequired?.()
}

function closeEditorMessage() {
  return form.type === 'RICH_TEXT'
    ? '有未提交的修改。关闭后可在当前标签页尝试恢复标题和正文，确认关闭吗？'
    : '有未保存的修改，确认关闭吗？'
}

async function closeEditor() {
  if (saving.value) return
  if (dirty.value) {
    try {
      await message.confirm(closeEditorMessage())
    } catch {
      return
    }
  }
  editorOpen.value = false
}

async function beforeCloseEditor(done: () => void) {
  if (saving.value) return
  if (!dirty.value) {
    done()
    return
  }
  try {
    await message.confirm(closeEditorMessage())
  } catch {
    return
  }
  done()
}

function clearVersion() {
  versionRequest++
  version.value = undefined
  selectedVersionNo.value = undefined
  versionLoading.value = false
  versionOffice.value = false
  if (versionPreview.value) URL.revokeObjectURL(versionPreview.value.url)
  versionPreview.value = undefined
}

async function openVersions() {
  const id = document.value?.node.id
  if (!id) return
  const [history, oldDrafts] = await Promise.all([
    api.listVersions(id),
    document.value?.node.actions.includes('EDIT') && checkPermi(['kb:document:update'])
      ? api.listLegacyDrafts(id) : Promise.resolve([])
  ])
  if (document.value?.node.id !== id) return
  versions.value = history
  legacyDrafts.value = oldDrafts
  showLegacyDrafts.value = false
  versionsOpen.value = true
  await selectHistory()
}

async function selectHistory() {
  comparisonOpen.value = false
  clearVersion()
  const current = (showLegacyDrafts.value ? legacyDrafts.value : versions.value)[0]
  if (current) await openVersion(current.versionNo)
}

async function openVersion(versionNo: number) {
  const item = document.value
  if (!item) return
  clearVersion()
  const request = versionRequest
  selectedVersionNo.value = versionNo
  versionLoading.value = true
  try {
    const selected = await api.getVersion(item.node.id, versionNo)
    if (request !== versionRequest) return
    version.value = selected
    if (!selected.attachment || !item.node.actions.includes('PREVIEW')) return
    const filename = selected.attachment.filename
    versionOffice.value = officeFile.test(filename)
    if (!versionOffice.value && inlineFile.test(filename)) {
      const preview = await createAttachmentPreview(
        await api.getAttachment(item.node.id, versionNo, true)
      )
      if (request === versionRequest) versionPreview.value = preview
      else URL.revokeObjectURL(preview.url)
    }
  } finally {
    if (request === versionRequest) versionLoading.value = false
  }
}

async function restore(versionNo: number) {
  const item = document.value
  if (!item) return
  await message.confirm('将此版本内容复制到工作草稿？现有工作草稿的内容会被替换。')
  await api.restoreVersion(item.node.id, versionNo, item.versionNo, item.node.revision)
  versionsOpen.value = false
  await openDocument(item.node.id)
  await openEdit()
}

async function showFile(item: KbDocument | KbVersion, preview: boolean) {
  if (!document.value || !item.attachment) return
  if (isVideoAttachment(item.attachment.filename)) {
    const id = document.value.node.id
    if (preview) {
      releasePreview()
      videoPreview.value = { id, versionNo: item.versionNo }
      previewOpen.value = true
    } else {
      const link = window.document.createElement('a')
      link.href = await api.getVideoSource(id, item.versionNo, false)
      link.download = safeFileName(item.attachment.filename, '视频')
      link.click()
    }
    return
  }
  if (preview && officeFile.test(item.attachment.filename)) {
    releasePreview()
    officePreview.value = { id: document.value.node.id, versionNo: item.versionNo }
    previewOpen.value = true
    return
  }
  const blob = await api.getAttachment(document.value.node.id, item.versionNo, preview)
  if (preview) {
    releasePreview()
    expandedPreview.value = await createAttachmentPreview(blob)
    previewOpen.value = true
  } else {
    downloadBlob(blob, safeFileName(item.attachment.filename, '附件'))
  }
}

function releasePreview() {
  if (expandedPreview.value) URL.revokeObjectURL(expandedPreview.value.url)
  expandedPreview.value = undefined
  officePreview.value = undefined
  videoPreview.value = undefined
}

function numberScope(id: number | null) {
  if (id == null) return '库默认'
  const path: string[] = []
  let folder = numberFolders.value.find((item) => item.id === id)
  while (folder) {
    path.unshift(folder.title)
    const parentId = folder.parentId
    folder = numberFolders.value.find((item) => item.id === parentId)
  }
  return path.join(' / ') || String(id)
}

function numberRuleLabel(id: number) {
  const rule = availableNumberRules.value.find((item) => item.id === id)
  return rule ? formatNumberRule(rule) : `规则 ${id}（不可用）`
}

function formatNumberRule(rule: KbSharedNumberRuleOption) {
  const scope = rule.tenantId <= 1 ? '平台' : `租户 ${rule.tenantId}`
  return `${rule.name}（${rule.code} · ${scope}）`
}

function selectNumberScope() {
  const current = numberRules.value.find((rule) => (rule.folderId ?? 0) === numberForm.scope)
  numberForm.ruleId = current?.ruleId ?? undefined
}

async function openNumberRules() {
  const [bindings, options] = await Promise.all([
    api.listSharedNumberRules(props.spaceId),
    api.listSharedNumberRuleOptions(props.spaceId)
  ])
  numberRules.value = bindings
  availableNumberRules.value = options
  numberForm.scope = 0
  selectNumberScope()
  numberOpen.value = true
}

async function saveNumber() {
  if (savingNumberRule.value) return
  savingNumberRule.value = true
  const folderId = numberForm.scope || null
  const ruleId = numberForm.ruleId || null
  try {
    await api.saveSharedNumberRule(props.spaceId, { folderId, ruleId })
    numberRules.value = numberRules.value.filter((rule) => rule.folderId !== folderId)
    if (ruleId) numberRules.value.push({ folderId, ruleId })
    message.success('已保存')
  } finally {
    savingNumberRule.value = false
  }
}

watch(editorOpen, (open) => {
  if (!open) {
    uploadingImages.value = false
  }
})
onBeforeUnmount(() => {
  documentRequest++
  releasePreview()
  clearVersion()
})
async function editDocument(id: number) {
  document.value = await api.getDocument(id)
  await openEdit()
}

defineExpose({ openCreate, openDocument, openNumberRules, editDocument })
</script>

<style lang="scss" scoped>
.kb-upload-zone {
  padding: 24px;
  border: 1px dashed var(--el-border-color);
  border-radius: 8px;
  background: var(--el-fill-color-extra-light);
}
.kb-upload-zone:hover {
  border-color: var(--el-color-primary);
}
.kb-upload-trigger {
  display: flex;
  width: 100%;
  min-height: 170px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  border: 0;
  background: transparent;
  color: var(--el-text-color-primary);
  cursor: pointer;
}
.kb-upload-file {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}
.kb-document-content {
  --kb-inline-preview-height: max(280px, calc(100dvh - 210px));
}

.kb-document-content--standalone {
  --kb-inline-preview-height: max(280px, 75dvh);

  @media (min-width: 768px) {
    --kb-inline-preview-height: max(280px, var(--kb-available-preview-height, calc(100dvh - 180px)));
  }
}

.kb-rich-content {
  max-height: var(--kb-inline-preview-height);
  overflow-y: auto;
}

.kb-current-preview {
  --kb-preview-height: var(--kb-inline-preview-height);

  display: block;
  height: var(--kb-preview-height);
}

.kb-expanded-preview {
  --kb-preview-height: calc(100dvh - 86px);

  display: block;
  height: var(--kb-preview-height);
}

.kb-document-editor-form :deep(.el-form-item__content) {
  min-width: 0;
  width: 100%;
}

.kb-document-editor-attributes :deep(.el-form-item) {
  margin-bottom: 12px;
}
</style>
