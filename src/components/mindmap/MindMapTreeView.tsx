import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, FileText, GripVertical, Link2, Palette, Plus, Trash2 } from 'lucide-react'
import { extractExternalLinks } from '../../mindmap/links'
import { BRANCH_COLORS, type BranchColor, type MindMapNode } from '../../mindmap/types'
import { countDescendants, flattenVisibleNodes } from '../../mindmap/treeOps'
import { storage } from '../../storage/LocalFilesystemProvider'
import { useWorkspace } from '../../stores/workspaceStore'

interface Props {
  root: MindMapNode
  selectedId: string
  editingId: string | null
  existingNotes: Set<string>
  resolveNote(notePath: string): string | null
  onSelect(id: string): void
  onStartEdit(id: string): void
  onStopEdit(): void
  onChangeText(id: string, text: string): void
  onAddChild(parentId: string): void
  onAddSibling(targetId: string): void
  onDelete(id: string): void
  onIndent(id: string): void
  onOutdent(id: string): void
  onToggleCollapse(id: string): void
  onChangeColor(id: string, color: BranchColor): void
  onMove(sourceId: string, targetId: string, placement: 'child' | 'before' | 'after'): void
  onOpenLinkPicker(id: string): void
  onOpenLinkedNote(id: string): void
}

function noteLabel(notePath: string): string {
  const file = notePath.split('/').pop() ?? notePath
  return file.replace(/\.map\.md$/i, '').replace(/\.md$/i, '')
}

