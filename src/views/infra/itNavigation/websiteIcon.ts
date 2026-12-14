function webUrl(value: string, base?: string) {
  try {
    const url = new URL(value, base)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) {
      return url
    }
  } catch {
    // Ignore malformed or unsupported addresses.
  }
}

async function declaredIcon(page: URL) {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 2800)
  try {
    const response = await fetch(page.href, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer'
    })
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return
    const html = new DOMParser().parseFromString(await response.text(), 'text/html')
    const href = html.querySelector('link[rel~="icon" i][href]')?.getAttribute('href')
    const base = html.querySelector('base[href]')?.getAttribute('href')
    const documentUrl = response.url || page.href
    if (href) return webUrl(href, (base && webUrl(base, documentUrl)?.href) || documentUrl)
  } catch {
    // Sites that do not allow reading their HTML can still serve /favicon.ico.
  } finally {
    window.clearTimeout(timeout)
  }
}

function canLoadImage(url: URL) {
  return new Promise<boolean>((resolve) => {
    const image = new Image()
    const finish = (loaded: boolean) => {
      window.clearTimeout(timeout)
      image.onload = null
      image.onerror = null
      if (!loaded) image.removeAttribute('src')
      resolve(loaded)
    }
    const timeout = window.setTimeout(() => finish(false), 2800)
    image.referrerPolicy = 'no-referrer'
    image.onload = () => finish(image.naturalWidth > 0)
    image.onerror = () => finish(false)
    image.src = url.href
  })
}

export async function getWebsiteIcon(address: string) {
  const page = webUrl(address.trim())
  if (!page) return
  const declared = await declaredIcon(page)
  if (declared && declared.href.length <= 2048 && (await canLoadImage(declared))) {
    return declared.href
  }
  const fallback = new URL('/favicon.ico', page.origin)
  return (await canLoadImage(fallback)) ? fallback.href : undefined
}
