import request from '@/config/axios'

/** 知识库文档分享 Response VO */
export interface PmsKnowledgeDocumentShareRespVO {
  id: number // 分享编号
  documentId: number // 文档编号
  shareUserIds: number[] // 内部分享成员用户编号列表
  token: string // 外部查看令牌
  expireTime?: string // 公开分享失效时间
  accessCodeRequired?: boolean // 是否需要访问码
  status: number // 分享状态
  createTime: number // 创建时间
  closeUserId?: number // 关闭人用户编号
  closeTime?: Date // 关闭时间
}

/** 知识库文档公开分享 Response VO */
export interface PmsKnowledgeDocumentSharePublicRespVO {
  id: number // 文档编号
  title: string // 文档标题
  content?: string // 文档内容或文件地址
  previewUrl?: string // 文件临时预览地址
  type: number // 文档类型，参见 PmsKnowledgeDocumentTypeEnum 枚举
  fileType?: string // 文件类型
  updateTime: Date // 更新时间
}

/** 知识库文档分享保存 Request VO */
export interface PmsKnowledgeDocumentShareSaveReqVO {
  documentId: number // 文档编号
  shareUserIds?: number[] // 内部分享成员用户编号列表
}

/** 知识库文档分享成员列表更新 Request VO */
export interface PmsKnowledgeDocumentShareUpdateMemberListReqVO {
  documentId: number // 文档编号
  shareUserIds?: number[] // 内部分享成员用户编号列表
}

/** 查询文档分享配置 */
export const getKnowledgeDocumentShare = async (documentId: number) => {
  return await request.get<PmsKnowledgeDocumentShareRespVO | undefined>({
    url: '/pms/kb/document-share/get',
    params: { documentId }
  })
}

// 开启文档分享
export const openKnowledgeDocumentShare = (data: {
  documentId: number
  shareUserIds: number[]
  expireTime?: string
  accessCode?: string
}) => {
  return request.post<PmsKnowledgeDocumentShareRespVO>({ url: '/pms/kb/document-share/open', data })
}

export const updateKnowledgeDocumentShare = (data: {
  documentId: number
  shareUserIds: number[]
  expireTime?: string
  accessCode?: string
  removeAccessCode?: boolean
}) => request.put<PmsKnowledgeDocumentShareRespVO>({ url: '/pms/kb/document-share/update', data })

// 修改文档分享成员列表
export const updateKnowledgeDocumentShareMemberList = (data: {
  documentId: number
  shareUserIds: number[]
}) => {
  return request.put({ url: '/pms/kb/document-share/update-member-list', data })
}

/** 关闭文档分享 */
export const closeKnowledgeDocumentShare = async (documentId: number) => {
  return await request.put<boolean>({ url: '/pms/kb/document-share/close', params: { documentId } })
}

// 查询公开分享的文档内容
export const getPublicKnowledgeDocument = (token: string, accessCode = '') => {
  return request.get<PmsKnowledgeDocumentSharePublicRespVO>({
    url: '/pms/kb/document-share/get-by-token',
    params: { token },
    headers: { isToken: false, 'X-Knowledge-Share-Code': accessCode }
  })
}

export const getPublicKnowledgeOfficePreviewConfig = (token: string, accessCode = '') =>
  request.get<Record<string, any>>({
    url: '/pms/kb/document-share/office-preview-config-by-token',
    params: { token },
    headers: { isToken: false, 'X-Knowledge-Share-Code': accessCode }
  })