export function MindMapTreeView(props: Props) {
  const { root, selectedId, editingId } = props
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; placement: 'before' | 'child' | 'after' } | null>(null)
  const [colorMenuId, setColorMenuId] = useState<string | null>(null)
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map())

  const visible = flattenVisibleNodes(root)
  const visibleIds = visible.map(item => item.node.id)

  useEffect(() => {
    if (!editingId) return
    const input = inputRefs.current.get(editingId)
    if (input && document.activeElement !== input) {
      input.focus()
      const len = input.value.length
      input.setSelectionRange(len, len)
    }
  }, [editingId])

  const focusByOffset = (currentId: string, delta: number) => {
    const idx = visibleIds.indexOf(currentId)
    if (idx === -1) return
    const next = visibleIds[idx + delta]
    if (!next) return
    props.onSelect(next)
    props.onStartEdit(next)
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>, node: MindMapNode, depth: number) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (depth === 0) props.onAddChild(node.id)
      else props.onAddSibling(node.id)
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      if (depth === 0) {
        props.onAddChild(node.id)
      } else if (event.shiftKey) {
        props.onOutdent(node.id)
      } else {
        props.onIndent(node.id)
      }
      return
    }
    if (event.key === 'Backspace' && node.text === '' && depth > 0 && node.children.length === 0) {
      event.preventDefault()
      props.onDelete(node.id)
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusByOffset(node.id, -1)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusByOffset(node.id, 1)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      props.onStopEdit()
    }
  }

  const computeDropPlacement = (event: DragEvent<HTMLDivElement>, depth: number): 'before' | 'child' | 'after' => {
    if (depth === 0) return 'child'
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientY - rect.top) / Math.max(1, rect.height)
    if (ratio < 0.28) return 'before'
    if (ratio > 0.72) return 'after'
    return 'child'
  }

  const renderBranch = (node: MindMapNode, depth: number, branchColor: BranchColor) => {
    const isSelected = node.id === selectedId
    const hasChildren = node.children.length > 0
    const hiddenCount = node.collapsed ? countDescendants(node) : 0
    const resolvedNote = node.notePath ? props.resolveNote(node.notePath) : null
    const noteMissing = !!node.notePath && (!resolvedNote || !props.existingNotes.has(resolvedNote))
    const externalLinks = extractExternalLinks(node.text)
    const isDrop = dropTarget?.id === node.id ? dropTarget.placement : null

    return (
      <li key={node.id} className="mtree-item" data-branch={branchColor}>
        <div
          className={[
            'mtree-row',
            depth === 0 ? 'mtree-root' : '',
            isSelected ? 'selected' : '',
            isDrop ? `drop-${isDrop}` : '',
          ].filter(Boolean).join(' ')}
          draggable={depth > 0}
          onDragStart={event => {
            if (depth === 0) return
            setDraggedId(node.id)
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', node.id)
          }}
          onDragEnd={() => {
            setDraggedId(null)
            setDropTarget(null)
          }}
          onDragOver={event => {
            if (!draggedId || draggedId === node.id) return
            event.preventDefault()
            event.dataTransfer.dropEffect = 'move'
            setDropTarget({ id: node.id, placement: computeDropPlacement(event, depth) })
          }}
          onDragLeave={() => {
            if (dropTarget?.id === node.id) setDropTarget(null)
          }}
          onDrop={event => {
            event.preventDefault()
            event.stopPropagation()
            if (draggedId && draggedId !== node.id) {
              props.onMove(draggedId, node.id, computeDropPlacement(event, depth))
            }
            setDraggedId(null)
            setDropTarget(null)
          }}
          onClick={() => props.onSelect(node.id)}
        >
          {depth > 0 && (
            <span className="mtree-drag" title="Arraste para mover ou reordenar" aria-hidden="true">
              <GripVertical size={13} />
            </span>
          )}

          {hasChildren ? (
            <button
              type="button"
              className="mtree-toggle"
              aria-label={node.collapsed ? 'Expandir ramo' : 'Colapsar ramo'}
              aria-expanded={!node.collapsed}
              onClick={e => { e.stopPropagation(); props.onToggleCollapse(node.id) }}
            >
              {node.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
          ) : (
            <span className="mtree-toggle-spacer" />
          )}

          {depth > 0 && <span className={`mtree-dot branch-${branchColor}`} aria-hidden="true" />}

          <div className="mtree-content">
            <input
              ref={el => {
                if (el) inputRefs.current.set(node.id, el)
                else inputRefs.current.delete(node.id)
              }}
              className={`mtree-input ${depth === 0 ? 'mtree-root-input' : depth === 1 ? 'mtree-branch-input' : ''}`}
              value={node.text}
              placeholder={depth === 0 ? 'Título do mapa mental' : 'Escreva uma ideia…'}
              aria-label={depth === 0 ? 'Título do mapa mental' : 'Texto do nó'}
              onFocus={() => {
                props.onSelect(node.id)
                props.onStartEdit(node.id)
              }}
              onChange={e => props.onChangeText(node.id, e.target.value)}
              onKeyDown={e => handleInputKeyDown(e, node, depth)}
            />

            {node.notePath && (
              <button
                type="button"
                className={`mindmap-note-chip ${noteMissing ? 'missing' : ''}`}
                title={noteMissing ? `Arquivo não encontrado: ${node.notePath}` : `Abrir nota vinculada: ${node.notePath}`}
                onClick={e => { e.stopPropagation(); props.onOpenLinkedNote(node.id) }}
              >
                <FileText size={12} />
                <span>{noteLabel(node.notePath)}</span>
              </button>
            )}

            {externalLinks.map(link => (
              <a
                key={link.url}
                href={link.url}
                className="mindmap-external-chip"
                title={`Abrir no navegador: ${link.url}`}
                onClick={e => {
                  e.preventDefault()
                  e.stopPropagation()
                  void storage.openExternal(link.url).catch(err => useWorkspace.setState({ error: String(err) }))
                }}
              >
                <ExternalLink size={11} />
                <span>{link.label}</span>
              </a>
            ))}

            {hiddenCount > 0 && (
              <button
                type="button"
                className="mtree-collapsed-pill"
                onClick={e => { e.stopPropagation(); props.onToggleCollapse(node.id) }}
              >
                +{hiddenCount}
              </button>
            )}
          </div>

          <div className="mtree-actions">
            <button
              type="button"
              className="icon-button"
              title="Adicionar subtópico"
              aria-label="Adicionar subtópico"
              onClick={e => { e.stopPropagation(); props.onAddChild(node.id) }}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className={`icon-button ${node.notePath ? 'linked' : ''}`}
              title={node.notePath ? 'Alterar nota .md vinculada' : 'Vincular nota .md'}
              aria-label="Vincular nota .md"
              onClick={e => { e.stopPropagation(); props.onOpenLinkPicker(node.id) }}
            >
              <Link2 size={14} />
            </button>
            {depth === 1 && (
              <div className="mindmap-color-anchor">
                <button
                  type="button"
                  className="icon-button"
                  title="Cor do ramo"
                  aria-label="Cor do ramo"
                  onClick={e => { e.stopPropagation(); setColorMenuId(v => v === node.id ? null : node.id) }}
                >
                  <Palette size={14} />
                </button>
                {colorMenuId === node.id && (
                  <div className="mindmap-color-popover" role="menu" onClick={e => e.stopPropagation()}>
                    {BRANCH_COLORS.map(option => (
                      <button
                        key={option.id}
                        type="button"
                        className={`mindmap-color-swatch branch-${option.id} ${branchColor === option.id ? 'active' : ''}`}
                        title={option.label}
                        aria-label={option.label}
                        onClick={() => { props.onChangeColor(node.id, option.id); setColorMenuId(null) }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
            {depth > 0 && (
              <button
                type="button"
                className="icon-button danger-hover"
                title="Excluir nó"
                aria-label="Excluir nó"
                onClick={e => { e.stopPropagation(); props.onDelete(node.id) }}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {hasChildren && !node.collapsed && (
          <ul className={`mtree-children ${depth === 0 ? 'mtree-top-list' : ''}`}>
            {node.children.map((child, index) => {
              const nextColor = depth === 0 ? (child.color ?? BRANCH_COLORS[index % BRANCH_COLORS.length].id) : branchColor
              return renderBranch(child, depth + 1, nextColor)
            })}
          </ul>
        )}
      </li>
    )
  }

  return (
    <div className="mtree-scroll" onClick={() => setColorMenuId(null)}>
      <div className="mtree-container">
        <ul className="mtree-list" aria-label="Visão de árvore do mapa mental">
          {renderBranch(root, 0, root.color ?? 'sage')}
        </ul>
        <div className="mtree-hints">
          <span><kbd>Enter</kbd> Novo item</span>
          <span><kbd>Tab</kbd> Recuar</span>
          <span><kbd>Shift Tab</kbd> Avançar nível</span>
          <span><kbd>Backspace</kbd> Remover vazio</span>
        </div>
      </div>
    </div>
  )
}
