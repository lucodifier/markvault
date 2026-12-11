import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react'
import { BookOpen, Check, ChevronRight, Code2, Columns2, FilePlus2, FileText, FolderOpen, FolderPlus, Library, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Save, Search, TextSearch, X } from 'lucide-react'
import { useWorkspace } from '../stores/workspaceStore'
import { useWorkspaceLifecycle } from '../hooks/useWorkspaceLifecycle'
import { ProjectSection, type FileAction } from './FileTree'
import { ActionDialog } from './ActionDialog'
import { MoveDialog } from './MoveDialog'
import { SearchDialog } from './SearchDialog'
import { ContentSearchDialog } from './ContentSearchDialog'
import { MarkdownEditor } from './MarkdownEditor'
import { MarkdownPreview } from './MarkdownPreview'
import { TodayView } from './TodayView'
import { KnowledgeMapView } from './KnowledgeMapView'
import { QuickSearchDialog } from './QuickSearchDialog'
import { SettingsDialog } from './SettingsDialog'
import { useGlobalShortcuts } from '../hooks/useGlobalShortcuts'

export function App() {
  useWorkspaceLifecycle()
  const s = useWorkspace()
  const [action, setAction] = useState<FileAction | null>(null)
  const [search, setSearch] = useState(false)
  const [content, setContent] = useState(false)
  const [quickSearch, setQuickSearch] = useState(false)
  const [settings, setSettings] = useState(false)
  const [studyView, setStudyView] = useState<'hoje' | 'topicos' | 'mapa'>('topicos')
  const [sidebar, setSidebar] = useState(true)
  const [width, setWidth] = useState(() => { try { return Number(localStorage.getItem('senecal:sidebar')) || 270 } catch { return 270 } })
  const d = s.document
  const activeWorkspace = d ? (s.workspaces.find(w => w.path === d.workspacePath) ?? s.workspace) : s.workspace
  const reading = s.mode === 'reading' && !!d
  const dirty = !!d && d.content !== d.saved
  useGlobalShortcuts({
    quickSearch: () => setQuickSearch(true),
    newTopic: () => { const ws = s.workspace; if (ws) setAction({ kind: 'file', workspacePath: ws.path, path: '' }) },
    save: () => { void s.save() },
    today: () => setStudyView('hoje'),
    topics: () => setStudyView('topicos'),
    map: () => setStudyView('mapa'),
  })
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 's') { event.preventDefault(); void useWorkspace.getState().save() }
      if (event.shiftKey && event.key.toLowerCase() === 'f') { event.preventDefault(); setContent(true) }
      if (event.key.toLowerCase() === 'p') { event.preventDefault(); setSearch(true) }
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault()
        const ws = useWorkspace.getState().workspace
        if (ws) setAction({ kind: 'file', workspacePath: ws.path, path: '' })
      }
      if (event.key === '\\') { event.preventDefault(); setSidebar(v => !v) }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])
  const resize = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  return <div className={`app ${reading ? 'reading' : ''}`} style={{ '--sidebar-width': `${Math.max(190, Math.min(440, width))}px` } as CSSProperties}>
    {sidebar && !reading && <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Library size={21} /></span><strong>Senecal</strong><span className="version">LOCAL</span></div>
      <button className="workspace-picker" onClick={() => void s.openWorkspace()} disabled={s.busy} title="Abrir ou criar uma pasta local de estudos"><FolderOpen size={18} /><span><strong>{s.workspaces.length ? `Adicionar pasta` : 'Abrir Cofre de Estudos'}</strong><small>{s.workspaces.length ? `${s.workspaces.length} ${s.workspaces.length === 1 ? 'pasta aberta' : 'pastas abertas'}` : 'Escolha ou crie sua pasta'}</small></span><Plus size={15} /></button>
      <button className="find-button" onClick={() => setSearch(true)} disabled={!s.workspaces.length}><Search size={16} /><span>Localizar documento</span><kbd>Ctrl P</kbd></button>
      <button className="find-button content-find" onClick={() => setContent(true)} disabled={!s.workspaces.length}><TextSearch size={16} /><span>Buscar no conteúdo</span><kbd>Ctrl ⇧ F</kbd></button>
      <div className="explorer-heading"><span>PASTAS ABERTAS</span><div><button className="icon-button" aria-label="Adicionar pasta" title="Adicionar pasta" disabled={s.busy} onClick={() => void s.openWorkspace()}><Plus size={15} /></button><button className="icon-button" aria-label="Novo documento" title="Novo documento (Ctrl+N)" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'file', workspacePath: activeWorkspace.path, path: '' })}><FilePlus2 size={16} /></button><button className="icon-button" aria-label="Nova pasta" title="Nova pasta" disabled={!activeWorkspace || s.busy} onClick={() => activeWorkspace && setAction({ kind: 'directory', workspacePath: activeWorkspace.path, path: '' })}><FolderPlus size={16} /></button><button className="icon-button" aria-label="Atualizar arquivos" title="Atualizar arquivos" disabled={!s.workspaces.length || s.busy} onClick={() => void s.refresh()}><RefreshCw size={14} /></button></div></div>
      <nav className="tree-scroll">{s.workspaces.length ? s.workspaces.map(ws => <ProjectSection key={ws.path} workspace={ws} entries={s.filesByWorkspace[ws.path] ?? []} activePath={d?.workspacePath === ws.path ? d.path : undefined} disabled={s.busy} onOpen={(path, wsPath) => void s.openDocument(path, wsPath)} onAction={setAction} onMove={(path, root, dir, destRoot) => void s.move(path, root, dir, destRoot)} onRefresh={wsPath => void s.refresh(wsPath)} onRemoveWorkspace={wsPath => void s.removeWorkspace(wsPath)} />) : <p className="sidebar-empty">Seus documentos, nas suas pastas.</p>}</nav>
      <div className="sidebar-footer"><span className="status-dot" />Arquivos locais · UTF-8<span title="Sem sincronização ou conta">Privado</span></div>
      <div role="separator" aria-label="Largura da barra lateral" aria-orientation="vertical" aria-valuenow={width} tabIndex={0} className="sidebar-resize" onPointerDown={resize} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setWidth(Math.max(190, Math.min(440, e.clientX))) }} onPointerUp={e => { e.currentTarget.releasePointerCapture(e.pointerId); localStorage.setItem('senecal:sidebar', String(width)) }} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setWidth(v => Math.max(190, Math.min(440, v + (e.key === 'ArrowRight' ? 20 : -20)))) } }} />
    </aside>}
    <main className="main">
      <header className="topbar"><div className="document-title"><button className="icon-button" aria-label={sidebar ? 'Ocultar explorador' : 'Mostrar explorador'} title="Alternar explorador (Ctrl+\)" onClick={() => setSidebar(!sidebar)}>{sidebar && !reading ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</button><span className="toolbar-divider" /><FileText size={17} /><span>{d?.path.split('/').pop() || 'Seu espaço de conhecimento'}</span>{dirty && <span className="unsaved" title="Alterações não salvas" aria-label="Alterações não salvas" />}</div>
        <nav className="study-tabs" aria-label="Seções principais"><button className={studyView === 'hoje' ? 'active' : ''} onClick={() => setStudyView('hoje')}>Hoje</button><button className={studyView === 'topicos' ? 'active' : ''} onClick={() => setStudyView('topicos')}>Tópicos</button><button className={studyView === 'mapa' ? 'active' : ''} onClick={() => setStudyView('mapa')}>Mapa</button></nav>
        {d && <div className="mode-switch" aria-label="Modo de visualização">{([
          ['markdown', Code2, 'Markdown'], ['split', Columns2, 'Dividido'], ['preview', FileText, 'Preview'], ['reading', BookOpen, 'Leitura'],
        ] as const).map(([mode, Icon, title]) => <button key={mode} title={title} aria-label={title} aria-pressed={s.mode === mode} className={s.mode === mode ? 'active' : ''} onClick={() => s.setMode(mode)}><Icon size={15} /><span>{title}</span></button>)}</div>}
        {!reading && <button className="icon-button" title="Salvar (Ctrl+S)" aria-label="Salvar documento" disabled={!dirty || s.saving || !!s.conflict} onClick={() => void s.save()}><Save size={17} /></button>}
      </header>
      {s.error && <div className="banner error" role="alert"><span>{s.error}</span><button onClick={s.dismissError} className="icon-button" aria-label="Dispensar erro"><X size={16} /></button></div>}
      {s.conflict && d && <section className="conflict" role="alert"><div><strong>{s.conflict === 'deleted' ? 'O arquivo foi removido ou movido fora do aplicativo.' : 'Este documento também foi alterado fora do Senecal.'}</strong><p>Seu texto está preservado. Escolha como resolver antes de continuar.</p></div><div className="conflict-buttons">{s.conflict !== 'deleted' && <><button onClick={() => void s.reload()}>Usar versão do disco</button><button onClick={() => void s.overwrite()}>Substituir disco pelo meu texto</button></>}<button className="primary" onClick={() => setAction({ kind: 'copy', workspacePath: d.workspacePath, path: d.path })}>Salvar cópia do meu texto</button></div>{s.conflict !== 'deleted' && <details><summary>Comparar com a versão do disco</summary><pre>{s.conflict.content}</pre></details>}</section>}
      {studyView === 'hoje' ? <TodayView workspacePath={s.workspace?.path} /> : studyView === 'mapa' ? <KnowledgeMapView workspacePath={s.workspace?.path} /> : d ? <>
        {!reading && <div className="breadcrumbs">{activeWorkspace?.name ? <span>{activeWorkspace.name}</span> : <span className="standalone-badge">Arquivo avulso</span>}{d.path.split('/').map((part, i) => <span key={i}><ChevronRight size={12} />{part}</span>)}</div>}
        <div className={`document-area mode-${s.mode}`}>
          {(s.mode === 'markdown' || s.mode === 'split') && <section className="source-pane"><div className="pane-label">MARKDOWN<span>.md</span></div><MarkdownEditor key={`${d.workspacePath}:${d.path}`} value={d.content} onChange={s.edit} disabled={s.busy} /></section>}
          {s.mode !== 'markdown' && <section className="preview-pane">{!reading && <div className="pane-label">PREVIEW<span><BookOpen size={13} />Leitura renderizada</span></div>}<div className="preview-scroll"><MarkdownPreview content={d.content} path={d.path} workspacePath={d.workspacePath} /></div></section>}
        </div>
        <footer className="statusbar"><span>{s.saving ? 'Salvando…' : s.conflict ? 'Conflito externo' : dirty ? 'Alterações pendentes' : <><Check size={13} />Salvo no disco</>}</span><span>{d.content.trim() ? d.content.trim().split(/\s+/u).length : 0} palavras<span className="status-divider">·</span>{d.content.split('\n').length} linhas<span className="status-divider">·</span>Markdown<span className="status-divider">·</span>UTF-8</span></footer>
      </> : <div className="welcome"><div className="welcome-symbol"><Library size={40} strokeWidth={1.3} /></div><span className="eyebrow">CONTROLE DE ESTUDOS LOCAL-FIRST</span><h1>Conhecimento que<br />permanece com você.</h1><p>Organize suas fontes, anote em Markdown, revise com repetição espaçada<br />e acompanhe seu mapa de conhecimentos no seu próprio disco.</p><button className="primary welcome-button" onClick={() => activeWorkspace ? setAction({ kind: 'file', workspacePath: activeWorkspace.path, path: '' }) : void s.openWorkspace()} disabled={s.busy}>{activeWorkspace ? <FilePlus2 size={18} /> : <FolderOpen size={18} />}{activeWorkspace ? 'Criar primeiro tópico' : 'Abrir ou Criar Cofre de Estudos'}<ChevronRight size={16} /></button><div className="welcome-shortcuts"><span><kbd>Ctrl P</kbd>Encontrar tópico</span><span><kbd>Ctrl N</kbd>Novo tópico</span><span><kbd>Ctrl S</kbd>Salvar</span></div><small>100% Local-First · Sem conta · Arquivos Markdown no seu controle.</small></div>}
      {s.notice && <div className="notice" role="status">{s.notice}</div>}
    </main>
    {action?.kind === 'move' && <MoveDialog key={`${action.workspacePath}:${action.path}`} action={action} onClose={() => setAction(null)} />}
    {action && action.kind !== 'move' && <ActionDialog key={`${action.workspacePath}:${action.kind}:${action.path}`} action={action} onClose={() => setAction(null)} />}
    {search && <SearchDialog onClose={() => setSearch(false)} />}
    {content && <ContentSearchDialog onClose={() => setContent(false)} />}
    {quickSearch && <QuickSearchDialog open onClose={() => setQuickSearch(false)} />}
    {settings && <SettingsDialog open onClose={() => setSettings(false)} workspace={s.workspace?.path} />}
  </div>
}
