import { computed, ref, watch } from 'vue'
interface Task {
  id: number
  projectId: number
  parentId?: number
  status?: number
}

// 在可见结果内构树。父项被筛掉时，子项单独显示，不补查父项。
export function buildTaskTree<T extends Task>(items: T[]) {
  const byId = new Map(items.map((item) => [item.id, item]))
  const roots: T[] = []
  const children = new Map<number, T[]>()
  for (const item of items) {
    const parent = item.parentId ? byId.get(item.parentId) : undefined
    if (!parent || parent.parentId || parent.projectId !== item.projectId) {
      roots.push(item)
      continue
    }
    if (!children.has(parent.id)) children.set(parent.id, [])
    children.get(parent.id)!.push(item)
  }
  return { roots, children }
}

export function useTaskTree<T extends Task>(
  source: () => T[],
  query: { pageNo: number; pageSize: number }
) {
  const tree = computed(() => buildTaskTree(source()))
  const collapsed = ref(new Set<number>())
  const total = computed(() => tree.value.roots.length)
  watch([total, () => query.pageSize], () => {
    query.pageNo = Math.min(query.pageNo, Math.max(1, Math.ceil(total.value / query.pageSize)))
  })
  const rows = computed(() => {
    const start = (query.pageNo - 1) * query.pageSize
    return tree.value.roots
      .slice(start, start + query.pageSize)
      .flatMap((item) =>
        collapsed.value.has(item.id) ? [item] : [item, ...(tree.value.children.get(item.id) || [])]
      )
  })
  function toggle(id: number) {
    if (collapsed.value.has(id)) collapsed.value.delete(id)
    else collapsed.value.add(id)
  }
  function expand(id: number) {
    collapsed.value.delete(id)
  }
  function meta(item: T) {
    const children = tree.value.children.get(item.id) || []
    return {
      count: children.length,
      done: children.filter((c) => c.status === 3).length,
      collapsed: collapsed.value.has(item.id),
      nested: !!item.parentId && !!tree.value.children.get(item.parentId)?.includes(item)
    }
  }
  return { rows, total, meta, toggle, expand }
}
