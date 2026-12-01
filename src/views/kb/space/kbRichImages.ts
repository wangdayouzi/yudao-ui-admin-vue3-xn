import { getImage } from '@/api/kb/document'

const imageIdPattern = /^kb:([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i

export const imageDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })

export async function loadRichImages(
  body: string,
  id: number,
  version: number,
  sourceIds = new Map<string, string>()
) {
  const template = document.createElement('template')
  template.innerHTML = body
  await Promise.all(
    Array.from(template.content.querySelectorAll('img')).map(async (image) => {
      const declared = image.getAttribute('src') ?? ''
      const imageId = imageIdPattern.exec(declared)?.[1]
      if (!imageId) {
        image.remove()
        return
      }
      const inline = await imageDataUrl(await getImage(id, version, imageId))
      sourceIds.set(inline, imageId)
      image.setAttribute('src', inline)
    })
  )
  return template.innerHTML
}

export function storeRichImages(body: string, sourceIds: Map<string, string>) {
  const template = document.createElement('template')
  template.innerHTML = body
  template.content.querySelectorAll('img').forEach((image) => {
    const id = sourceIds.get(image.getAttribute('src') ?? '')
    if (id) image.setAttribute('src', `kb:${id}`)
    else image.remove()
  })
  return template.innerHTML
}
