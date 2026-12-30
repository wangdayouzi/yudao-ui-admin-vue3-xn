// 与后端 QualityReportNumber 一致。只去首尾空白，保留大小写、前导零和内部空格。
export const MAX_PROJECT_LENGTH = 92

export function projectNumberError(value?: string) {
  const number = value?.trim()
  if (!number) return '请选择或输入项目号'
  if (number.length > MAX_PROJECT_LENGTH) return '项目号不能超过 92 个字符'
  if (/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}\uFFFE\uFFFF\uFEFF\u200B]/u.test(number)) {
    return '项目号不能包含换行或控制字符'
  }
  return ''
}
