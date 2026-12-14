import request from '@/config/axios'

export type NumberResetCycle = 'NONE' | 'YEAR' | 'MONTH'

export interface NumberRuleVO {
  id?: number
  tenantId?: number
  code: string
  name: string
  prefix: string
  digits: number
  startNo: number
  yearlyReset: boolean
  status: number
  builtIn?: boolean
  lastNo?: number
  lastYear?: number
  formatTemplate?: string
  resetCycle?: NumberResetCycle | ''
  lastPeriod?: number
}

export const getNumberRules = (tenantId?: number) =>
  request.get<NumberRuleVO[]>({ url: '/infra/number-rule/list', params: { tenantId } })
export const getEnabledNumberRules = () => request.get<NumberRuleVO[]>({ url: '/infra/number-rule/enabled-list' })
export const getKnowledgeNumberRules = () =>
  request.get<NumberRuleVO[]>({ url: '/infra/number-rule/enabled-list', params: { knowledgeOnly: true } })
export const saveNumberRule = (data: NumberRuleVO, tenantId?: number) =>
  request.post<number>({ url: '/infra/number-rule/save', data, params: { tenantId } })
