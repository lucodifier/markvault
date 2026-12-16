import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { ExternalLink, FileText, Link2, Maximize2, Minus, Palette, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { computeMindMapLayout, type PositionedNode } from '../../mindmap/layout'
import { splitTextWithLinks } from '../../mindmap/links'
import { BRANCH_COLORS, type BranchColor, type MindMapDocument } from '../../mindmap/types'
import { findNodeLocation } from '../../mindmap/treeOps'
import { storage } from '../../storage/LocalFilesystemProvider'
import { useWorkspace } from '../../stores/workspaceStore'

interface Props {
  doc: MindMapDocument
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
  onToggleCollapse(id: string): void
  onChangeColor(id: string, color: BranchColor): void
  onMove(sourceId: string, targetId: string, placement: 'child' | 'before' | 'after'): void
  onOpenLinkPicker(id: string): void
  onOpenLinkedNote(id: string): void
}

const MIN_ZOOM = 0.35
const MAX_ZOOM = 2.2

function noteLabel(notePath: string): string {
  const file = notePath.split('/').pop() ?? notePath
  return file.replace(/\.map\.md$/i, '').replace(/\.md$/i, '')
}

function openExternalUrl(url: string) {
  void storage.openExternal(url).catch(e => useWorkspace.setState({ error: String(e) }))
}

export function MindMapCanvas(props: Props) {
  const { doc, selectedId, editingId } = props
  const viewportRef = useRef<HTMLDivElement>(null)
  const editInputRef = useRef<HTMLInputElement>(null)
  const didInitialFit = useRef(false)

  const layout = useMemo(() => computeMindMapLayout(doc), [doc])
  const nodeMap = useMemo(() => new Map(layout.nodes.map(n => [n.id, n])), [layout.nodes])

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [panning, setPanning] = useState(false)
  const panStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 })

  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; placement: 'child' | 'before' | 'after' } | null>(null)
  const [colorMenuOpen, setColorMenuOpen] = useState(false)

  const fitToView = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const padding = 88
    const scaleX = (rect.width - padding * 2) / Math.max(1, layout.bounds.width)
    const scaleY = (rect.height - padding * 2) / Math.max(1, layout.bounds.height)
    const nextZoom = Math.max(MIN_ZOOM, Math.min(1.05, Math.min(scaleX, scaleY)))
    const centerX = layout.bounds.minX + layout.bounds.width / 2
    const centerY = layout.bounds.minY + layout.bounds.height / 2
    setZoom(nextZoom)
    setPan({
      x: rect.width / 2 - centerX * nextZoom,
      y: rect.height / 2 - centerY * nextZoom,
    })
  }, [layout.bounds])

  useEffect(() => {
    if (didInitialFit.current) return
    didInitialFit.current = true
    const raf = requestAnimationFrame(() => fitToView())
    return () => cancelAnimationFrame(raf)
  }, [fitToView])

  useEffect(() => {
    if (!editingId) return
    const input = editInputRef.current
    if (input) {
      input.focus()
      input.select()
    }
  }, [editingId])

  useEffect(() => {
    setColorMenuOpen(false)
  }, [selectedId])

  const zoomAroundCenter = (factor: number) => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.width / 2
    const cy = rect.height / 2
    setZoom(prev => {
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev * factor).toFixed(3))))
      const ratio = next / prev
      setPan(p => ({ x: cx - (cx - p.x) * ratio, y: cy - (cy - p.y) * ratio }))
      return next
    })
  }

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      const rect = event.currentTarget.getBoundingClientRect()
      const mx = event.clientX - rect.left
      const my = event.clientY - rect.top
      const factor = event.deltaY < 0 ? 1.1 : 0.9
      setZoom(prev => {
        const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((prev * factor).toFixed(3))))
        const ratio = next / prev
        setPan(p => ({ x: mx - (mx - p.x) * ratio, y: my - (my - p.y) * ratio }))
        return next
      })
    } else {
      setPan(p => ({ x: p.x - event.deltaX, y: p.y - event.deltaY }))
    }
  }

  const handleBackgroundPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.button !== 1) return
    if ((event.target as HTMLElement).closest('.mnode, .mcanvas-controls, .mnode-toolbar')) return
    setColorMenuOpen(false)
    props.onStopEdit()
    setPanning(true)
    panStart.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handleBackgroundPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!panning) return
    setPan({
      x: panStart.current.panX + (event.clientX - panStart.current.x),
      y: panStart.current.panY + (event.clientY - panStart.current.y),
    })
  }

  const handleBackgroundPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!panning) return
    setPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handleCanvasKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (editingId) return
    const selected = nodeMap.get(selectedId)
    if (!selected) return

    if (event.key === 'Tab') {
      event.preventDefault()
      props.onAddChild(selected.id)
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (selected.depth === 0) props.onAddChild(selected.id)
      else props.onAddSibling(selected.id)
      return
    }
    if (event.key === 'F2') {
      event.preventDefault()
      props.onStartEdit(selected.id)
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selected.depth > 0) {
        event.preventDefault()
        props.onDelete(selected.id)
      }
      return
    }
    if (event.key === ' ') {
      if (selected.node.children.length > 0) {
        event.preventDefault()
        props.onToggleCollapse(selected.id)
      }
      return
    }

    const loc = findNodeLocation(doc.root, selected.id)
    if (!loc) return

    if (event.key === 'ArrowUp' && loc.parent) {
      event.preventDefault()
      const prev = loc.parent.children[loc.index - 1]
      if (prev && nodeMap.has(prev.id)) props.onSelect(prev.id)
      return
    }
    if (event.key === 'ArrowDown' && loc.parent) {
      event.preventDefault()
      const next = loc.parent.children[loc.index + 1]
      if (next && nodeMap.has(next.id)) props.onSelect(next.id)
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      if (selected.side === 'left' && loc.parent) {
        props.onSelect(loc.parent.id)
      } else if (!selected.node.collapsed) {
        const rightChild = selected.node.children.find(c => nodeMap.get(c.id)?.side === 'right') ?? selected.node.children[0]
        if (rightChild && nodeMap.has(rightChild.id)) props.onSelect(rightChild.id)
      }
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      if (selected.side === 'right' && loc.parent) {
        props.onSelect(loc.parent.id)
      } else if (!selected.node.collapsed) {
        const leftChild = selected.node.children.find(c => nodeMap.get(c.id)?.side === 'left') ?? selected.node.children[0]
        if (leftChild && nodeMap.has(leftChild.id)) props.onSelect(leftChild.id)
      }
    }
  }

  const computeDropPlacement = (event: DragEvent<HTMLDivElement>, pos: PositionedNode): 'child' | 'before' | 'after' => {
    if (pos.depth === 0) return 'child'
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientY - rect.top) / Math.max(1, rect.height)
    if (ratio < 0.24) return 'before'
    if (ratio > 0.76) return 'after'
    return 'child'
  }

  const selectedPos = nodeMap.get(selectedId)

  return (
    <div
      ref={viewportRef}
      className={`mcanvas-viewport ${panning ? 'panning' : ''}`}
      tabIndex={0}
      aria-label="Canvas do mapa mental"
      onWheel={handleWheel}
      onPointerDown={handleBackgroundPointerDown}
      onPointerMove={handleBackgroundPointerMove}
      onPointerUp={handleBackgroundPointerUp}
      onKeyDown={handleCanvasKeyDown}
    >
      <div
        className="mcanvas-world"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      >
        <svg className="mcanvas-edges" overflow="visible" width="1" height="1" aria-hidden="true">
          {layout.edges.map(edge => (
            <path
              key={edge.id}
              d={edge.path}
              className={`medge branch-${edge.color}`}
              fill="none"
            />
          ))}
        </svg>

        {layout.nodes.map(pos => {
          const isSelected = pos.id === selectedId
          const isEditing = pos.id === editingId
          const resolvedNote = pos.node.notePath ? props.resolveNote(pos.node.notePath) : null
          const noteMissing = !!pos.node.notePath && (!resolvedNote || !props.existingNotes.has(resolvedNote))
          const isDrop = dropTarget?.id === pos.id ? dropTarget.placement : null
          const hasChildren = pos.node.children.length > 0

          return (
            <div
              key={pos.id}
              className={[
                'mnode',
                pos.depth === 0 ? 'mnode-root' : pos.depth === 1 ? 'mnode-branch' : 'mnode-leaf',
                `branch-${pos.branchColor}`,
                isSelected ? 'selected' : '',
                isEditing ? 'editing' : '',
                isDrop ? `drop-${isDrop}` : '',
              ].filter(Boolean).join(' ')}
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                width: `${pos.width}px`,
                minHeight: `${pos.height}px`,
              }}
              draggable={pos.depth > 0 && !isEditing}
              onDragStart={event => {
                if (pos.depth === 0 || isEditing) return
                setDraggedId(pos.id)
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', pos.id)
              }}
              onDragEnd={() => {
                setDraggedId(null)
                setDropTarget(null)
              }}
              onDragOver={event => {
                if (!draggedId || draggedId === pos.id) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                setDropTarget({ id: pos.id, placement: computeDropPlacement(event, pos) })
              }}
              onDragLeave={() => {
                if (dropTarget?.id === pos.id) setDropTarget(null)
              }}
              onDrop={event => {
                event.preventDefault()
                event.stopPropagation()
                if (draggedId && draggedId !== pos.id) {
                  props.onMove(draggedId, pos.id, computeDropPlacement(event, pos))
                }
                setDraggedId(null)
                setDropTarget(null)
              }}
              onClick={e => {
                e.stopPropagation()
                props.onSelect(pos.id)
                if (!isEditing) viewportRef.current?.focus()
              }}
              onDoubleClick={e => {
                e.stopPropagation()
                props.onSelect(pos.id)
                props.onStartEdit(pos.id)
              }}
            >
              {isEditing ? (
                <input
                  ref={editInputRef}
                  className="mnode-input"
                  value={pos.node.text}
                  placeholder="Escreva uma ideia…"
                  onChange={e => props.onChangeText(pos.id, e.target.value)}
                  onBlur={() => props.onStopEdit()}
                  onKeyDown={e => {
                    e.stopPropagation()
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      props.onStopEdit()
                      viewportRef.current?.focus()
                    } else if (e.key === 'Tab') {
                      e.preventDefault()
                      props.onAddChild(pos.id)
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      props.onStopEdit()
                      viewportRef.current?.focus()
                    }
                  }}
                />
              ) : (
                <div className="mnode-label">
                  {pos.node.text.trim() ? splitTextWithLinks(pos.node.text).map((segment, idx) => (
                    segment.type === 'link' ? (
                      <a
                        key={`${idx}:${segment.url}`}
                        href={segment.url}
                        className="mnode-external-link"
                        title={`Abrir no navegador: ${segment.url}`}
                        onClick={e => {
                          e.preventDefault()
                          e.stopPropagation()
                          openExternalUrl(segment.url)
                        }}
                        onDoubleClick={e => e.stopPropagation()}
                        onPointerDown={e => e.stopPropagation()}
                      >
                        <span>{segment.label}</span>
                        <ExternalLink size={11} />
                      </a>
                    ) : (
                      <span key={idx}>{segment.value}</span>
                    )
                  )) : <span className="mnode-placeholder">Sem título</span>}
                </div>
              )}

              {pos.node.notePath && (
                <button
                  type="button"
                  className={`mindmap-note-chip ${noteMissing ? 'missing' : ''}`}
                  title={noteMissing ? `Arquivo não encontrado: ${pos.node.notePath}` : `Abrir nota: ${pos.node.notePath}`}
                  onClick={e => { e.stopPropagation(); props.onOpenLinkedNote(pos.id) }}
                >
                  <FileText size={11} />
                  <span>{noteLabel(pos.node.notePath)}</span>
                </button>
              )}

              <button
                type="button"
                className={`mnode-quick-add ${pos.side === 'left' ? 'left' : 'right'}`}
                title="Adicionar filho (Tab)"
                aria-label="Adicionar filho"
                onClick={e => { e.stopPropagation(); props.onAddChild(pos.id) }}
              >
                <Plus size={12} />
              </button>

              {hasChildren && (
                <button
                  type="button"
                  className={`mnode-collapse-pill ${pos.side === 'left' ? 'left' : 'right'} ${pos.node.collapsed ? 'collapsed' : ''}`}
                  title={pos.node.collapsed ? `Expandir (${pos.hiddenChildrenCount} itens)` : 'Colapsar ramo'}
                  aria-label={pos.node.collapsed ? 'Expandir ramo' : 'Colapsar ramo'}
                  onClick={e => { e.stopPropagation(); props.onToggleCollapse(pos.id) }}
                >
                  {pos.node.collapsed ? `+${pos.hiddenChildrenCount}` : '−'}
                </button>
              )}
            </div>
          )
        })}

        {selectedPos && !editingId && (
          <div
            className="mnode-toolbar"
            style={{
              left: `${selectedPos.x + selectedPos.width / 2}px`,
              top: `${selectedPos.y - 10}px`,
            }}
            onClick={e => e.stopPropagation()}
          >
            <button type="button" title="Adicionar filho (Tab)" aria-label="Adicionar filho" onClick={() => props.onAddChild(selectedPos.id)}>
              <Plus size={14} />
            </button>
            <button
              type="button"
              className={selectedPos.node.notePath ? 'active' : ''}
              title={selectedPos.node.notePath ? 'Alterar nota .md vinculada' : 'Vincular nota .md'}
              aria-label="Vincular nota .md"
              onClick={() => props.onOpenLinkPicker(selectedPos.id)}
            >
              <Link2 size={14} />
            </button>
            {selectedPos.depth === 1 && (
              <div className="mindmap-color-anchor">
                <button type="button" title="Cor do ramo" aria-label="Cor do ramo" onClick={() => setColorMenuOpen(v => !v)}>
                  <Palette size={14} />
                </button>
                {colorMenuOpen && (
                  <div className="mindmap-color-popover" role="menu">
                    {BRANCH_COLORS.map(option => (
                      <button
                        key={option.id}
                        type="button"
                        className={`mindmap-color-swatch branch-${option.id} ${selectedPos.branchColor === option.id ? 'active' : ''}`}
                        title={option.label}
                        aria-label={option.label}
                        onClick={() => { props.onChangeColor(selectedPos.id, option.id); setColorMenuOpen(false) }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
            {selectedPos.depth > 0 && (
              <button type="button" className="danger-hover" title="Excluir nó (Del)" aria-label="Excluir nó" onClick={() => props.onDelete(selectedPos.id)}>
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mcanvas-hints">
        <span><kbd>Tab</kbd> Filho</span>
        <span><kbd>Enter</kbd> Irmão</span>
        <span><kbd>Duplo clique</kbd> Editar</span>
        <span><kbd>Ctrl Scroll</kbd> Zoom</span>
      </div>

      <div className="mcanvas-controls" role="toolbar" aria-label="Controles de zoom">
        <button type="button" className="icon-button" title="Diminuir zoom" aria-label="Diminuir zoom" onClick={() => zoomAroundCenter(0.85)}>
          <Minus size={14} />
        </button>
        <span className="mcanvas-zoom-label">{Math.round(zoom * 100)}%</span>
        <button type="button" className="icon-button" title="Aumentar zoom" aria-label="Aumentar zoom" onClick={() => zoomAroundCenter(1.18)}>
          <Plus size={14} />
        </button>
        <button type="button" className="icon-button" title="Ajustar à tela" aria-label="Ajustar à tela" onClick={fitToView}>
          <Maximize2 size={14} />
        </button>
        <button type="button" className="icon-button" title="Zoom 100%" aria-label="Zoom 100%" onClick={() => setZoom(1)}>
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  )
}
