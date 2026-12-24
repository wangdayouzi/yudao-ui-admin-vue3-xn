import request from '@/config/axios'
import { ElMessageBox } from 'element-plus'
export const drive = '/pms/pm/drive/'
export function requestId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16)
    return (c === 'x' ? n : (n & 3) | 8).toString(16)
  })
}
export async function uploadFile(
  file: File,
  projectId: number,
  itemId?: number,
  folderId?: number,
  row?: { id: number; version_id: number },
  note?: string
) {
  if (!file.size || file.size > 20 * 1024 * 1024) throw Error('请选择非空且不超过20 MiB的文件')
  const data = new FormData()
  data.append('file', file)
  data.append('projectId', String(projectId))
  if (itemId) data.append('itemId', String(itemId))
  if (folderId) data.append('folderId', String(folderId))
  if (note) data.append('note', note)
  function send() {
    return request.post({ url: drive + 'upload', data, headersType: 'multipart/form-data' })
  }
  if (row) {
    data.append('id', String(row.id))
    data.append('expected', String(row.version_id))
  }
  const result = await send()
  if (!result.conflict) return true
  let both = false
  try {
    await ElMessageBox.confirm('已有同名文件「' + file.name + '」', '文件重名', {
      confirmButtonText: result.canReplace ? '上传新版本' : '保留两份',
      cancelButtonText: result.canReplace ? '保留两份' : '跳过',
      distinguishCancelAndClose: true,
      closeOnClickModal: false,
      showClose: true
    })
    both = !result.canReplace
  } catch (action) {
    if (action !== 'cancel' || !result.canReplace) return false
    both = true
  }
  if (both) data.append('keepBoth', 'true')
  else {
    data.append('id', String(result.id))
    data.append('expected', String(result.expected))
  }
  await send()
  return true
}
