import type { MailLogRespVO } from '@/api/system/mail/log'

import { UserTypeEnum } from '@/utils/constants'

export function formatRecipient(log: Partial<MailLogRespVO>) {
  if (log.userId == null) return '—'
  if (log.userType === UserTypeEnum.MEMBER) return `会员（${log.userId}）`

  const name = log.userNickname?.trim()
  const employeeNo = log.employeeNo?.trim()
  if (name && employeeNo) return `${name}（${employeeNo}）`
  if (name) return name
  if (employeeNo) return `工号 ${employeeNo}`
  return `用户 ID ${log.userId}`
}
