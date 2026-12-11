import { useEffect, useMemo, useState } from 'react'
import { ReactFlow, Background, Controls, MiniMap, type Node, type Edge } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { storage } from '../storage/LocalFilesystemProvider'
import { buildKnowledgeGraph, type GraphFilter } from '../domain/graph'
import { KnowledgeNode } from './KnowledgeNode'
import type { TopicSummary } from '../domain/types'

export function KnowledgeMapView({ workspacePath }: { workspacePath?: string }) {
  const [topics, setTopics] = useState<TopicSummary[]>([])
  const [filter, setFilter] = useState<GraphFilter>({})
  useEffect(() => { void storage.listIndexedTopics?.(workspacePath).then(setTopics) }, [workspacePath])
  const graph = useMemo(() => buildKnowledgeGraph(topics, filter, new Date().toISOString().slice(0, 10)), [topics, filter])
  const nodes = graph.nodes as unknown as Node[]
  const edges = graph.edges as Edge[]
  const categories = [...new Set(topics.map(topic => topic.categoria))]
  const tags = [...new Set(topics.flatMap(topic => topic.tags))]
  return <section className="knowledge-map"><header className="map-toolbar">
    <input placeholder="Buscar no mapa" value={filter.query ?? ''} onChange={e => setFilter(v => ({ ...v, query: e.target.value }))} />
    <select value={filter.categoria ?? ''} onChange={e => setFilter(v => ({ ...v, categoria: e.target.value || undefined }))}><option value="">Todas categorias</option>{categories.map(value => <option key={value}>{value}</option>)}</select>
    <select value={filter.tag ?? ''} onChange={e => setFilter(v => ({ ...v, tag: e.target.value || undefined }))}><option value="">Todas tags</option>{tags.map(value => <option key={value}>{value}</option>)}</select>
  </header><div className="map-canvas"><ReactFlow nodes={nodes} edges={edges} nodeTypes={{ knowledge: KnowledgeNode }} fitView><Background /><Controls /><MiniMap /></ReactFlow></div></section>
}
