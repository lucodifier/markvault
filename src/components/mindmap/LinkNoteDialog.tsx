import { useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { FilePlus2, FileText, Link2Off, Search, X } from 'lucide-react'
import { rankFiles } from '../../search'
import { isMindMapFile, relativePathBetween } from '../../storage/types'
import { storage } from '../../storage/LocalFilesystemProvider'
import { useWorkspace } from '../../stores/workspaceStore'

interface Props {
  mapPath: string
  workspacePath: string
  nodeText: string
  currentNotePath?: string
  onSelect(relativeNotePath: string, suggestedText?: string): void
  onUnlink(): void
  onClose(): void
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '')
  return cleaned || 'Nova nota'
}

export function LinkNoteDialog({ mapPath, workspacePath, nodeText, currentNotePath, onSelect, onUnlink, onClose }: Props) {
  const files = useWorkspace(s => s.filesByWorkspace[workspacePath] ?? [])
  const refresh = useWorkspace(s => s.refresh)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')

  const candidates = useMemo(() => {
    return rankFiles(files, query).filter(entry => entry.path !== mapPath)
  }, [files, query, mapPath])

  const defaultNewName = useMemo(() => {
    const base = query.trim() || nodeText.trim() || 'Nova nota'
    const clean = sanitizeFileName(base.replace(/\.md$/i, ''))
    return `${clean}.md`
  }, [query, nodeText])

  const mapDir = useMemo(() => mapPath.split('/').slice(0, -1).join('/'), [mapPath])

  const handleCreateAndLink = async () => {
    if (creating) return
    setCreating(true)
    setError('')
    try {
      const targetName = defaultNewName
      const fullPath = [mapDir, targetName].filter(Boolean).join('/')
      const heading = targetName.replace(/\.md$/i, '')
      await storage.createFile(fullPath, `# ${heading}\n\n`, workspacePath)
      await refresh(workspacePath)
      const rel = relativePathBetween(mapPath, fullPath)
      onSelect(rel, nodeText.trim() ? undefined : heading)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !creating) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal mindmap-link-modal">
          <Dialog.Title>Vincular nota Markdown</Dialog.Title>
          <Dialog.Description>
            Escolha um arquivo <code>.md</code> existente no workspace ou crie uma nova nota vinculada a este nó.
          </Dialog.Description>

          <div className="mindmap-link-search">
            <Search size={15} />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar nota .md ou digitar nome de uma nova nota…"
              onKeyDown={e => {
                if (e.key === 'Enter' && candidates.length > 0) {
                  e.preventDefault()
                  const picked = candidates[0]
                  const rel = relativePathBetween(mapPath, picked.path)
                  onSelect(rel, nodeText.trim() ? undefined : picked.name.replace(/\.md$/i, ''))
                  onClose()
                }
              }}
            />
          </div>

          <div className="mindmap-link-list" role="listbox" aria-label="Notas disponíveis">
            {candidates.length > 0 ? candidates.slice(0, 40).map(entry => {
              const rel = relativePathBetween(mapPath, entry.path)
              const isCurrent = currentNotePath === rel
              return (
                <button
                  key={entry.path}
                  type="button"
                  role="option"
                  aria-selected={isCurrent}
                  className={`mindmap-link-item ${isCurrent ? 'current' : ''}`}
                  onClick={() => {
                    onSelect(rel, nodeText.trim() ? undefined : entry.name.replace(/\.map\.md$/i, '').replace(/\.md$/i, ''))
                    onClose()
                  }}
                >
                  <FileText size={15} />
                  <span className="mindmap-link-item-text">
                    <strong>{entry.name}</strong>
                    <small>{entry.path}</small>
                  </span>
                  {isMindMapFile(entry.name) && <span className="mindmap-badge">Mapa</span>}
                  {isCurrent && <span className="mindmap-badge active">Vinculada</span>}
                </button>
              )
            }) : (
              <p className="mindmap-link-empty">Nenhuma nota encontrada para “{query}”.</p>
            )}
          </div>

          {error && <p className="danger-text" role="alert">{error}</p>}

          <div className="mindmap-link-footer">
            <button type="button" className="mindmap-create-note-btn" disabled={creating} onClick={() => void handleCreateAndLink()}>
              <FilePlus2 size={15} />
              <span>{creating ? 'Criando…' : `Criar “${defaultNewName}” e vincular`}</span>
            </button>
            <div className="mindmap-link-footer-right">
              {currentNotePath && (
                <button type="button" className="danger-text" disabled={creating} onClick={() => { onUnlink(); onClose() }}>
                  <Link2Off size={14} />
                  <span>Desvincular</span>
                </button>
              )}
              <button type="button" onClick={onClose} disabled={creating}>Fechar</button>
            </div>
          </div>

          <Dialog.Close asChild>
            <button className="modal-close icon-button" aria-label="Fechar" disabled={creating}><X size={18} /></button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
