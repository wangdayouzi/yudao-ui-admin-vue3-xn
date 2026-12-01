import { formatNullableDate } from '@/utils/formatTime'

/**
 * 知识库统一时间口径：YYYY-MM-DD HH:mm:ss。
 *
 * <p>浏览器默认的 `toLocaleString()` 会跟随系统区域设置输出 `12/1/2026, 10:51:57 AM`
 * 这类美式格式，页面上一律走这里，避免同一屏出现多种写法。
 */
export function kbTime(value?: string | number | null, emptyText = '—'): string {
  return formatNullableDate(value, 'YYYY-MM-DD HH:mm:ss', emptyText)
}

/** 只到分钟的紧凑写法，用于列表、卡片等窄列。 */
export function kbTimeShort(value?: string | number | null, emptyText = '—'): string {
  return formatNullableDate(value, 'YYYY-MM-DD HH:mm', emptyText)
}

/** 只到日期。 */
export function kbDate(value?: string | number | null, emptyText = '—'): string {
  return formatNullableDate(value, 'YYYY-MM-DD', emptyText)
}
