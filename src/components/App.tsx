import { useEffect, useMemo, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowLeft, BookOpen, Check, ChevronRight, Code2, Columns2, FilePlus2, FileText, FolderOpen, FolderPlus, GitFork, Library, ListTree, Network, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Save, Search, Settings, Shapes, TextSearch, X } from 'lucide-react'
import { useWorkspace } from '../stores/workspaceStore'
import { useWorkspaceLifecycle } from '../hooks/useWorkspaceLifecycle'
import { useVaultGraph } from '../hooks/useVaultGraph'
import { isExcalidrawFile, isMindMapFile } from '../storage/types'
import { countVisibleElements } from '../excalidraw/scene'
import { isMindMapContent, parseMindMap } from '../mindmap/parser'
import { countNodes } from '../mindmap/treeOps'
import type { MindMapViewMode } from '../mindmap/types'
import { ProjectSection, type FileAction } from './FileTree'
import { ActionDialog } from './ActionDialog'
import { MoveDialog } from './MoveDialog'
import { SearchDialog } from './SearchDialog'
import { ContentSearchDialog } from './ContentSearchDialog'
import { MarkdownEditor } from './MarkdownEditor'
import { MarkdownPreview } from './MarkdownPreview'
import { MindMapWorkspace } from './mindmap/MindMapWorkspace'
import { ExcalidrawWorkspace, type ExcalidrawViewMode } from './excalidraw/ExcalidrawWorkspace'
import { SettingsDialog } from './SettingsDialog'
import { GlobalGraphView } from './graph/GlobalGraphView'
import { BacklinksPanel } from './graph/BacklinksPanel'

