import { getTenantId } from '@/utils/auth'

export const getDefaultReagentSite = () => {
  switch (String(getTenantId())) {
    case '123':
      return 'SHANGHAI'
    case '124':
      return 'NINGBO'
    default:
      return undefined
  }
}
