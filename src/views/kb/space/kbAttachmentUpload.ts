import * as api from '@/api/kb/document'
import { useUserStore } from '@/store/modules/user'

export const videoAttachmentExtensions = ['.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v']
export const isVideoAttachment = (filename: string) =>
  videoAttachmentExtensions.some((extension) => filename.toLowerCase().endsWith(extension))
export const ordinaryAttachmentLimit = 200 * 1024 * 1024
const resumePrefix = 'kb-video-upload:'
const resumeForMs = 24 * 60 * 60 * 1000

async function sha256(buffer: ArrayBuffer) {
  if (globalThis.crypto?.subtle) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  const { default: cryptoJs } = await import('crypto-js')
  return cryptoJs.SHA256(cryptoJs.lib.WordArray.create(new Uint8Array(buffer))).toString()
}

function resumeId(key: string) {
  try {
    const cutoff = Date.now() - resumeForMs
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const entry = localStorage.key(i)
      if (!entry?.startsWith(resumePrefix)) continue
      const saved = localStorage.getItem(entry)
      if (!saved || Number(saved.split(':')[0]) < cutoff) localStorage.removeItem(entry)
    }
    const existing = localStorage.getItem(key)?.split(':')[1]
    if (existing) {
      localStorage.setItem(key, `${Date.now()}:${existing}`)
      return existing
    }
  } catch {
    // Uploads still work when browser storage is unavailable.
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const uploadId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  try { localStorage.setItem(key, `${Date.now()}:${uploadId}`) } catch { /* optional resume */ }
  return uploadId
}

export async function stageKbAttachment(
  spaceId: number,
  parentId: number | null,
  file: File,
  onProgress?: (text: string) => void
) {
  if (!isVideoAttachment(file.name)) return api.stageAttachment(spaceId, parentId, file)
  const { chunkBytes, maxBytes } = await api.getVideoUploadLimits()
  if (!file.size) throw new Error('请选择有内容的视频')
  if (file.size > maxBytes) throw new Error(`视频上传上限为 ${Math.floor(maxBytes / 1024 / 1024)} MB`)
  const count = Math.ceil(file.size / chunkBytes)
  const chunk = (index: number) => file.slice(index * chunkBytes, (index + 1) * chunkBytes)
  const hashes: string[] = []
  onProgress?.('正在校验视频…')
  for (let index = 0; index < count; index++) {
    hashes.push(await sha256(await chunk(index).arrayBuffer()))
  }
  const fingerprint = await sha256(new TextEncoder().encode(hashes.join('')).buffer)
  const key = `${resumePrefix}${JSON.stringify([useUserStore().getUser.id, spaceId, parentId, file.name, fingerprint])}`
  const upload = { spaceId, parentId, filename: file.name, size: file.size, uploadId: resumeId(key), fingerprint }
  const status = await api.getVideoUploadStatus(upload)
  const received = new Set(status.received)
  if (!status.attachment) {
    for (let index = 0; index < count; index++) {
      if (received.has(index)) continue
      onProgress?.(`上传视频 ${Math.floor(received.size * 100 / count)}%`)
      await api.uploadVideoChunk(upload, index, hashes[index], chunk(index))
      received.add(index)
    }
    onProgress?.('正在合并视频…')
  }
  const attachment = status.attachment ?? await api.completeVideoUpload(upload)
  try { localStorage.removeItem(key) } catch { /* optional resume */ }
  return attachment
}
