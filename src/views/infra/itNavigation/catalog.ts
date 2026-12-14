import type { Category, Entry } from '@/api/infra/itNavigation'

export interface CategoryNode extends Category {
  children: CategoryNode[]
}

export function categoryTree(
  categories: Category[],
  parentId: number | null = null
): CategoryNode[] {
  return categories
    .filter((category) => (category.parentId ?? null) === parentId)
    .map((category) => ({ ...category, children: categoryTree(categories, category.id) }))
}

export function descendantIds(categories: Category[], selected: number) {
  const ids = new Set([selected])
  const pending = [selected]
  while (pending.length) {
    const parent = pending.pop()
    for (const category of categories) {
      if (category.id != null && category.parentId === parent && !ids.has(category.id)) {
        ids.add(category.id)
        pending.push(category.id)
      }
    }
  }
  return ids
}

export function defaultEntry(entries: Entry[]) {
  const enabled = entries.filter((entry) => entry.enabled).sort((a, b) => a.sort - b.sort)
  return enabled.find((entry) => entry.defaultEntry) ?? enabled[0]
}
