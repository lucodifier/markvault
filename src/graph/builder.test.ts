import { describe, expect, it } from 'vitest'
import { buildVaultGraph, extractLocalSubgraph, filterVaultGraph, makeNoteNodeId } from './builder'
import type { VaultDocument } from '../storage/types'

const docs: VaultDocument[] = [
  {
    workspacePath: '/brain',
    workspaceName: 'Brain',
    path: 'INDEX.md',
    name: 'INDEX.md',
    content: '# Cerebro\nVeja [[CLAUDE]], [Arquitetura](./arquitetura.md) e [[Futuro]].\n#indice',
  },
  {
    workspacePath: '/brain',
    workspaceName: 'Brain',
    path: 'CLAUDE.md',
    name: 'CLAUDE.md',
    content: '---\ntags: [regras, indice]\n---\nRegras do agente. Volta para [[INDEX]].',
  },
  {
    workspacePath: '/brain',
    workspaceName: 'Brain',
    path: 'arquitetura.md',
    name: 'arquitetura.md',
    content: '# Arquitetura\nBaseado em [[CLAUDE]]. #arquitetura',
  },
  {
    workspacePath: '/brain',
    workspaceName: 'Brain',
    path: 'orfa.md',
    name: 'orfa.md',
    content: '# Nota solta sem links',
  },
]

describe('vault graph builder', () => {
  it('builds notes, unresolved ghost nodes, tags, backlinks and outgoing links', () => {
    const graph = buildVaultGraph(docs)
    const indexId = makeNoteNodeId('/brain', 'INDEX.md')
    const claudeId = makeNoteNodeId('/brain', 'CLAUDE.md')

    expect(graph.nodes.filter(n => n.kind === 'note')).toHaveLength(4)
    expect(graph.nodes.filter(n => n.kind === 'unresolved').map(n => n.label)).toEqual(['Futuro'])
    expect(graph.nodes.filter(n => n.kind === 'tag').map(n => n.label).sort()).toEqual([
      '#arquitetura',
      '#indice',
      '#regras',
    ])

    const claudeBacklinks = graph.backlinksByNode.get(claudeId) ?? []
    expect(claudeBacklinks.map(b => b.sourcePath).sort()).toEqual(['INDEX.md', 'arquitetura.md'])

    const indexOutgoing = graph.outgoingByNode.get(indexId) ?? []
    expect(indexOutgoing.map(o => `${o.kind}:${o.label}`).sort()).toEqual([
      'note:CLAUDE',
      'note:arquitetura',
      'unresolved:Futuro',
    ])
  })

  it('filters orphans, tags, unresolved nodes and search queries', () => {
    const graph = buildVaultGraph(docs)

    const noExtras = filterVaultGraph(graph, {
      query: '',
      showTags: false,
      showUnresolved: false,
      showOrphans: false,
    })
    expect(noExtras.nodes.map(n => n.label).sort()).toEqual(['CLAUDE', 'INDEX', 'arquitetura'])

    const tagSearch = filterVaultGraph(graph, {
      query: '#regras',
      showTags: true,
      showUnresolved: true,
      showOrphans: true,
    })
    expect(tagSearch.nodes.map(n => n.label).sort()).toEqual(['#regras', 'CLAUDE'])
  })

  it('extracts 1-hop and 2-hop local subgraphs', () => {
    const graph = buildVaultGraph(docs)
    const arqId = makeNoteNodeId('/brain', 'arquitetura.md')

    const hop1 = extractLocalSubgraph(graph, arqId, 1, false)
    expect(hop1.nodes.map(n => n.label).sort()).toEqual(['CLAUDE', 'INDEX', 'arquitetura'])

    const hop2 = extractLocalSubgraph(graph, arqId, 2, false)
    expect(hop2.nodes.map(n => n.label).sort()).toEqual(['CLAUDE', 'Futuro', 'INDEX', 'arquitetura'])
  })
})
