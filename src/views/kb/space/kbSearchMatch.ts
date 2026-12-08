export function kbSearchPattern(keyword?: string, words: string[] = []) {
  const terms = Array.from(new Set([keyword, ...words].flatMap((word) => word?.trim() || [])))
    .sort((left, right) => right.length - left.length)
  return terms.length
    ? new RegExp(terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'giu')
    : undefined
}

export function kbSearchRanges(root: HTMLElement, pattern: RegExp): Range[] {
  const ranges: Range[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  const boundaries = 'blockquote,br,div,h1,h2,h3,h4,h5,h6,hr,li,p,pre,table,td,th'
  let text = ''
  let parts: { node: Text; start: number; end: number }[] = []

  function collect() {
    for (const match of text.matchAll(pattern)) {
      const start = match.index
      const end = start + match[0].length
      const first = parts.find((part) => part.end > start)!
      const last = parts.find((part) => part.end >= end)!
      const range = new Range()
      range.setStart(first.node, start - first.start)
      range.setEnd(last.node, end - last.start)
      ranges.push(range)
    }
    text = ''
    parts = []
  }

  let block: Element | null = null
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Element && node.matches(boundaries)) collect()
    if (!(node instanceof Text) || !node.length) continue
    const parent = node.parentElement?.closest(boundaries) ?? null
    if (parent !== block) collect()
    block = parent
    parts.push({ node, start: text.length, end: text.length + node.length })
    text += node.data
  }
  collect()
  return ranges
}

export function scrollToKbSearchMatch(range: Range) {
  const page = document.scrollingElement
  for (let parent = range.startContainer.parentElement; parent; parent = parent.parentElement) {
    const isPage = parent === page
    if (!isPage && !/^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) continue
    const hit = range.getClientRects()[0]
    if (!hit) return
    const top = isPage ? 0 : parent.getBoundingClientRect().top + parent.clientTop
    const height = isPage ? window.innerHeight : parent.clientHeight
    parent.scrollTop += hit.top + hit.height / 2 - top - height / 2
  }
}
