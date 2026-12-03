import { getImage } from '@/api/kb/document'
import MarkdownIt from 'markdown-it'

const imageIdPattern = /^kb:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true })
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

export async function renderMarkdownWithImages(
  body: string,
  id?: number,
  version?: number,
  stagedImages?: ReadonlyMap<string, string>
) {
  return renderMarkdownWithImageLoader(
    body,
    async (imageId) =>
      stagedImages?.get(imageId) ??
      (id && version ? imageDataUrl(await getImage(id, version, imageId)) : undefined)
  )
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
