import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, FilePlus2, GitFork, Hash, Maximize2, X } from 'lucide-react'
import { extractLocalSubgraph, makeNoteNodeId } from '../../graph/builder'
import type { GraphNode, VaultGraph } from '../../graph/types'
import { useWorkspace } from '../../stores/workspaceStore'
import { GraphCanvas } from './GraphCanvas'

interface Props {
  graph: VaultGraph
  loading: boolean
  workspacePath: string
  path: string
  onOpenGlobalGraph(initialQuery?: string): void
  onClose(): void
}

export function BacklinksPanel({ graph, loading, workspacePath, path, onOpenGlobalGraph, onClose }: Props) {
  const openDocument = useWorkspace(s => s.openDocument)
  const create = useWorkspace(s => s.create)
  const [depth, setDepth] = useState<1 | 2>(1)
  const [includeTags, setIncludeTags] = useState(true)

  const currentNodeId = makeNoteNodeId(workspacePath, path)

  const localSubgraph = useMemo(
    () => extractLocalSubgraph(graph, currentNodeId, depth, includeTags),
    [graph, currentNodeId, depth, includeTags],
  )

  const backlinks = useMemo(
    () => graph.backlinksByNode.get(currentNodeId) ?? [],
    [graph, currentNodeId],
  )

  const outgoing = useMemo(
    () => graph.outgoingByNode.get(currentNodeId) ?? [],
    [graph, currentNodeId],
  )

  const tags = useMemo(
    () => graph.tagsByNode.get(currentNodeId) ?? [],
    [graph, currentNodeId],
  )

  const handleSelectNode = (node: GraphNode) => {
    if (node.kind === 'note' && node.path && node.workspacePath) {
      if (node.id !== currentNodeId) void openDocument(node.path, node.workspacePath)
      return
    }
    if (node.kind === 'tag') {
      onOpenGlobalGraph(node.label)
      return
    }
    if (node.kind === 'unresolved' && node.path && node.workspacePath) {
      const targetPath = /\.md$/i.test(node.path) ? node.path : `${node.path}.md`
      void create(targetPath, false, node.workspacePath, `# ${node.label}\n\n`)
    }
  }

  return (
    <aside className="backlinks-panel" aria-label="Grafo local e backlinks">
      <div className="backlinks-header">
        <div className="backlinks-title">
          <GitFork size={14} />
          <span>Conexões da nota</span>
        </div>
        <div className="backlinks-header-actions">
          <button
            type="button"
            className="icon-button"
            title="Abrir grafo global (Ctrl+G)"
            aria-label="Abrir grafo global"
            onClick={() => onOpenGlobalGraph()}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            className="icon-button"
            title="Fechar painel de conexões"
            aria-label="Fechar painel de conexões"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="local-graph-box">
        <div className="local-graph-bar">
          <span>GRAFO LOCAL</span>
          <div className="local-graph-toggles">
            <button
              type="button"
              className={depth === 1 ? 'active' : ''}
              onClick={() => setDepth(1)}
              title="Mostrar vizinhos diretos (1 salto)"
            >
              1 salto
            </button>
            <button
              type="button"
              className={depth === 2 ? 'active' : ''}
              onClick={() => setDepth(2)}
              title="Mostrar vizinhos de 2º grau (2 saltos)"
            >
              2 saltos
            </button>
            <button
              type="button"
              className={includeTags ? 'active' : ''}
              onClick={() => setIncludeTags(v => !v)}
              title="Incluir #tags no grafo local"
            >
              #tags
            </button>
          </div>
        </div>
        <div className="local-graph-stage">
          {localSubgraph.nodes.length > 0 ? (
            <GraphCanvas
              nodes={localSubgraph.nodes}
              edges={localSubgraph.edges}
              activeNodeId={currentNodeId}
              compact
              onSelectNode={handleSelectNode}
            />
          ) : (
            <div className="local-graph-empty">
              {loading ? 'Indexando…' : 'Sem ligações ainda'}
            </div>
          )}
        </div>
      </div>

      <div className="backlinks-scroll">
        {tags.length > 0 && (
          <section className="connections-section">
            <div className="connections-heading">
              <Hash size={13} />
              <span>Tags</span>
              <span className="connections-count">{tags.length}</span>
            </div>
            <div className="tag-chips">
              {tags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  className="tag-chip"
                  title={`Ver notas com #${tag} no grafo global`}
                  onClick={() => onOpenGlobalGraph(`#${tag}`)}
                >
                  #{tag}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="connections-section">
          <div className="connections-heading">
            <ArrowDownLeft size={13} />
            <span>Backlinks</span>
            <span className="connections-count">{backlinks.length}</span>
          </div>
          {backlinks.length > 0 ? (
            <ul className="connections-list">
              {backlinks.map((item, idx) => (
                <li key={`${item.sourceId}:${item.line}:${idx}`}>
                  <button
                    type="button"
                    className="backlink-item"
                    onClick={() => void openDocument(item.sourcePath, item.sourceWorkspacePath)}
                  >
                    <div className="backlink-item-head">
                      <strong>{item.sourceName}</strong>
                      <small>linha {item.line}</small>
                    </div>
                    <p>{item.snippet}</p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="connections-empty">Nenhuma nota aponta para este documento ainda.</p>
          )}
        </section>

        <section className="connections-section">
          <div className="connections-heading">
            <ArrowUpRight size={13} />
            <span>Links de saída</span>
            <span className="connections-count">{outgoing.length}</span>
          </div>
          {outgoing.length > 0 ? (
            <ul className="connections-list">
              {outgoing.map(item => (
                <li key={item.targetId}>
                  <button
                    type="button"
                    className={`outgoing-item ${item.kind === 'unresolved' ? 'unresolved' : ''}`}
                    onClick={() => {
                      if (item.kind === 'note' && item.path && item.workspacePath) {
                        void openDocument(item.path, item.workspacePath)
                      } else if (item.path && item.workspacePath) {
                        const targetPath = /\.md$/i.test(item.path) ? item.path : `${item.path}.md`
                        void create(targetPath, false, item.workspacePath, `# ${item.label}\n\n`)
                      }
                    }}
                  >
                    <span className="outgoing-label">{item.label}</span>
                    {item.kind === 'unresolved' ? (
                      <span className="outgoing-create" title="Criar nota">
                        <FilePlus2 size={12} /> Criar
                      </span>
                    ) : (
                      <small>linha {item.line}</small>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="connections-empty">
              Use <code>[[outra-nota]]</code> ou <code>[texto](./nota.md)</code> para criar ligações.
            </p>
          )}
        </section>
      </div>
    </aside>
  )
}
