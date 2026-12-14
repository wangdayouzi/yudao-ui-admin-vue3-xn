import { getImage } from '@/api/kb/document'
import hljs from 'highlight.js'
import MarkdownIt from 'markdown-it'

const imageIdPattern = /^kb:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i
const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
  highlight: (code, language) =>
    language && hljs.getLanguage(language)
      ? hljs.highlight(code, { language, ignoreIllegals: true }).value
      : ''
})

// 仅给自动识别的裸链接划边界，显式 Markdown 链接仍可使用含中文标点的地址。
const proseSeparator = /[，。；！？、：]/u
const matchLinks = markdown.linkify.match.bind(markdown.linkify)
const matchLinkAtStart = markdown.linkify.matchAtStart.bind(markdown.linkify)
markdown.linkify.match = (text: string) => {
  if (!proseSeparator.test(text)) return matchLinks(text)
  const matches = Array.from(text.matchAll(/[^，。；！？、：]+/gu)).flatMap((part) =>
    (matchLinks(part[0]) ?? []).map((match) => ({
      ...match,
      index: match.index + part.index,
      lastIndex: match.lastIndex + part.index
    }))
  )
  return matches.length ? matches : null
}
markdown.linkify.matchAtStart = (text: string) => {
  const boundary = text.search(proseSeparator)
  return matchLinkAtStart(boundary === -1 ? text : text.slice(0, boundary))
}

markdown.core.ruler.after('inline', 'kb_task_list', (state) => {
  for (let i = 2; i < state.tokens.length; i++) {
    const item = state.tokens[i - 2]
    const paragraph = state.tokens[i - 1]
    const inline = state.tokens[i]
    if (item.type !== 'list_item_open' || paragraph.type !== 'paragraph_open') continue
    if (inline.type !== 'inline' || !inline.children?.length) continue
    const marker = /^\[([ xX])\](?:[ \t]+|$)/.exec(inline.content)
    const first = inline.children[0]
    if (!marker || first.type !== 'text' || !first.content.startsWith(marker[0])) continue
    item.attrJoin('class', 'vditor-task')
    const checkbox = new state.Token('html_inline', '', 0)
    checkbox.content = marker[1] === ' '
      ? '<input type="checkbox" disabled>'
      : '<input type="checkbox" disabled checked>'
    first.content = first.content.slice(marker[0].length)
    inline.children.unshift(checkbox)
  }
})

const renderImage = markdown.renderer.rules.image
markdown.renderer.rules.image = (tokens, index, options, environment, renderer) => {
  const token = tokens[index]
  if (!imageIdPattern.test(token.attrGet('src') ?? '')) {
    return markdown.utils.escapeHtml(token.content)
  }
  return (
    renderImage?.(tokens, index, options, environment, renderer) ??
    renderer.renderToken(tokens, index, options)
  )
}
export const renderMarkdown = (source: string) => markdown.render(source)

export const imageDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })

export function createMarkdownImageLoader(
  id?: number,
  version?: number,
  stagedImages?: ReadonlyMap<string, File>
) {
  const cache = new Map<string, Promise<string | undefined>>()
  return (imageId: string) => {
    const cached = cache.get(imageId)
    if (cached) return cached
    const staged = stagedImages?.get(imageId)
    const file = staged
      ? Promise.resolve(staged)
      : id && version !== undefined
        ? getImage(id, version, imageId)
        : undefined
    if (!file) return Promise.resolve(undefined)
    const preview = file.then(imageDataUrl).catch(() => {
      cache.delete(imageId)
      return undefined
    })
    cache.set(imageId, preview)
    return preview
  }
}

export async function renderMarkdownWithImageLoader(
  body: string,
  loadImage: (id: string) => Promise<string | undefined>
) {
  const template = document.createElement('template')
  template.innerHTML = renderMarkdown(body)
  await Promise.all(
    Array.from(template.content.querySelectorAll('img')).map(async (image) => {
      const declared = image.getAttribute('src') ?? ''
      const imageId = imageIdPattern.exec(declared)?.[1]
      if (!imageId) {
        image.remove()
        return
      }
      try {
        const inline = await loadImage(imageId)
        if (inline) image.setAttribute('src', inline)
        else image.removeAttribute('src')
      } catch {
        image.removeAttribute('src')
      }
    })
  )
  return template.innerHTML
}
