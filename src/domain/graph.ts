import type { TopicStatus, TopicSummary } from './types'

export type NodeVisualState = 'backlog' | 'in_progress' | 'mastered' | 'needs_review' | 'paused'

export interface KnowledgeNodeData {
  [key: string]: unknown
  topicId: string
  path: string
  titulo: string
  categoria: string
  status: TopicStatus
  progresso: number
  visualState: NodeVisualState
  isOverdue: boolean
  tags: string[]
}

export interface GraphFilter {
  categoria?: string
  tag?: string
  status?: TopicStatus | 'todos'
  query?: string
}

export interface KnowledgeGraphNode {
  id: string
  type: 'knowledge'
  position: { x: number; y: number }
  data: KnowledgeNodeData
}

export interface KnowledgeGraphEdge {
  id: string
  source: string
  target: string
}

export function getNodeVisualState(topic: TopicSummary, todayIso: string): NodeVisualState {
  if (topic.status === 'pausado') return 'paused'
  if (topic.proximaRevisao && topic.proximaRevisao <= todayIso && (topic.status === 'revisando' || topic.status === 'dominado')) return 'needs_review'
  if (topic.status === 'dominado') return 'mastered'
  if (topic.status === 'revisando') return 'needs_review'
  if (topic.status === 'em_andamento') return 'in_progress'
  return 'backlog'
}

export function buildKnowledgeGraph(topics: TopicSummary[], filters: GraphFilter, todayIso: string): { nodes: KnowledgeGraphNode[]; edges: KnowledgeGraphEdge[] } {
  const query = filters.query?.trim().toLowerCase()
  const filtered = topics.filter(topic => (
    (!filters.categoria || topic.categoria === filters.categoria) &&
    (!filters.tag || topic.tags.includes(filters.tag)) &&
    (!filters.status || filters.status === 'todos' || topic.status === filters.status) &&
    (!query || `${topic.titulo} ${topic.categoria} ${topic.tags.join(' ')} ${topic.path}`.toLowerCase().includes(query))
  ))
  const categories = [...new Set(filtered.map(topic => topic.categoria))].sort((a, b) => a.localeCompare(b))
  const nodes = filtered.map((topic, index) => {
    const column = categories.indexOf(topic.categoria)
    const row = filtered.filter((item, itemIndex) => itemIndex < index && item.categoria === topic.categoria).length
    const visualState = getNodeVisualState(topic, todayIso)
    return {
      id: topic.id,
      type: 'knowledge' as const,
      position: { x: column * 260 + 40, y: row * 150 + 40 },
      data: {
        topicId: topic.id,
        path: topic.path,
        titulo: topic.titulo,
        categoria: topic.categoria,
        status: topic.status,
        progresso: topic.progresso,
        visualState,
        isOverdue: !!topic.proximaRevisao && topic.proximaRevisao <= todayIso,
        tags: topic.tags,
      },
    }
  })
  const idByPath = new Map(filtered.map(topic => [topic.path, topic.id]))
  const edges: KnowledgeGraphEdge[] = []
  const seen = new Set<string>()
  for (const topic of filtered) {
    for (const targetPath of (topic as TopicSummary & { conexoes?: string[] }).conexoes ?? []) {
      const targetId = idByPath.get(targetPath) ?? targetPath
      if (!filtered.some(item => item.id === targetId)) continue
      const edgeId = [topic.id, targetId].sort().join('--')
      if (!seen.has(edgeId)) {
        seen.add(edgeId)
        edges.push({ id: edgeId, source: topic.id, target: targetId })
      }
    }
  }
  return { nodes, edges }
}
