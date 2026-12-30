import type { ArchiveItem, ReportFormat } from '@/api/quality'

type DirectoryPicker = (options: {
  mode: 'readwrite'
  id: string
}) => Promise<FileSystemDirectoryHandle>
export function directoryPicker() {
  const browser: Window & { showDirectoryPicker?: DirectoryPicker } = window
  return browser.isSecureContext ? browser.showDirectoryPicker?.bind(browser) : undefined
}

function checkName(name: string) {
  if (!name || name === '.' || name === '..' || /[\\/:*?"<>|]|[. ]$/.test(name))
    throw new Error('归档文件名或目录无效')
}

function checkCase(name: string, actual?: string) {
  if (actual && actual !== name) {
    throw new Error(`与已有的「${actual}」大小写冲突，请为此项目另选归档文件夹`)
  }
}
// 同一编号可能在整体顺延后属于另一份报告。按字节比较，不能仅凭文件名、大小或修改时间跳过。
async function sameContent(a: Blob, b: Blob, signal: AbortSignal) {
  if (a.size !== b.size) return false
  const chunk = 1024 * 1024
  for (let start = 0; start < a.size; start += chunk) {
    signal.throwIfAborted()
    const [left, right] = await Promise.all(
      [a, b].map(
        async (data) => new Uint8Array(await data.slice(start, start + chunk).arrayBuffer())
      )
    )
    if (left.some((byte, index) => byte !== right[index])) return false
  }
  return true
}

// Directory handles are private to one picker invocation. Reuse common year/platform/project
// prefixes within that run, particularly when the selected folder is on a network share.
export function createArchiveWriter(
  root: FileSystemDirectoryHandle,
  signal: AbortSignal,
  confirmReplace?: () => Promise<boolean>
) {
  const directories = new Map<string, FileSystemDirectoryHandle>()
  const entries = new WeakMap<FileSystemDirectoryHandle, Map<string, string>>()
  // Windows 和部分 NAS 按请求的大小写返回句柄。用目录里的真实名称核对，每批每层只读一次。
  async function rememberName(
    parent: FileSystemDirectoryHandle & { keys?(): AsyncIterable<string> },
    name: string
  ) {
    const key = name.toUpperCase()
    if (key === name.toLowerCase()) return
    let names = entries.get(parent)
    if (!names) {
      names = new Map()
      for await (const actual of parent.keys?.() ?? []) {
        signal.throwIfAborted()
        names.set(actual.toUpperCase(), actual)
      }
      entries.set(parent, names)
    }
    checkCase(name, names.get(key))
    names.set(key, name)
  }

  return async (item: ArchiveItem, format: ReportFormat, read: () => Promise<Blob>) => {
    if (!item.directory.length) throw new Error('缺少归档目录')
    item.directory.forEach(checkName)
    checkName(item.filename)
    let folder = root
    let path = ''
    for (const part of item.directory) {
      signal.throwIfAborted()
      path += '/' + part
      let next = directories.get(path)
      if (!next) {
        await rememberName(folder, part)
        next = await folder.getDirectoryHandle(part, { create: true })
        checkCase(part, next.name)
        directories.set(path, next)
      }
      folder = next
    }
    const name = item.filename + '.' + format
    await rememberName(folder, name)
    return writeArchiveFile(folder, name, format, read, signal, confirmReplace)
  }
}

async function writeArchiveFile(
  folder: FileSystemDirectoryHandle,
  name: string,
  format: ReportFormat,
  read: () => Promise<Blob>,
  signal: AbortSignal,
  confirmReplace?: () => Promise<boolean>
) {
  signal.throwIfAborted()
  const blob = await read()
  const header = format === 'docx' ? 'PK' : '%PDF-'
  if ((await blob.slice(0, header.length).text()) !== header)
    throw new Error('文件格式异常，请刷新后重试')
  signal.throwIfAborted()
  const file = await folder.getFileHandle(name, { create: true })
  checkCase(name, file.name)
  const existing = await file.getFile()
  checkCase(name, existing.name)
  if (existing.size) {
    if (await sameContent(existing, blob, signal)) return 'skipped'
    signal.throwIfAborted()
    if (!(await confirmReplace?.())) return 'kept'
  }
  signal.throwIfAborted()
  let stream: FileSystemWritableFileStream | undefined
  try {
    // 确认期间不持有写锁。拿到锁后再次校验，不能用刚才的确认覆盖其他人刚写入的文件。
    const options = { mode: 'exclusive', keepExistingData: false }
    stream = await file.createWritable(options)
    const latest = await file.getFile()
    checkCase(name, latest.name)
    if (await sameContent(latest, blob, signal)) {
      await stream.abort()
      return 'skipped'
    }
    if (!(await sameContent(latest, existing, signal))) throw new Error('原文件已变化，请重新归档')
    signal.throwIfAborted()
    await stream.write(blob)
    signal.throwIfAborted()
    await stream.close()
    return existing.size ? 'replaced' : 'saved'
  } catch (error) {
    await stream?.abort().catch(() => undefined)
    // A share can have other writers. Never unlink a file after releasing the write
    // lock: a check followed by removeEntry could delete another user's completed file.
    // A zero-byte placeholder remains retryable on the next run.
    throw error
  }
}
