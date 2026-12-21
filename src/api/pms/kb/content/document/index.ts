import request from '@/config/axios'

/** 文档点赞用户 Response VO */
export interface PmsKnowledgeDocumentLikeUserRespVO {
  id: number // 用户编号
  nickname?: string // 用户昵称
  avatar?: string // 用户头像
}

/** 知识库文档 Response VO */
export interface PmsKnowledgeDocumentRespVO {
  id: number // 文档编号
  libraryId: number // 知识库编号
  permissionId: number // 协作权限编号
  currentUserLevel?: number // 当前用户协作等级，参见 PmsKnowledgeContentLevelEnum 枚举
  downloadStatus?: boolean // 当前用户是否可下载
  libraryName?: string // 知识库名称
  folderId: number // 文件夹编号
  parentId: number // 父文档编号
  title: string // 文档标题
  documentCode?: string // 固定业务编号
  reviewResult?: string // 最新有效性审阅结论（搜索结果）
  attributes?: Record<string, string> // 当前属性值
  carriedAttributes?: Array<{
    fieldName: string
    fieldCode: string
    sourceLibraryId: number
    value: string
  }>
  contentSummary?: string // 正文摘要
  content?: string // 文档内容或文件地址
  previewUrl?: string // 文件预览地址（下载权限不足时仍可用于在线预览）
  type: number // 文档类型，参见 PmsKnowledgeDocumentTypeEnum 枚举
  fileType?: string // 文件类型
  fileSize?: number // 文件大小，单位：字节
  versionNo?: number // 当前内容版本号
  status: number // 文档状态
  labelIds?: number[] // 标签编号列表
  creatorUserId?: number // 创建人用户编号
  creatorUserName?: string // 创建人姓名
  favoriteStatus?: boolean // 当前用户是否已关注
  likeStatus?: boolean // 当前用户是否已点赞
  likeUsers?: PmsKnowledgeDocumentLikeUserRespVO[] // 点赞用户列表
  createTime: Date // 创建时间
  updateTime: Date // 更新时间
}

/** 知识库文档新增 Request VO */
export interface PmsKnowledgeDocumentCreateReqVO {
  libraryId: number // 知识库编号
  folderId: number // 文件夹编号
  parentId: number // 父文档编号
  title: string // 文档标题
  type: number // 文档类型，参见 PmsKnowledgeDocumentTypeEnum 枚举
  content?: string // 文档内容或文件地址
  fileType?: string // 文件类型
  fileSize?: number // 文件大小，单位：字节
  status?: number // 0 草稿、1 已发布
  attributes?: Record<string, string>
}

/** 知识库文档修改 Request VO */
export interface PmsKnowledgeDocumentUpdateReqVO {
  id: number // 文档编号
  expectedVersionNo?: number // 编辑时读取的版本号
  title?: string // 文档标题
  content?: string // 文档内容或文件地址
  labelIds?: number[] // 标签编号列表；传空集合表示清空标签
  fileType?: string // 文件类型
  fileSize?: number // 文件大小，单位：字节
}

/** 知识库文档移动 Request VO */
export interface PmsKnowledgeDocumentMoveReqVO {
  id: number // 文档编号
  targetLibraryId: number // 目标知识库编号
  targetFolderId: number // 目标文件夹编号
  targetParentId: number // 目标父文档编号
}

/** 知识库文档全局搜索分页 Request VO */
export interface PmsKnowledgeDocumentSearchPageReqVO extends PageParam {
  attributeFilters?: { fieldCode: string; keyword: string }[]
  keyword?: string // 搜索关键字
  libraryId?: number // 知识库编号
  creatorUserId?: number // 创建人用户编号
  updateTime?: string[] // 更新时间范围
}

/** 查询文档详情 */
export const getKnowledgeDocument = async (id: number, view = false) => {
  return await request.get<PmsKnowledgeDocumentRespVO>({
    url: '/pms/kb/document/get',
    params: { id, view }
  })
}

// 新增知识库文档
export const createKnowledgeDocument = (data: PmsKnowledgeDocumentCreateReqVO) => {
  return request.post<number>({ url: '/pms/kb/document/create', data })
}

export interface PmsKnowledgeDocumentDraftVO {
  documentId: number
  baseVersionNo: number
  title: string
  content?: string
  labelIds?: number[]
  updateTime?: number
}

export const getKnowledgeDocumentDraft = (documentId: number) =>
  request.get<PmsKnowledgeDocumentDraftVO | undefined>({
    url: '/pms/kb/document/draft-get',
    params: { documentId }
  })

export const saveKnowledgeDocumentDraft = (data: PmsKnowledgeDocumentDraftVO) =>
  request.put({ url: '/pms/kb/document/draft-save', data })

export const publishKnowledgeDocumentDraft = (documentId: number) =>
  request.put({ url: '/pms/kb/document/draft-publish', params: { documentId } })

// 修改知识库文档
export const updateKnowledgeDocument = (data: PmsKnowledgeDocumentUpdateReqVO) => {
  return request.put({ url: '/pms/kb/document/update', data })
}

export interface PmsKnowledgeDocumentVersionVO {
  versionNo: number
  title: string
  content?: string
  type: number
  fileType?: string
  fileSize?: number
  editorUserId?: number
  createTime: number
}

export const getKnowledgeDocumentVersionList = (documentId: number) =>
  request.get<PmsKnowledgeDocumentVersionVO[]>({
    url: '/pms/kb/document/version-list',
    params: { documentId }
  })

export const getKnowledgeDocumentVersion = (documentId: number, versionNo: number) =>
  request.get<PmsKnowledgeDocumentVersionVO>({
    url: '/pms/kb/document/version-get',
    params: { documentId, versionNo }
  })

export const getKnowledgeOfficePreviewConfig = (documentId: number) =>
  request.get<Record<string, any>>({
    url: '/pms/kb/document/office-preview-config',
    params: { documentId }
  })

export const getKnowledgeOfficeHistoryPreviewConfig = (documentId: number, versionNo: number) =>
  request.get<Record<string, any>>({
    url: '/pms/kb/document/office-history-preview-config',
    params: { documentId, versionNo }
  })

export const getKnowledgeHistoryPreviewUrl = (documentId: number, versionNo: number) =>
  request.get<string>({
    url: '/pms/kb/document/history-preview-url',
    params: { documentId, versionNo }
  })

export const restoreKnowledgeDocumentVersion = (
  documentId: number,
  versionNo: number,
  expectedVersionNo: number
) =>
  request.put({
    url: '/pms/kb/document/version-restore',
    params: { documentId, versionNo, expectedVersionNo }
  })

// 删除知识库文档
export const deleteKnowledgeDocument = (id: number) => {
  return request.delete({ url: '/pms/kb/document/delete', params: { id } })
}

/** 移动文档 */
export const moveKnowledgeDocument = async (data: PmsKnowledgeDocumentMoveReqVO) => {
  return await request.put<boolean>({ url: '/pms/kb/document/move', data })
}

/** 查询文档搜索分页 */
export const getKnowledgeDocumentSearchPage = async (
  params: PmsKnowledgeDocumentSearchPageReqVO
) => {
  return await request.get<PageResult<PmsKnowledgeDocumentRespVO>>({
    url: '/pms/kb/document/search-page',
    params
  })
}
