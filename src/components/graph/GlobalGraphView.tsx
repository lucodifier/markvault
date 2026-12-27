import { useEffect, useMemo, useState } from 'react'
import { CircleDashed, CircleDot, GitFork, Hash, RefreshCw, Search, X } from 'lucide-react'
import { filterVaultGraph, makeNoteNodeId } from '../../graph/builder'
import type { GraphNode, VaultGraph } from '../../graph/types'
import { useWorkspace } from '../../stores/workspaceStore'
import { GraphCanvas } from './GraphCanvas'

interface Props {
  graph: VaultGraph
  loading: boolean
  error: string | null
  initialQuery?: string
  onReload(): void
  onClose(): void
}

export function GlobalGraphView({ graph, loading, error, initialQuery = '', onReload, onClose }: Props) {
  const workspaces = useWorkspace(s => s.workspaces)
  const activeDoc = useWorkspace(s => s.document)
  const openDocument = useWorkspace(s => s.openDocument)
  const create = useWorkspace(s => s.create)

  const [query, setQuery] = useState(initialQuery)
  const [showTags, setShowTags] = useState(true)
  const [showUnresolved, setShowUnresolved] = useState(true)
  const [showOrphans, setShowOrphans] = useState(true)
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('')

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery)
  }, [initialQuery])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const filtered = useMemo(
    () =>
      filterVaultGraph(graph, {
        query,
        showTags,
        showUnresolved,
        showOrphans,
        workspacePath: workspaceFilter || undefined,
      }),
    [graph, query, showTags, showUnresolved, showOrphans, workspaceFilter],
  )

  const stats = useMemo(() => {
    let notes = 0
    let tags = 0
    let unresolved = 0
    for (const n of filtered.nodes) {
      if (n.kind === 'note') notes++
      else if (n.kind === 'tag') tags++
      else unresolved++
    }
    return { notes, tags, unresolved, edges: filtered.edges.length }
  }, [filtered])

  const activeNodeId = activeDoc ? makeNoteNodeId(activeDoc.workspacePath, activeDoc.path) : undefined

  const handleSelectNode = (node: GraphNode) => {
    if (node.kind === 'note' && node.path && node.workspacePath) {
      void openDocument(node.path, node.workspacePath)
      onClose()
      return
    }
    if (node.kind === 'tag') {
      setQuery(prev => (prev.trim().toLowerCase() === node.label.toLowerCase() ? '' : node.label))
      return
    }
    if (node.kind === 'unresolved' && node.path && node.workspacePath) {
      const targetPath = /\.md$/i.test(node.path) ? node.path : `${node.path}.md`
      void create(targetPath, false, node.workspacePath, `# ${node.label}\n\n`).then(ok => {
        if (ok) onClose()
      })
    }
  }

  return (
    <section className="graph-workspace" aria-label="Grafo de ligações">
      <div className="graph-toolbar">
        <div className="graph-toolbar-left">
          <div className="graph-search">
            <Search size={14} />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Filtrar por nota, pasta ou #tag…"
              aria-label="Filtrar nós do grafo"
            />
            {query && (
              <button type="button" className="icon-button" aria-label="Limpar filtro" onClick={() => setQuery('')}>
                <X size={13} />
              </button>
            )}
          </div>
          {workspaces.length > 1 && (
            <select
              className="graph-ws-select"
              value={workspaceFilter}
              onChange={e => setWorkspaceFilter(e.target.value)}
              aria-label="Filtrar por pasta"
            >
              <option value="">Todas as pastas ({workspaces.length})</option>
              {workspaces.map(ws => (
                <option key={ws.path} value={ws.path}>{ws.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="graph-toolbar-right">
          <button
            type="button"
            className={`graph-toggle ${showTags ? 'active' : ''}`}
            onClick={() => setShowTags(v => !v)}
            title="Mostrar ou ocultar nós de #tags"
          >
            <Hash size={13} />
            <span>Tags</span>
          </button>
          <button
            type="button"
            className={`graph-toggle ${showUnresolved ? 'active' : ''}`}
            onClick={() => setShowUnresolved(v => !v)}
            title="Mostrar ou ocultar links para notas ainda não criadas"
          >
            <CircleDashed size={13} />
            <span>Não criadas</span>
          </button>
          <button
            type="button"
            className={`graph-toggle ${showOrphans ? 'active' : ''}`}
            onClick={() => setShowOrphans(v => !v)}
            title="Mostrar ou ocultar notas sem ligações"
          >
            <CircleDot size={13} />
            <span>Órfãs</span>
          </button>
          <span className="graph-stats">
            {stats.notes} {stats.notes === 1 ? 'nota' : 'notas'} · {stats.edges} {stats.edges === 1 ? 'ligação' : 'ligações'}
            {stats.tags > 0 ? ` · ${stats.tags} tags` : ''}
          </span>
          <button type="button" className="icon-button" title="Recarregar grafo" aria-label="Recarregar grafo" onClick={onReload}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
          <button type="button" className="icon-button" title="Fechar grafo (Esc)" aria-label="Fechar grafo" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </div>

      {error && <div className="banner error" role="alert"><span>{error}</span></div>}

      <div className="graph-stage">
        {filtered.nodes.length > 0 ? (
          <GraphCanvas
            nodes={filtered.nodes}
            edges={filtered.edges}
            activeNodeId={activeNodeId}
            onSelectNode={handleSelectNode}
          />
        ) : (
          <div className="graph-empty">
            <GitFork size={34} strokeWidth={1.4} />
            <h3>{loading ? 'Indexando seu cofre…' : 'Nenhuma nota encontrada para exibir'}</h3>
            <p>
              {query
                ? 'Tente limpar o filtro de busca ou ativar mais tipos de nós.'
                : 'Conecte suas notas usando [[wikilinks]], links Markdown [texto](./nota.md) ou #tags.'}
            </p>
          </div>
        )}
        <div className="graph-legend">
          <span><i className="legend-dot note" />Nota</span>
          <span><i className="legend-dot tag" />Tag</span>
          <span><i className="legend-dot unresolved" />Não criada</span>
          <span className="legend-hint">Arraste nós · Scroll para zoom · Clique para abrir</span>
        </div>
      </div>
    </section>
  )
}
