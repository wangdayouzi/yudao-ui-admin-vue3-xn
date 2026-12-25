import type { KbAction } from '@/api/kb/space'
import type {
  MoveInput,
  PermissionChange,
  PermissionImpact,
  PermissionTarget
} from '@/api/kb/node/permission'
import type { KbNode } from '@/api/kb/node'
import { h } from 'vue'
import { ElMessageBox } from 'element-plus'
import { getMoveImpact, getPermissionImpact } from '@/api/kb/node/permission'
import { move } from '@/api/kb/node'

export const actionLabels: Record<KbAction, string> = {
  DISCOVER: '发现',
  VIEW: '查看',
  PREVIEW: '预览',
  DOWNLOAD: '下载',
  UPLOAD: '上传',
  EDIT: '编辑',
  PUBLISH: '发布',
  DELETE: '删除',
  MOVE: '移动',
  GRANT: '授权',
  ARCHIVE: '归档',
  SHARE: '分享',
  COMMENT: '评论'
}

export const describeActions = (items: KbAction[]) =>
  items.map((action) => actionLabels[action]).join('、') || '无'

function confirmImpact(
  impact: PermissionImpact,
  title: string,
  revoke: boolean,
  moveTitle?: string
) {
  const { changes, publicLinks, previousSource, nextSource } = impact
  const lines: string[] = []
  if (moveTitle) lines.push(moveTitle)
  if (previousSource !== nextSource || moveTitle) {
    lines.push(`权限来源　${previousSource} → ${nextSource}`)
  }
  if (changes) {
    lines.push(
      `预计影响 ${changes.members} 人、${changes.folders} 个文件夹、${changes.documents} 篇已发布文档。`
    )
    if (changes.independent) {
      lines.push(
        `其中 ${changes.independent} 处独立授权的实际权限将变化。保留的规则在重新获得资格后仍可生效。`
      )
    }
    if (changes.locations.length) lines.push('涉及内容（部分）　' + changes.locations.join('、'))
    for (const entry of changes.examples) {
      const differences: string[] = []
      if (entry.lost.length) differences.push('失去' + describeActions(entry.lost))
      if (entry.gained.length) differences.push('新增' + describeActions(entry.gained))
      lines.push(`${entry.name || '用户'}（${entry.id}）　${differences.join('，')}`)
    }
    if (changes.members > changes.examples.length)
      lines.push(`仅展示前 ${changes.examples.length} 人`)
    lines.push('按当前有效账号和授权估算，草稿与回收站不计入内容数量。')
  } else {
    lines.push('继承内容将使用目标位置的权限，独立授权仍受目标库和上级查看权限限制。')
  }
  if (publicLinks == null) lines.push('移动不会撤销已有公开链接。')
  else if (publicLinks > 0) {
    lines.push(`${publicLinks} 条有效公开链接${revoke ? '将一并撤销' : '将继续有效'}。`)
  }
  return ElMessageBox.confirm(
    h(
      'div',
      { style: 'max-height:55vh;overflow:auto;overflow-wrap:anywhere' },
      lines.map((line) => h('div', { style: 'margin:6px 0' }, line))
    ),
    title,
    { confirmButtonText: moveTitle ? '确认移动' : '确认保存', cancelButtonText: '取消' }
  ).then(
    () => true,
    () => false
  )
}

export async function confirmPermissionChange(
  target: PermissionTarget,
  change: PermissionChange,
  revoke: boolean
) {
  const result = await getPermissionImpact(target, change)
  return confirmImpact(result, '确认权限变化', revoke)
}

export async function moveWithPreview(node: KbNode, input: MoveInput, destination: string) {
  const impact = await getMoveImpact(node.id, input)
  if (
    !(await confirmImpact(impact, '确认移动', false, `将「${node.title}」移动到「${destination}」`))
  ) {
    return false
  }
  await move(node.id, { ...input, expectedVersion: impact.moveVersion })
  return true
}
