import type { CategoryProgress, TopicSummary } from './types'

function stripFencedCode(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, '').replace(/~~~[\s\S]*?~~~/g, '')
}

export function computeChecklistProgress(markdownBody: string): number {
  const body = stripFencedCode(markdownBody)
  const items = [...body.matchAll(/^[ \t]*[-*+]\s+\[[ xX]\]/gm)]
  if (!items.length) return -1
  const checked = [...body.matchAll(/^[ \t]*[-*+]\s+\[[xX]\]/gm)].length
  return Math.round((checked / items.length) * 100)
}

export function aggregateCategoryProgress(topics: TopicSummary[]): CategoryProgress[] {
  const grouped = new Map<string, TopicSummary[]>()
  for (const topic of topics) grouped.set(topic.categoria, [...(grouped.get(topic.categoria) ?? []), topic])
  return [...grouped].map(([categoria, items]) => ({
    categoria,
    total: items.length,
    progressoMedio: items.length ? Math.round(items.reduce((sum, item) => sum + item.progresso, 0) / items.length) : 0,
    dominados: items.filter(item => item.status === 'dominado').length,
  })).sort((a, b) => a.categoria.localeCompare(b.categoria))
}

export function extractWikilinks(markdownBody: string): string[] {
  return [...new Set([...markdownBody.matchAll(/\[\[([^\]]+)\]\]/g)].map(match => {
    const target = match[1].split('|')[0].split('#')[0].trim()
    return target
  }).filter(Boolean))]
}
