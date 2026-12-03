import request from '@/config/axios'

/**
 * 知识库导出统一入口。
 *
 * <p>整库导出与目录导出共用 `/kb/operation/archive`：传 nodeId 时后端只打包该目录子树，
 * 不传时打包整个库；history 控制是否包含可查看的历史版本。
 */
export interface ArchiveExportOptions {
  nodeId?: number
  history?: boolean
  format?: 'ARCHIVE' | 'FILES'
}

export async function fetchArchiveZip(spaceId: number, options: ArchiveExportOptions = {}) {
  const params: Record<string, unknown> = {
    spaceId,
    history: options.history ?? false,
    format: options.format ?? 'ARCHIVE'
  }
  // nodeId 为空时不要传，避免后端把根目录当成某个节点。
  if (options.nodeId != null) params.nodeId = options.nodeId
  const blob = await request.download<Blob>({
    url: '/kb/operation/archive',
    params,
    // 归档上限 95 MB，慢网络下默认 150s 不够，单独放宽到 10 分钟。
    timeout: 600_000
  })
  const signature = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
  if (signature[0] !== 0x50 || signature[1] !== 0x4b) {
    if (blob.type.includes('json')) {
      const error = await blob.text().then((body) => JSON.parse(body)).catch(() => undefined)
      if (error?.msg) throw new Error(error.msg)
    }
    throw new Error('服务器未返回有效的 ZIP 文件')
  }
  return blob
}

/** 去掉文件名里的非法字符并限制长度，尽量保留扩展名，避免浏览器改名或下载失败。 */
export function safeFileName(name: string, fallback = '知识库'): string {
  const cleaned = (name || '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    // Windows 不允许文件名以点或空格结尾。
    .replace(/[.\s]+$/, '')
  if (!cleaned) return fallback
  const dot = cleaned.lastIndexOf('.')
  const extension = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : ''
  // 截断时优先保留扩展名，附件下载后系统才能正确识别类型。
  const base = (extension ? cleaned.slice(0, dot) : cleaned).slice(0, 120 - extension.length)
  let value = (base || fallback) + extension
  // Windows 保留设备名（CON、PRN、NUL 等）不能直接作为主文件名。
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(value)) value = '_' + value
  return value
}

/** 触发一次浏览器下载：临时建链、点击、再延迟释放 Blob URL。 */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  // Safari 要求临时链接在文档里才会触发下载。
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * CSV 单元格：加引号转义换行/逗号/引号，并防护公式注入。
 *
 * <p>知识库标题、标签、属性值都是用户可编辑内容，Excel 会把以 = + - @ 开头的内容当公式执行。
 */
function csvCell(value: string | null | undefined): string {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text
  return '"' + safe.replace(/"/g, '""') + '"'
}

/** 生成带 UTF-8 BOM 的 CSV 并下载，Excel 打开不会乱码。 */
export function downloadCsv(
  filename: string,
  rows: Array<Array<string | null | undefined>>
): void {
  const content = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, filename)
}
