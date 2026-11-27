const readPermissionLabels = [
  'Traverse folders/Execute files',
  'List folders/Read data',
  'Read attributes',
  'Read extended attributes',
  'Read permissions'
]
const writePermissionLabels = [
  'Create file/Write data',
  'Create folders/Append data',
  'Write attributes',
  'Write extended attributes',
  'Delete subfolders and files',
  'Delete'
]

export const readPermissionCodes = readPermissionLabels.map((_, index) => `R${index + 1}`)
export const writePermissionCodes = writePermissionLabels.map((_, index) => `W${index + 1}`)

export function permissionName(code: string) {
  return `${code.startsWith('R') ? '读取' : '写入'}${code.slice(1)}`
}

export function permissionLabel(code: string) {
  const labels = code.startsWith('R') ? readPermissionLabels : writePermissionLabels
  const label = labels[Number(code.slice(1)) - 1]
  return label ? `${permissionName(code)} · ${label}` : code
}
