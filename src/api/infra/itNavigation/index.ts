import request from '@/config/axios'

export interface Category {
  id?: number
  parentId?: number | null
  name: string
  sort: number
}

export interface Entry {
  id?: number
  name: string
  url: string
  environment: string
  remark?: string | null
  sort: number
  enabled: boolean
  defaultEntry: boolean
  showOnHome: boolean
  homeSort: number
}

export interface NavigationSystem {
  id?: number
  version?: number
  categoryId?: number
  name: string
  alias: string
  remark?: string | null
  icon: string
  iconUrl?: string | null
  useLogo?: boolean
  color: string
  sort: number
  enabled: boolean
  entries: Entry[]
}

export interface Catalog {
  categories: Category[]
  systems: NavigationSystem[]
}

export interface HomeLink {
  id: number
  name: string
  url: string
  icon: string
  iconUrl?: string | null
  color: string
}

export const getHomeLinks = (): Promise<HomeLink[]> =>
  request.get({ url: '/infra/it-navigation/home' })

export const getCatalog = (manage = false): Promise<Catalog> =>
  request.get({ url: `/infra/it-navigation/${manage ? 'manage' : 'catalog'}` })

export const saveCategory = (data: Category): Promise<number> =>
  request.post({ url: '/infra/it-navigation/category', data })

export const saveSystem = (data: NavigationSystem): Promise<number> =>
  data.id
    ? request.put({ url: `/infra/it-navigation/system/${data.id}`, data })
    : request.post({ url: '/infra/it-navigation/system', data })

export const deleteSystem = (id: number, version: number): Promise<boolean> =>
  request.delete({ url: `/infra/it-navigation/system/${id}`, params: { version } })

export const moveSystem = (
  id: number,
  data: { version: number; categoryId: number; anchorId?: number; before?: boolean }
): Promise<boolean> => request.put({ url: `/infra/it-navigation/system/${id}/move`, data })

export const downloadCatalog = (template = false) =>
  request.download({ url: `/infra/it-navigation/${template ? 'import-template' : 'export'}` })

export interface ImportResult {
  createdSystems: number
  createdEntries: number
  skippedSystems: number
}

export const importCatalog = (file: File) => {
  const data = new FormData()
  data.append('file', file)
  return request.upload<{ data: ImportResult }>({ url: '/infra/it-navigation/import', data })
}

export const reorderCategory = (id: number, anchorId: number, before: boolean): Promise<boolean> =>
  request.put({ url: `/infra/it-navigation/category/${id}/order`, params: { anchorId, before } })

export const reorderSystems = (
  categoryId: number,
  systems: { id: number; version: number }[]
): Promise<boolean> =>
  request.put({
    url: `/infra/it-navigation/category/${categoryId}/system-order`,
    data: { systems }
  })
