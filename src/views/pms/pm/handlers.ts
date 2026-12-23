type State = { id?: number; flowKey?: string; handlerMode?: string; allowedNext?: string }
type Item = {
  statusId?: number
  taskHandlers?: string
  assigneeUserId?: number
  summaryTask?: boolean
}
export function canEnter(item: Item, target: State, states: State[]) {
  if (item.summaryTask || target.id === item.statusId) return false
  const source = states.find((x) => x.id === item.statusId)
  if (source?.allowedNext?.trim() && !source.allowedNext.split(',').includes(target.flowKey || ''))
    return false
  if (!target.handlerMode) return true
  if (!item.assigneeUserId) return false
  return (
    target.handlerMode === 'PROJECT' ||
    !!JSON.parse(item.taskHandlers || '{}')[target.flowKey || '']
  )
}
export function handlerLabel(item: {
  handlerName?: string
  reviewerId?: number
  assigneeUserId?: number
}) {
  return item.reviewerId && item.reviewerId !== item.assigneeUserId
    ? '当前处理人：' + (item.handlerName || '#' + item.reviewerId)
    : ''
}
