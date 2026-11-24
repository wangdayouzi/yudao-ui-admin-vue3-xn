import { pinyin } from 'pinyin-pro'

export const normalizePersonKeyword = (value: string) => value.trim().toLowerCase()

export const createPersonSearch = (name?: string, username?: string) => {
  const syllables = pinyin(name ?? '', {
    type: 'array',
    toneType: 'none',
    surname: 'head',
    v: true
  }).filter((syllable) => syllable.trim())
  const fullPinyin = syllables.join('').toLowerCase()
  const initials = syllables.map((syllable) => syllable[0]).join('').toLowerCase()
  const text = [name?.toLowerCase(), username?.toLowerCase()]
  return (keyword: string) => {
    const pinyinKeyword = keyword.replace(/\s/g, '').replace(/ü/g, 'v')
    return (
      !keyword ||
      text.some((value) => value?.includes(keyword)) ||
      fullPinyin.includes(pinyinKeyword) ||
      initials.includes(pinyinKeyword)
    )
  }
}
