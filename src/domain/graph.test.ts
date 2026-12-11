import { describe, expect, it } from 'vitest'
import { buildKnowledgeGraph, getNodeVisualState } from './graph'

describe('knowledge graph', () => {
  it('maps visual states', () => {
    expect(getNodeVisualState({ path: 'a.md', id: 'a', titulo: 'A', categoria: 'Geral', tags: [], status: 'dominado', progresso: 100, proximaRevisao: '2026-12-10' }, '2026-12-11')).toBe('needs_review')
  })
  it('filters and builds deterministic nodes', () => {
    const topics = [
      { path: 'a.md', id: 'a', titulo: 'SQL', categoria: 'Banco', tags: ['dados'], status: 'em_andamento' as const, progresso: 60, proximaRevisao: null, conexoes: [] },
    ]
    const graph = buildKnowledgeGraph(topics, { query: 'sql' }, '2026-12-11')
    expect(graph.nodes).toHaveLength(1)
  })
})
