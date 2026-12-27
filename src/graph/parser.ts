import { resolveRelative } from '../storage/types'
import type { ParsedDocumentLinks, ParsedLink } from './types'

const NON_MD_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|svg|pdf|mp4|mp3|wav|zip|json|csv|docx?|xlsx?|pptx?)$/i

function normalizeSlash(value: string): string {
  return value.replaceAll('\\', '/').trim()
}

function stripMdExtension(value: string): string {
  return value.replace(/\.md$/i, '')
}

function trimSnippet(line: string, maxLen = 150): string {
  const cleaned = line.trim().replace(/\s+/g, ' ')
  if (cleaned.length <= maxLen) return cleaned
  return `${cleaned.slice(0, maxLen - 1)}…`
}

/**
 * Replaces fenced code blocks and inline code spans with spaces while preserving
 * line breaks so line numbers remain exact.
 */
export function stripCodePreserveLines(content: string): string {
  const lines = content.split(/\r?\n/)
  const out: string[] = []
  let fenceChar: '`' | '~' | null = null
  let fenceLen = 0

  for (const line of lines) {
    const trimmed = line.trimStart()
    if (!fenceChar) {
      const open = trimmed.match(/^(`{3,}|~{3,})/)
      if (open) {
        fenceChar = open[1][0] as '`' | '~'
        fenceLen = open[1].length
        out.push('')
        continue
      }
      // Replace inline code spans (`...`) with spaces of equal length.
      out.push(line.replace(/`+[^`\n]*`+/g, match => ' '.repeat(match.length)))
    } else {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`)
      if (closeRe.test(trimmed)) {
        fenceChar = null
        fenceLen = 0
      }
      out.push('')
    }
  }
  return out.join('\n')
}

export function normalizeTag(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '').replace(/[,;:.!?)]+$/, '')
  if (!cleaned) return null
  if (!/^[\p{L}_][\p{L}\p{N}_/-]*$/u.test(cleaned)) return null
  return cleaned.toLowerCase()
}

export function extractFrontmatter(content: string): { tags: string[]; bodyStartLine: number } {
  const lines = content.split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return { tags: [], bodyStartLine: 0 }

  let endIndex = -1
  for (let i = 1; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (trimmed === '---' || trimmed === '...') {
      endIndex = i
      break
    }
  }
  if (endIndex === -1) return { tags: [], bodyStartLine: 0 }

  const tags = new Set<string>()
  let inTagsList = false

  for (let i = 1; i < endIndex; i++) {
    const line = lines[i]
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/)
    if (keyMatch) {
      const key = keyMatch[1].toLowerCase()
      const value = keyMatch[2].trim()
      if (key === 'tags' || key === 'tag') {
        if (!value) {
          inTagsList = true
        } else {
          inTagsList = false
          const unwrapped = value.replace(/^\[/, '').replace(/\]$/, '')
          for (const part of unwrapped.split(/[,\s]+/)) {
            const unquoted = part.replace(/^["']|["']$/g, '')
            const norm = normalizeTag(unquoted)
            if (norm) tags.add(norm)
          }
        }
      } else {
        inTagsList = false
      }
      continue
    }
    if (inTagsList) {
      const itemMatch = line.match(/^\s*-\s+(.+)$/)
      if (itemMatch) {
        const unquoted = itemMatch[1].trim().replace(/^["']|["']$/g, '')
        const norm = normalizeTag(unquoted)
        if (norm) tags.add(norm)
      } else if (line.trim() !== '') {
        inTagsList = false
      }
    }
  }

  return { tags: Array.from(tags), bodyStartLine: endIndex + 1 }
}

export function parseDocumentLinksAndTags(content: string): ParsedDocumentLinks {
  const originalLines = content.split(/\r?\n/)
  const { tags: fmTags, bodyStartLine } = extractFrontmatter(content)
  const strippedLines = stripCodePreserveLines(content).split('\n')

  const links: ParsedLink[] = []
  const tagSet = new Set<string>(fmTags)

  const wikilinkRe = /(!)?\[\[([^\]\n]+)\]\]/g
  const mdLinkRe = /(!)?\[([^\]\n]*)\]\(([^)\n]+)\)/g
  const inlineTagRe = /(^|[\s([,;])#([\p{L}_][\p{L}\p{N}_/-]*)/gu

  for (let i = bodyStartLine; i < strippedLines.length; i++) {
    const line = strippedLines[i]
    if (!line) continue
    const lineNum = i + 1
    const snippet = trimSnippet(originalLines[i] ?? line)

    // 1. Wikilinks: [[target|alias]], [[target#heading|alias]], [[target]]
    wikilinkRe.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = wikilinkRe.exec(line)) !== null) {
      const isEmbed = Boolean(m[1])
      const inner = m[2].trim()
      if (!inner) continue
      const [beforeAlias, aliasPart] = inner.split('|')
      const [rawTarget, headingPart] = beforeAlias.split('#')
      const target = rawTarget.trim()
      if (!target) continue
      // Skip non-markdown media embeds like ![[image.png]]
      if (isEmbed && NON_MD_EXTENSIONS.test(target)) continue
      links.push({
        kind: 'wikilink',
        target,
        alias: aliasPart?.trim() || undefined,
        heading: headingPart?.trim() || undefined,
        line: lineNum,
        snippet,
      })
    }

    // 2. Standard Markdown links: [text](path.md)
    mdLinkRe.lastIndex = 0
    while ((m = mdLinkRe.exec(line)) !== null) {
      const isImage = Boolean(m[1])
      if (isImage) continue
      const label = m[2].trim()
      const rawHref = m[3].trim().replace(/^<|>$/g, '').split(/\s+/)[0] ?? ''
      if (!rawHref || rawHref.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(rawHref)) continue
      const [hrefPath, headingPart] = rawHref.split('#')
      if (!hrefPath || NON_MD_EXTENSIONS.test(hrefPath)) continue
      if (!/\.md$/i.test(hrefPath)) continue
      links.push({
        kind: 'markdown',
        target: hrefPath,
        alias: label || undefined,
        heading: headingPart?.trim() || undefined,
        line: lineNum,
        snippet,
      })
    }

    // 3. Inline #tags (ignore tags inside URLs or markdown links by stripping markdown URLs first)
    const lineWithoutUrls = line
      .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[\[[^\]]*\]\]/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')

    inlineTagRe.lastIndex = 0
    while ((m = inlineTagRe.exec(lineWithoutUrls)) !== null) {
      const candidate = m[2]
      // Avoid matching hex colors like #ff00aa or #abc
      if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(candidate)) continue
      const norm = normalizeTag(candidate)
      if (norm) tagSet.add(norm)
    }
  }

  return {
    links,
    tags: Array.from(tagSet).sort(),
  }
}

