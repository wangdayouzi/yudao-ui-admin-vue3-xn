/** 多选属性值以 JSON 数组字符串存储，读侧统一走这里解析。 */
export function multiValues(value?: string): string[] {
  if (!value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

/** 展示用：多选值连成「、」分隔的一行文字。 */
export function multiText(value?: string, emptyText = '—'): string {
  return multiValues(value).join('、') || emptyText
}