export function App() {
  useWorkspaceLifecycle()
  const s = useWorkspace()
  const [action, setAction] = useState<FileAction | null>(null)
  const [search, setSearch] = useState(false)
  const [content, setContent] = useState(false)
  const [settings, setSettings] = useState(false)
  const [graphOpen, setGraphOpen] = useState(false)
  const [graphQuery, setGraphQuery] = useState('')
  const [connectionsOpen, setConnectionsOpen] = useState(() => {
    try { return localStorage.getItem('markvault:connections') === 'true' } catch { return false }
  })
  const [sidebar, setSidebar] = useState(true)
  const [mapView, setMapView] = useState<MindMapViewMode>('map')
  const [excalidrawView, setExcalidrawView] = useState<ExcalidrawViewMode>('canvas')
  const [width, setWidth] = useState(() => { try { return Number(localStorage.getItem('markvault:sidebar')) || 270 } catch { return 270 } })
  const d = s.document
  const isExcalidraw = !!d && isExcalidrawFile(d.path)
  const isMindMap = !!d && !isExcalidraw && (isMindMapFile(d.path) || isMindMapContent(d.content))
  const isRegularMarkdown = !!d && !isExcalidraw && !isMindMap
  const vaultGraph = useVaultGraph(graphOpen || (connectionsOpen && isRegularMarkdown))
  const mapStats = useMemo(() => {
    if (!d || !isMindMap) return null
    return countNodes(parseMindMap(d.content, d.path.split('/').pop()).root)
  }, [d, isMindMap])
  const excalidrawCount = useMemo(() => (d && isExcalidraw ? countVisibleElements(d.content) : 0), [d, isExcalidraw])
  const activeWorkspace = d ? (s.workspaces.find(w => w.path === d.workspacePath) ?? s.workspace) : s.workspace
  const reading = !graphOpen && s.mode === 'reading' && !!d && !isMindMap && !isExcalidraw
  const dirty = !!d && d.content !== d.saved
  const toggleConnections = () => {
    setConnectionsOpen(prev => {
      const next = !prev
      try { localStorage.setItem('markvault:connections', String(next)) } catch { /* ignore */ }
      return next
    })
  }
  const openGlobalGraph = (initialQuery = '') => {
    setGraphQuery(initialQuery)
    setGraphOpen(true)
  }
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 's') { event.preventDefault(); void useWorkspace.getState().save() }
      if (event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); setContent(true) }
      if (event.shiftKey && event.key.toLowerCase() === 'g') { event.preventDefault(); toggleConnections(); return }
      if (!event.shiftKey && event.key.toLowerCase() === 'g') { event.preventDefault(); setGraphOpen(v => !v) }
      if (event.key.toLowerCase() === 'p') { event.preventDefault(); setSearch(true) }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        const ws = useWorkspace.getState().workspace
        if (ws) setAction({ kind: 'file', workspacePath: ws.path, path: '' })
      }
      if (event.key === '\\') { event.preventDefault(); setSidebar(v => !v) }
      if (event.key === ',') { event.preventDefault(); setSettings(v => !v) }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  return <div className={`app ${reading ? 'reading' : ''}`} style={{ '--sidebar-width': `${Math.max(190, Math.min(440, width))}px` } as CSSProperties}>
    {sidebar && !reading && <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Library size={21} /></span><strong>MarkVault</strong></div>
      <button className="workspace-picker" onClick={() => void s.openWorkspace()} disabled={s.busy} title="Adicionar uma pasta local à lista de pastas abertas"><FolderOpen size={18} /><span><strong>{s.workspaces.length ? `Adicionar pasta` : 'Abrir pasta local'}</strong><small>{s.workspaces.length ? `${s.workspaces.length} ${s.workspaces.length === 1 ? 'pasta aberta' : 'pastas abertas'}` : 'Escolha sua pasta de notas'}</small></span><Plus size={15} /></button>
      <button className="find-button" onClick={() => setSearch(true)} disabled={!s.workspaces.length}><Search size={16} /><span>Localizar documento</span><kbd>Ctrl P</kbd></button>
      <button className="find-button content-find" onClick={() => setContent(true)} disabled={!s.workspaces.length}><TextSearch size={16} /><span>Buscar no conteúdo</span><kbd>Ctrl ⇧ F</kbd></button>
      <button className={`find-button graph-find ${graphOpen ? 'active' : ''}`} onClick={() => { setGraphQuery(''); setGraphOpen(v => !v) }} disabled={!s.workspaces.length}><GitFork size={16} /><span>Grafo de ligações</span><kbd>Ctrl G</kbd></button>
      <div className="explorer-heading"><span>PASTAS ABERTAS</span><div><button className="icon-button" aria-label="Adicionar pasta" title="Adicionar pasta" disabled={s.busy} onClick={() => void s.openWorkspace()}><Plus size={15} /></button><button className="icon-button" aria-label="Novo documento" title="Novo documento (Ctrl+N)" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'file', workspacePath: activeWorkspace.path, path: '' })}><FilePlus2 size={16} /></button><button className="icon-button" aria-label="Novo mapa mental" title="Novo mapa mental" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'mindmap', workspacePath: activeWorkspace.path, path: '' })}><Network size={15} /></button><button className="icon-button" aria-label="Novo desenho" title="Novo desenho Excalidraw" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'excalidraw', workspacePath: activeWorkspace.path, path: '' })}><Shapes size={15} /></button><button className="icon-button" aria-label="Nova pasta" title="Nova pasta" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'directory', workspacePath: activeWorkspace.path, path: '' })}><FolderPlus size={16} /></button><button className="icon-button" aria-label="Atualizar arquivos" title="Atualizar arquivos" disabled={!s.workspaces.length || s.busy} onClick={() => void s.refresh()}><RefreshCw size={14} /></button></div></div>
      <nav className="tree-scroll">{s.workspaces.length ? s.workspaces.map(ws => <ProjectSection key={ws.path} workspace={ws} entries={s.filesByWorkspace[ws.path] ?? []} activePath={d?.workspacePath === ws.path ? d.path : undefined} disabled={s.busy} onOpen={(path, wsPath) => { setGraphOpen(false); void s.openDocument(path, wsPath) }} onAction={setAction} onMove={(path, root, dir, destRoot) => void s.move(path, root, dir, destRoot)} onRefresh={wsPath => void s.refresh(wsPath)} onRemoveWorkspace={wsPath => void s.removeWorkspace(wsPath)} />) : <p className="sidebar-empty">Seus documentos, nas suas pastas.</p>}</nav>
      <div className="sidebar-footer"><button className="sidebar-settings" aria-label="Configurações" title="Configurações (Ctrl+,)" onClick={() => setSettings(true)}><Settings size={15} /><span>Configurações</span></button><span title="Sem sincronização ou conta">Privado</span></div>
      <div role="separator" aria-label="Largura da barra lateral" aria-orientation="vertical" aria-valuenow={width} tabIndex={0} className="sidebar-resize" onPointerDown={resize} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setWidth(Math.max(190, Math.min(440, e.clientX))) }} onPointerUp={e => { e.currentTarget.releasePointerCapture(e.pointerId); localStorage.setItem('markvault:sidebar', String(width)) }} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setWidth(v => Math.max(190, Math.min(440, v + (e.key === 'ArrowRight' ? 20 : -20)))) } }} />
    </aside>}
    <main className="main">
      <header className="topbar"><div className="document-title"><button className="icon-button" aria-label={sidebar ? 'Ocultar explorador' : 'Mostrar explorador'} title="Alternar explorador (Ctrl+\)" onClick={() => setSidebar(!sidebar)}>{sidebar && !reading ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</button><span className="toolbar-divider" />{graphOpen ? <GitFork size={17} /> : isExcalidraw ? <Shapes size={17} /> : isMindMap ? <Network size={17} /> : <FileText size={17} />}<span>{graphOpen ? 'Grafo de ligações' : (d?.path.split('/').pop() || 'Seu espaço de conhecimento')}</span>{!graphOpen && dirty && <span className="unsaved" title="Alterações não salvas" aria-label="Alterações não salvas" />}</div>
        {!graphOpen && d && (isExcalidraw ? (
          <div className="mode-switch" aria-label="Visão do desenho">{([
            ['canvas', Shapes, 'Desenho'], ['json', Code2, 'JSON'],
          ] as const).map(([mode, Icon, title]) => <button key={mode} title={title} aria-label={title} aria-pressed={excalidrawView === mode} className={excalidrawView === mode ? 'active' : ''} onClick={() => setExcalidrawView(mode)}><Icon size={15} /><span>{title}</span></button>)}</div>
        ) : isMindMap ? (
          <div className="mode-switch" aria-label="Visão do mapa mental">{([
            ['map', Network, 'Mapa'], ['tree', ListTree, 'Árvore'], ['markdown', Code2, 'Markdown'],
          ] as const).map(([mode, Icon, title]) => <button key={mode} title={title} aria-label={title} aria-pressed={mapView === mode} className={mapView === mode ? 'active' : ''} onClick={() => setMapView(mode)}><Icon size={15} /><span>{title}</span></button>)}</div>
        ) : (
          <div className="mode-switch" aria-label="Modo de visualização">{([
            ['markdown', Code2, 'Markdown'], ['split', Columns2, 'Dividido'], ['preview', FileText, 'Preview'], ['reading', BookOpen, 'Leitura'],
          ] as const).map(([mode, Icon, title]) => <button key={mode} title={title} aria-label={title} aria-pressed={s.mode === mode} className={s.mode === mode ? 'active' : ''} onClick={() => s.setMode(mode)}><Icon size={15} /><span>{title}</span></button>)}</div>
        ))}
        <div className="topbar-actions">
          {!graphOpen && !reading && isRegularMarkdown && (
            <button
              className={`icon-button ${connectionsOpen ? 'active' : ''}`}
              title="Conexões e grafo local (Ctrl+Shift+G)"
              aria-label="Conexões e grafo local"
              aria-pressed={connectionsOpen}
              onClick={toggleConnections}
            >
              <GitFork size={17} />
            </button>
          )}
          {!graphOpen && !reading && <button className="icon-button" title="Salvar (Ctrl+S)" aria-label="Salvar documento" disabled={!dirty || s.saving || !!s.conflict} onClick={() => void s.save()}><Save size={17} /></button>}
        </div>
      </header>
      {s.error && <div className="banner error" role="alert"><span>{s.error}</span><button onClick={s.dismissError} className="icon-button" aria-label="Dispensar erro"><X size={16} /></button></div>}
      {!graphOpen && s.conflict && d && <section className="conflict" role="alert"><div><strong>{s.conflict === 'deleted' ? 'O arquivo foi removido ou movido fora do aplicativo.' : 'Este documento também foi alterado fora do MarkVault.'}</strong><p>Seu texto está preservado. Escolha como resolver antes de continuar.</p></div><div className="conflict-buttons">{s.conflict !== 'deleted' && <><button onClick={() => void s.reload()}>Usar versão do disco</button><button onClick={() => void s.overwrite()}>Substituir disco pelo meu texto</button></>}<button className="primary" onClick={() => setAction({ kind: 'copy', workspacePath: d.workspacePath, path: d.path })}>Salvar cópia do meu texto</button></div>{s.conflict !== 'deleted' && <details><summary>Comparar com a versão do disco</summary><pre>{s.conflict.content}</pre></details>}</section>}
      {graphOpen ? (
        <GlobalGraphView
          graph={vaultGraph.graph}
          loading={vaultGraph.loading}
          error={vaultGraph.error}
          initialQuery={graphQuery}
          onReload={vaultGraph.reload}
          onClose={() => setGraphOpen(false)}
        />
      ) : d ? <>
        {!reading && <div className="breadcrumbs">{activeWorkspace?.name ? <span>{activeWorkspace.name}</span> : <span className="standalone-badge">Arquivo avulso</span>}{d.path.split('/').map((part, i) => <span key={i}><ChevronRight size={12} />{part}</span>)}{s.returnToMap && !isMindMap && <button type="button" className="return-to-map-btn" onClick={() => { const target = s.returnToMap!; void s.openDocument(target.path, target.workspacePath) }}><ArrowLeft size={12} /><span>Voltar ao mapa</span></button>}</div>}
        {isExcalidraw ? (
          <ExcalidrawWorkspace
            key={`${d.workspacePath}:${d.path}`}
            workspacePath={d.workspacePath}
            path={d.path}
            content={d.content}
            viewMode={excalidrawView}
            disabled={s.busy}
            onChangeContent={s.edit}
            onSwitchView={setExcalidrawView}
          />
        ) : isMindMap ? (
          <MindMapWorkspace
            key={`${d.workspacePath}:${d.path}`}
            workspacePath={d.workspacePath}
            path={d.path}
            content={d.content}
            viewMode={mapView}
            disabled={s.busy}
            onChangeContent={s.edit}
          />
        ) : (
          <div className="document-with-connections">
            <div className={`document-area mode-${s.mode}`}>
              {(s.mode === 'markdown' || s.mode === 'split') && <section className="source-pane"><div className="pane-label">MARKDOWN<span>.md</span></div><MarkdownEditor key={`${d.workspacePath}:${d.path}`} value={d.content} onChange={s.edit} disabled={s.busy} /></section>}
              {s.mode !== 'markdown' && <section className="preview-pane">{!reading && <div className="pane-label">PREVIEW<span><BookOpen size={13} />Leitura renderizada</span></div>}<div className="preview-scroll"><MarkdownPreview content={d.content} path={d.path} workspacePath={d.workspacePath} /></div></section>}
            </div>
            {!reading && connectionsOpen && (
              <BacklinksPanel
                graph={vaultGraph.graph}
                loading={vaultGraph.loading}
                workspacePath={d.workspacePath}
                path={d.path}
                onOpenGlobalGraph={openGlobalGraph}
                onClose={toggleConnections}
              />
            )}
          </div>
        )}
        <footer className="statusbar"><span>{s.saving ? 'Salvando…' : s.conflict ? 'Conflito externo' : dirty ? 'Alterações pendentes' : <><Check size={13} />Salvo no disco</>}</span><span>{isExcalidraw ? <>{excalidrawCount} {excalidrawCount === 1 ? 'elemento' : 'elementos'}<span className="status-divider">·</span>Excalidraw<span className="status-divider">·</span>UTF-8</> : isMindMap && mapStats ? <>{mapStats.total} {mapStats.total === 1 ? 'nó' : 'nós'}<span className="status-divider">·</span>{mapStats.linked} {mapStats.linked === 1 ? 'nota vinculada' : 'notas vinculadas'}<span className="status-divider">·</span>Mapa Mental<span className="status-divider">·</span>UTF-8</> : <>{d.content.trim() ? d.content.trim().split(/\s+/u).length : 0} palavras<span className="status-divider">·</span>{d.content.split('\n').length} linhas<span className="status-divider">·</span>Markdown<span className="status-divider">·</span>UTF-8</>}</span></footer>
      </> : <div className="welcome"><div className="welcome-symbol"><Library size={40} strokeWidth={1.3} /></div><span className="eyebrow">UM LUGAR PARA SUAS IDEIAS</span><h1>Conhecimento que<br />fica com você.</h1><p>Escreva, conecte ideias e encontre clareza.<br />Seus documentos Markdown, nas suas próprias pastas.</p><div className="welcome-actions"><button className="primary welcome-button" onClick={() => activeWorkspace ? setAction({ kind: 'file', workspacePath: activeWorkspace.path, path: '' }) : void s.openWorkspace()} disabled={s.busy}>{activeWorkspace ? <FilePlus2 size={18} /> : <FolderOpen size={18} />}{activeWorkspace ? 'Criar primeiro documento' : 'Abrir pasta local'}<ChevronRight size={16} /></button>{activeWorkspace && <button className="welcome-button welcome-secondary" onClick={() => setAction({ kind: 'mindmap', workspacePath: activeWorkspace.path, path: '' })} disabled={s.busy}><Network size={17} />Novo mapa mental</button>}{activeWorkspace && <button className="welcome-button welcome-secondary" onClick={() => setAction({ kind: 'excalidraw', workspacePath: activeWorkspace.path, path: '' })} disabled={s.busy}><Shapes size={17} />Novo desenho</button>}</div><div className="welcome-shortcuts"><span><kbd>Ctrl P</kbd>Encontrar documento</span><span><kbd>Ctrl N</kbd>Nova nota</span><span><kbd>Ctrl S</kbd>Salvar</span></div><small>Sem conta. Sem banco de dados. Apenas seus arquivos.</small></div>}
      {s.notice && <div className="notice" role="status">{s.notice}</div>}
    </main>
    {action?.kind === 'move' && <MoveDialog key={`${action.workspacePath}:${action.path}`} action={action} onClose={() => setAction(null)} />}
    {action && action.kind !== 'move' && <ActionDialog key={`${action.workspacePath}:${action.kind}:${action.path}`} action={action} onClose={() => setAction(null)} />}
    {search && <SearchDialog onClose={() => setSearch(false)} />}
    {content && <ContentSearchDialog onClose={() => setContent(false)} />}
    {settings && <SettingsDialog onClose={() => setSettings(false)} />}
  </div>
}
