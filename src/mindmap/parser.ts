import { isBranchColor, type BranchColor, type MindMapDocument, type MindMapLayoutMode, type MindMapNode } from './types'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/
const META_COMMENT_RE = /\s*<!--\s*mv:([^>]+?)\s*-->\s*$/
const LINK_RE = /^\[((?:\\\]|[^\]])*)\]\(([^)\s]+(?:\s+[^)]*)?)\)$/

function makeId(counter: { value: number }): string {
  counter.value += 1
  return `n-${counter.value}`
}

export function createNodeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `n-${crypto.randomUUID().slice(0, 8)}`
  }
  return `n-${Math.random().toString(36).slice(2, 10)}`
}

export function isMindMapContent(content: string): boolean {
  const match = content.match(FRONTMATTER_RE)
  if (!match) return false
  return /(?:^|\r?\n)markvault\s*:\s*mindmap\s*(?:\r?\n|$)/i.test(match[1])
}

export function createDefaultMindMap(title: string): string {
  const clean = title.trim() || 'Mapa Mental'
  return [
    '---',
    'markvault: mindmap',
    'layout: bilateral',
    '---',
    '',
    `# ${clean}`,
    '',
    '- Ideia principal <!-- mv:color=sage -->',
    '  - Detalhe ou nota livre',
    '- Próximo tópico <!-- mv:color=sky -->',
    '  - Pressione Tab para adicionar um filho',
    '  - Pressione Enter para adicionar um irmão',
    '',
  ].join('\n')
}

function encodeLinkTarget(path: string): string {
  return path
    .split('/')
    .map(segment => encodeURIComponent(segment).replace(/\(/g, '%28').replace(/\)/g, '%29'))
    .join('/')
}

function decodeLinkTarget(raw: string): string {
  const clean = raw.trim()
  try {
    return decodeURIComponent(clean)
  } catch {
    return clean
  }
}

function escapeLinkLabel(label: string): string {
  return label.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

function unescapeLinkLabel(label: string): string {
  return label.replace(/\\([\\[\]])/g, '$1')
}

function parseMeta(raw: string): { color?: BranchColor; collapsed?: boolean } {
  const result: { color?: BranchColor; collapsed?: boolean } = {}
  for (const part of raw.split(';')) {
    const [k, v] = part.split('=').map(s => s.trim())
    if (k === 'color' && isBranchColor(v)) result.color = v
    if (k === 'collapsed' && v === 'true') result.collapsed = true
  }
  return result
}

function serializeMeta(node: MindMapNode): string {
  const parts: string[] = []
  if (node.color) parts.push(`color=${node.color}`)
  if (node.collapsed) parts.push('collapsed=true')
  return parts.length ? ` <!-- mv:${parts.join(';')} -->` : ''
}

function parseNodeTextAndMeta(raw: string): { text: string; notePath?: string; color?: BranchColor; collapsed?: boolean } {
  let working = raw.trim()
  let color: BranchColor | undefined
  let collapsed: boolean | undefined

  const metaMatch = working.match(META_COMMENT_RE)
  if (metaMatch) {
    const meta = parseMeta(metaMatch[1])
    color = meta.color
    collapsed = meta.collapsed
    working = working.slice(0, metaMatch.index).trim()
  }

  let text = working
  let notePath: string | undefined
  const linkMatch = working.match(LINK_RE)
  if (linkMatch && !/^https?:\/\//i.test(linkMatch[2].trim())) {
    text = unescapeLinkLabel(linkMatch[1])
    notePath = decodeLinkTarget(linkMatch[2])
  }

  return { text, notePath, color, collapsed }
}

export function parseMindMap(content: string, fallbackTitle = 'Mapa Mental'): MindMapDocument {
  const counter = { value: 0 }
  let layout: MindMapLayoutMode = 'bilateral'
  let body = content

  const fmMatch = content.match(FRONTMATTER_RE)
  if (fmMatch) {
    const layoutMatch = fmMatch[1].match(/(?:^|\r?\n)layout\s*:\s*(bilateral|right)\s*(?:\r?\n|$)/i)
    if (layoutMatch) {
      layout = layoutMatch[1].toLowerCase() === 'right' ? 'right' : 'bilateral'
    }
    body = content.slice(fmMatch[0].length)
  }

  const root: MindMapNode = {
    id: makeId(counter),
    text: fallbackTitle.replace(/\.map\.md$/i, '').replace(/\.md$/i, '') || 'Mapa Mental',
    children: [],
  }

  const stack: Array<{ indent: number; node: MindMapNode }> = [{ indent: -1, node: root }]
  let foundRoot = false

  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    if (!foundRoot && /^#\s+/.test(trimmed)) {
      const parsed = parseNodeTextAndMeta(trimmed.replace(/^#\s+/, ''))
      root.text = parsed.text || root.text
      root.notePath = parsed.notePath
      root.color = parsed.color
      root.collapsed = parsed.collapsed
      foundRoot = true
      continue
    }

    const bulletMatch = rawLine.match(/^(\s*)[-*+]\s+(.*)$/)
    if (!bulletMatch) continue

    const indent = bulletMatch[1].replace(/\t/g, '  ').length
    const parsed = parseNodeTextAndMeta(bulletMatch[2])
    const node: MindMapNode = {
      id: makeId(counter),
      text: parsed.text,
      notePath: parsed.notePath,
      color: parsed.color,
      collapsed: parsed.collapsed,
      children: [],
    }

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
      stack.pop()
    }
    stack[stack.length - 1].node.children.push(node)
    stack.push({ indent, node })
  }

  return { layout, root }
}

function serializeNodeContent(node: MindMapNode): string {
  const cleanText = node.text.replace(/\r?\n/g, ' ').trim()
  const base = node.notePath
    ? `[${escapeLinkLabel(cleanText || node.notePath)}](${encodeLinkTarget(node.notePath)})`
    : cleanText || 'Sem título'
  return `${base}${serializeMeta(node)}`
}

function serializeChildren(nodes: MindMapNode[], depth: number, lines: string[]) {
  const prefix = '  '.repeat(depth)
  for (const node of nodes) {
    lines.push(`${prefix}- ${serializeNodeContent(node)}`)
    if (node.children.length) {
      serializeChildren(node.children, depth + 1, lines)
    }
  }
}

export function serializeMindMap(doc: MindMapDocument): string {
  const lines: string[] = [
    '---',
    'markvault: mindmap',
    `layout: ${doc.layout}`,
    '---',
    '',
    `# ${serializeNodeContent(doc.root)}`,
  ]
  if (doc.root.children.length) {
    lines.push('')
    serializeChildren(doc.root.children, 0, lines)
  }
  lines.push('')
  return lines.join('\n')
}
