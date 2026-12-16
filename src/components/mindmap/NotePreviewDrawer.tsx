import { useEffect, useState } from 'react'
import { Check, Edit3, ExternalLink, Eye, FilePlus2, FileWarning, Link2, Save, X } from 'lucide-react'
import { storage } from '../../storage/LocalFilesystemProvider'
import { resolveRelative } from '../../storage/types'
import { useWorkspace } from '../../stores/workspaceStore'
import { MarkdownPreview } from '../MarkdownPreview'

interface Props {
  mapPath: string
  workspacePath: string
  notePath: string
  nodeText: string
  onRelink(): void
  onClose(): void
}

export function NotePreviewDrawer({ mapPath, workspacePath, notePath, nodeText, onRelink, onClose }: Props) {
  const openLinkedNote = useWorkspace(s => s.openLinkedNote)
  const refresh = useWorkspace(s => s.refresh)
  const resolved = resolveRelative(mapPath, notePath)

  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [revision, setRevision] = useState('')
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setMissing(false)
    setError(null)
    setEditing(false)
    if (!resolved) {
      setLoading(false)
      setError('Caminho da nota vinculada é inválido ou aponta para fora do workspace.')
      return
    }
    storage.readFile(resolved, workspacePath)
      .then(snap => {
        if (!alive) return
        setContent(snap.content)
        setSaved(snap.content)
        setRevision(snap.revision)
        setLoading(false)
      })
      .catch(e => {
        if (!alive) return
        setMissing(true)
        setError(e instanceof Error ? e.message : String(e))
        setLoading(false)
      })
    return () => { alive = false }
  }, [resolved, workspacePath])

  const dirty = content !== saved

  const handleSave = async () => {
    if (!resolved || !dirty || saving) return
    setSaving(true)
    setError(null)
    try {
      const next = await storage.writeFile(resolved, content, revision, workspacePath)
      setSaved(content)
      setRevision(next.revision)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleCreateMissing = async () => {
    if (!resolved || saving) return
    setSaving(true)
    setError(null)
    try {
      const initial = `# ${nodeText.trim() || resolved.split('/').pop()?.replace(/\.md$/i, '') || 'Nota'}\n\n`
      await storage.createFile(resolved, initial, workspacePath)
      await refresh(workspacePath)
      const snap = await storage.readFile(resolved, workspacePath)
      setContent(snap.content)
      setSaved(snap.content)
      setRevision(snap.revision)
      setMissing(false)
      setEditing(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleOpenFull = async () => {
    if (!resolved) return
    if (dirty) await handleSave()
    await openLinkedNote(resolved, workspacePath, { workspacePath, path: mapPath })
  }

  return (
    <aside className="mindmap-drawer" aria-label="Nota vinculada">
      <header className="mindmap-drawer-header">
        <div className="mindmap-drawer-title">
          <strong>{resolved ? resolved.split('/').pop() : notePath}</strong>
          <small title={resolved ?? notePath}>{resolved ?? notePath}</small>
        </div>
        <div className="mindmap-drawer-actions">
          {!missing && resolved && (
            <>
              <button
                type="button"
                className="icon-button"
                title={editing ? 'Visualizar preview' : 'Edição rápida'}
                aria-label={editing ? 'Visualizar preview' : 'Edição rápida'}
                onClick={() => setEditing(v => !v)}
              >
                {editing ? <Eye size={15} /> : <Edit3 size={15} />}
              </button>
              {editing && (
                <button
                  type="button"
                  className="icon-button"
                  title="Salvar nota"
                  aria-label="Salvar nota"
                  disabled={!dirty || saving}
                  onClick={() => void handleSave()}
                >
                  {saving ? <Save size={15} /> : dirty ? <Save size={15} /> : <Check size={15} />}
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                title="Abrir no editor principal"
                aria-label="Abrir no editor principal"
                onClick={() => void handleOpenFull()}
              >
                <ExternalLink size={15} />
              </button>
            </>
          )}
          <button type="button" className="icon-button" title="Alterar nota vinculada" aria-label="Alterar nota vinculada" onClick={onRelink}>
            <Link2 size={15} />
          </button>
          <button type="button" className="icon-button" title="Fechar painel" aria-label="Fechar painel" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="mindmap-drawer-body">
        {loading ? (
          <p className="mindmap-drawer-status">Carregando nota…</p>
        ) : missing ? (
          <div className="mindmap-drawer-missing">
            <FileWarning size={26} />
            <strong>Nota não encontrada</strong>
            <p>O arquivo <code>{resolved ?? notePath}</code> não foi encontrado no workspace.</p>
            <div className="mindmap-drawer-missing-actions">
              {resolved && (
                <button type="button" className="primary" disabled={saving} onClick={() => void handleCreateMissing()}>
                  <FilePlus2 size={14} />
                  <span>Criar arquivo</span>
                </button>
              )}
              <button type="button" onClick={onRelink}>
                <Link2 size={14} />
                <span>Escolher outra nota</span>
              </button>
            </div>
          </div>
        ) : editing ? (
          <textarea
            className="mindmap-drawer-editor"
            value={content}
            onChange={e => setContent(e.target.value)}
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault()
                void handleSave()
              }
            }}
          />
        ) : (
          <div className="mindmap-drawer-preview">
            <MarkdownPreview content={content} path={resolved!} workspacePath={workspacePath} />
          </div>
        )}
        {error && !missing && <p className="danger-text mindmap-drawer-error" role="alert">{error}</p>}
      </div>
    </aside>
  )
}