export interface FileCandidate {
  workspacePath: string
  path: string
}

export function resolveWikilinkTarget(
  rawTarget: string,
  fromPath: string,
  workspacePath: string,
  candidates: FileCandidate[],
): FileCandidate | null {
  const cleaned = normalizeSlash(rawTarget.split('#')[0] ?? '').replace(/^\.?\//, '')
  if (!cleaned) return null

  const targetLower = cleaned.toLowerCase()
  const targetNoExt = stripMdExtension(targetLower)

  // Partition candidates: prefer current workspace over other workspaces
  const sameWs = candidates.filter(c => c.workspacePath === workspacePath)
  const otherWs = candidates.filter(c => c.workspacePath !== workspacePath)
  const groups = [sameWs, otherWs]

  for (const group of groups) {
    if (!group.length) continue

    // 1. Exact path match from workspace root
    const exact = group.find(c => {
      const p = c.path.toLowerCase()
      return p === targetLower || stripMdExtension(p) === targetNoExt
    })
    if (exact) return exact

    // 2. Relative path from current document's folder (only in same workspace)
    if (group === sameWs && fromPath) {
      const rel = resolveRelative(fromPath, cleaned)
      if (rel) {
        const relLower = rel.toLowerCase()
        const relNoExt = stripMdExtension(relLower)
        const relMatch = group.find(c => {
          const p = c.path.toLowerCase()
          return p === relLower || stripMdExtension(p) === relNoExt
        })
        if (relMatch) return relMatch
      }
    }

    // 3. Suffix path match (e.g. "regras/claude" -> "docs/regras/claude.md")
    if (targetNoExt.includes('/')) {
      const suffixMatches = group.filter(c => {
        const p = stripMdExtension(c.path.toLowerCase())
        return p.endsWith(`/${targetNoExt}`)
      })
      if (suffixMatches.length) {
        suffixMatches.sort((a, b) => a.path.length - b.path.length)
        return suffixMatches[0]
      }
    }

    // 4. Basename match (e.g. "CLAUDE" -> "CLAUDE.md" or "pasta/CLAUDE.md")
    const baseMatches = group.filter(c => {
      const fileName = (c.path.split('/').pop() ?? c.path).toLowerCase()
      return fileName === targetLower || stripMdExtension(fileName) === targetNoExt
    })
    if (baseMatches.length) {
      baseMatches.sort((a, b) => a.path.length - b.path.length)
      return baseMatches[0]
    }
  }

  return null
}

/**
 * Converts Obsidian-style [[wikilinks]] outside code blocks/inline code into standard
 * markdown links with a `wikilink://` scheme so react-markdown renders them cleanly.
 */
export function preprocessWikilinksForMarkdown(content: string): string {
  const lines = content.split(/\r?\n/)
  const out: string[] = []
  let fenceChar: '`' | '~' | null = null
  let fenceLen = 0

  const replaceInNonCode = (segment: string): string =>
    segment.replace(/(!)?\[\[([^\]\n]+)\]\]/g, (full, embed: string | undefined, inner: string) => {
      const trimmed = inner.trim()
      if (!trimmed) return full
      const [beforeAlias, aliasPart] = trimmed.split('|')
      const [rawTarget, headingPart] = beforeAlias.split('#')
      const target = rawTarget.trim()
      if (!target) return full
      if (embed && NON_MD_EXTENSIONS.test(target)) return full
      const display = aliasPart?.trim() || (headingPart ? `${target} › ${headingPart.trim()}` : target)
      const encoded = encodeURIComponent(beforeAlias.trim())
      return `[${display}](wikilink://${encoded})`
    })

  for (const line of lines) {
    const trimmed = line.trimStart()
    if (!fenceChar) {
      const open = trimmed.match(/^(`{3,}|~{3,})/)
      if (open) {
        fenceChar = open[1][0] as '`' | '~'
        fenceLen = open[1].length
        out.push(line)
        continue
      }
      // Split by inline code spans so we never rewrite [[...]] inside `code`
      const parts = line.split(/(`+[^`\n]*`+)/g)
      out.push(parts.map((part, idx) => (idx % 2 === 1 ? part : replaceInNonCode(part))).join(''))
    } else {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`)
      if (closeRe.test(trimmed)) {
        fenceChar = null
        fenceLen = 0
      }
      out.push(line)
    }
  }

  return out.join('\n')
}
