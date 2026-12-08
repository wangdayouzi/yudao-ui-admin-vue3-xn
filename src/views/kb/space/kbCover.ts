const namedColors = {
  BLUE: '#4677d5',
  GREEN: '#229664',
  AMBER: '#bc8126',
  SLATE: '#65748c'
} as const

export const coverPalette = [
  ...Object.values(namedColors),
  '#0f766e', '#0891b2', '#4338ca', '#7c3aed',
  '#a21caf', '#be185d', '#c2410c', '#854d0e',
  '#475569', '#293449', '#dbeafe', '#fce7f3'
]

export const isCoverHex = (color: unknown): color is `#${string}` =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)

export function coverColor(value: string) {
  return isCoverHex(value) ? value : namedColors[value as keyof typeof namedColors] ?? namedColors.BLUE
}

export function coverIconColor(color: string) {
  const channels = [1, 3, 5].map((offset) => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  return luminance > 0.179 ? '#000' : '#fff'
}
