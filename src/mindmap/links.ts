export type TextSegment =
  | { type: 'text'; value: string }
  | { type: 'link'; label: string; url: string }

const COMBINED_LINK_RE = /\[([^\]\r\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'`]+)/gi

function trimTrailingPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl
  let trailing = ''
  while (url.length > 0) {
    const last = url[url.length - 1]
    if (/[.,;:!?]/.test(last)) {
      trailing = last + trailing
      url = url.slice(0, -1)
      continue
    }
    if (last === ')' || last === ']') {
      const open = last === ')' ? '(' : '['
      const opens = (url.match(new RegExp(`\\${open}`, 'g')) ?? []).length
      const closes = (url.match(new RegExp(`\\${last}`, 'g')) ?? []).length
      if (closes > opens) {
        trailing = last + trailing
        url = url.slice(0, -1)
        continue
      }
    }
    break
  }
  return { url, trailing }
}

export function splitTextWithLinks(text: string): TextSegment[] {
  if (!text) return []
  const segments: TextSegment[] = []
  let lastIndex = 0

  for (const match of text.matchAll(COMBINED_LINK_RE)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) })
    }

    if (match[1] && match[2]) {
      segments.push({ type: 'link', label: match[1], url: match[2] })
      lastIndex = start + match[0].length
    } else if (match[3]) {
      const { url, trailing } = trimTrailingPunctuation(match[3])
      segments.push({ type: 'link', label: url, url })
      if (trailing) segments.push({ type: 'text', value: trailing })
      lastIndex = start + match[0].length
    }
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) })
  }
  return segments
}

export function extractExternalLinks(text: string): Array<{ label: string; url: string }> {
  const seen = new Set<string>()
  const links: Array<{ label: string; url: string }> = []
  for (const seg of splitTextWithLinks(text)) {
    if (seg.type !== 'link' || seen.has(seg.url)) continue
    seen.add(seg.url)
    links.push({ label: formatUrlChipLabel(seg.label, seg.url), url: seg.url })
  }
  return links
}

export function formatUrlChipLabel(label: string, url: string): string {
  if (label !== url) return label
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./i, '')
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/$/, '') : ''
    const combined = `${host}${path}`
    return combined.length > 34 ? `${combined.slice(0, 33)}…` : combined
  } catch {
    return url
  }
}
