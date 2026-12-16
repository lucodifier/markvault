import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, GitBranch, Redo2, Undo2 } from 'lucide-react'
import { flattenFiles } from '../../search'
import { resolveRelative } from '../../storage/types'
import { useWorkspace } from '../../stores/workspaceStore'
import { parseMindMap, serializeMindMap } from '../../mindmap/parser'
import {
  addChild,
  addSibling,
  deleteNode,
  findNode,
  indentNode,
  moveNode,
  outdentNode,
  toggleCollapse,
  updateNode,
} from '../../mindmap/treeOps'
import type { BranchColor, MindMapDocument, MindMapLayoutMode, MindMapViewMode } from '../../mindmap/types'
import { MarkdownEditor } from '../MarkdownEditor'
import { LinkNoteDialog } from './LinkNoteDialog'
import { MindMapCanvas } from './MindMapCanvas'
import { MindMapTreeView } from './MindMapTreeView'
import { NotePreviewDrawer } from './NotePreviewDrawer'

interface Props {
  workspacePath: string
  path: string
  content: string
  viewMode: MindMapViewMode
  disabled: boolean
  onChangeContent(next: string): void
}

const MAX_HISTORY = 80

export function MindMapWorkspace({ workspacePath, path, content, viewMode, disabled, onChangeContent }: Props) {
  const files = useWorkspace(s => s.filesByWorkspace[workspacePath] ?? [])
  const fallbackTitle = useMemo(() => path.split('/').pop() ?? 'Mapa Mental', [path])

  const [doc, setDoc] = useState<MindMapDocument>(() => parseMindMap(content, fallbackTitle))
  const lastEmittedRef = useRef<string>(content)

  const [past, setPast] = useState<MindMapDocument[]>([])
  const [future, setFuture] = useState<MindMapDocument[]>([])
  const [selectedId, setSelectedId] = useState<string>(() => doc.root.id)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [linkPickerNodeId, setLinkPickerNodeId] = useState<string | null>(null)
  const [drawerNodeId, setDrawerNodeId] = useState<string | null>(null)

  // Sync external updates (e.g. raw Markdown edits, reload from disk, or switching files).
  useEffect(() => {
    if (content === lastEmittedRef.current) return
    lastEmittedRef.current = content
    const parsed = parseMindMap(content, fallbackTitle)
    setDoc(parsed)
    setSelectedId(prev => (findNode(parsed.root, prev) ? prev : parsed.root.id))
    setEditingId(null)
  }, [content, fallbackTitle])

  const existingNotes = useMemo(() => new Set(flattenFiles(files).map(entry => entry.path)), [files])

  const resolveNote = useCallback((notePath: string) => resolveRelative(path, notePath), [path])

  const commit = useCallback((nextDoc: MindMapDocument, recordHistory = true) => {
    setDoc(prev => {
      if (recordHistory) {
        setPast(stack => [...stack.slice(-(MAX_HISTORY - 1)), prev])
        setFuture([])
      }
      return nextDoc
    })
    const serialized = serializeMindMap(nextDoc)
    lastEmittedRef.current = serialized
    onChangeContent(serialized)
  }, [onChangeContent])

  const undo = useCallback(() => {
    if (!past.length) return
    const previous = past[past.length - 1]
    setPast(stack => stack.slice(0, -1))
    setFuture(stack => [doc, ...stack.slice(0, MAX_HISTORY - 1)])
    setDoc(previous)
    setSelectedId(prev => (findNode(previous.root, prev) ? prev : previous.root.id))
    const serialized = serializeMindMap(previous)
    lastEmittedRef.current = serialized
    onChangeContent(serialized)
  }, [past, doc, onChangeContent])

  const redo = useCallback(() => {
    if (!future.length) return
    const next = future[0]
    setFuture(stack => stack.slice(1))
    setPast(stack => [...stack.slice(-(MAX_HISTORY - 1)), doc])
    setDoc(next)
    setSelectedId(prev => (findNode(next.root, prev) ? prev : next.root.id))
    const serialized = serializeMindMap(next)
    lastEmittedRef.current = serialized
    onChangeContent(serialized)
  }, [future, doc, onChangeContent])

  useEffect(() => {
    if (viewMode === 'markdown') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      if (key === 'z' && !event.shiftKey) {
        if (editingId) return
        event.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        if (editingId) return
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [viewMode, editingId, undo, redo])

  const handleLayoutChange = (layout: MindMapLayoutMode) => {
    if (doc.layout === layout) return
    commit({ ...doc, layout })
  }

  const handleChangeText = (id: string, text: string) => {
    const nextRoot = updateNode(doc.root, id, { text })
    commit({ ...doc, root: nextRoot }, false)
  }

  const handleAddChild = (parentId: string) => {
    const { root: nextRoot, createdId } = addChild(doc.root, parentId)
    commit({ ...doc, root: nextRoot })
    setSelectedId(createdId)
    setEditingId(createdId)
  }

  const handleAddSibling = (targetId: string) => {
    const { root: nextRoot, createdId } = addSibling(doc.root, targetId, 'after')
    commit({ ...doc, root: nextRoot })
    setSelectedId(createdId)
    setEditingId(createdId)
  }

  const handleDelete = (id: string) => {
    const { root: nextRoot, nextFocusId } = deleteNode(doc.root, id)
    if (nextRoot === doc.root) return
    commit({ ...doc, root: nextRoot })
    setSelectedId(nextFocusId)
    if (editingId === id) setEditingId(null)
    if (drawerNodeId === id) setDrawerNodeId(null)
  }

  const handleIndent = (id: string) => {
    const nextRoot = indentNode(doc.root, id)
    if (nextRoot !== doc.root) commit({ ...doc, root: nextRoot })
  }

  const handleOutdent = (id: string) => {
    const nextRoot = outdentNode(doc.root, id)
    if (nextRoot !== doc.root) commit({ ...doc, root: nextRoot })
  }

  const handleToggleCollapse = (id: string) => {
    const nextRoot = toggleCollapse(doc.root, id)
    if (nextRoot !== doc.root) commit({ ...doc, root: nextRoot })
  }

  const handleChangeColor = (id: string, color: BranchColor) => {
    commit({ ...doc, root: updateNode(doc.root, id, { color }) })
  }

  const handleMove = (sourceId: string, targetId: string, placement: 'child' | 'before' | 'after') => {
    const nextRoot = moveNode(doc.root, sourceId, targetId, placement)
    if (nextRoot !== doc.root) commit({ ...doc, root: nextRoot })
  }

  const linkPickerNode = linkPickerNodeId ? findNode(doc.root, linkPickerNodeId) : null
  const drawerNode = drawerNodeId ? findNode(doc.root, drawerNodeId) : null

  return (
    <div className="mindmap-workspace">
      {viewMode !== 'markdown' && (
        <div className="mindmap-subbar">
          <div className="mindmap-subbar-group">
            <button type="button" className="icon-button" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" disabled={!past.length || disabled} onClick={undo}>
              <Undo2 size={15} />
            </button>
            <button type="button" className="icon-button" title="Refazer (Ctrl+Y)" aria-label="Refazer" disabled={!future.length || disabled} onClick={redo}>
              <Redo2 size={15} />
            </button>
          </div>

          {viewMode === 'map' && (
            <div className="mindmap-layout-switch" role="group" aria-label="Estilo do layout">
              <button
                type="button"
                className={doc.layout === 'bilateral' ? 'active' : ''}
                title="Layout bilateral (estilo Whimsical)"
                onClick={() => handleLayoutChange('bilateral')}
              >
                <GitBranch size={13} />
                <span>Bilateral</span>
              </button>
              <button
                type="button"
                className={doc.layout === 'right' ? 'active' : ''}
                title="Layout da esquerda para a direita"
                onClick={() => handleLayoutChange('right')}
              >
                <ArrowRight size={13} />
                <span>Direita</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`mindmap-body ${drawerNode?.notePath ? 'with-drawer' : ''}`}>
        {viewMode === 'map' && (
          <MindMapCanvas
            doc={doc}
            selectedId={selectedId}
            editingId={editingId}
            existingNotes={existingNotes}
            resolveNote={resolveNote}
            onSelect={setSelectedId}
            onStartEdit={setEditingId}
            onStopEdit={() => setEditingId(null)}
            onChangeText={handleChangeText}
            onAddChild={handleAddChild}
            onAddSibling={handleAddSibling}
            onDelete={handleDelete}
            onToggleCollapse={handleToggleCollapse}
            onChangeColor={handleChangeColor}
            onMove={handleMove}
            onOpenLinkPicker={id => setLinkPickerNodeId(id)}
            onOpenLinkedNote={id => setDrawerNodeId(id)}
          />
        )}

        {viewMode === 'tree' && (
          <MindMapTreeView
            root={doc.root}
            selectedId={selectedId}
            editingId={editingId}
            existingNotes={existingNotes}
            resolveNote={resolveNote}
            onSelect={setSelectedId}
            onStartEdit={setEditingId}
            onStopEdit={() => setEditingId(null)}
            onChangeText={handleChangeText}
            onAddChild={handleAddChild}
            onAddSibling={handleAddSibling}
            onDelete={handleDelete}
            onIndent={handleIndent}
            onOutdent={handleOutdent}
            onToggleCollapse={handleToggleCollapse}
            onChangeColor={handleChangeColor}
            onMove={handleMove}
            onOpenLinkPicker={id => setLinkPickerNodeId(id)}
            onOpenLinkedNote={id => setDrawerNodeId(id)}
          />
        )}

        {viewMode === 'markdown' && (
          <section className="source-pane mindmap-source-pane">
            <div className="pane-label">MARKDOWN<span>.map.md</span></div>
            <MarkdownEditor key={`${workspacePath}:${path}`} value={content} onChange={onChangeContent} disabled={disabled} />
          </section>
        )}

        {drawerNode?.notePath && viewMode !== 'markdown' && (
          <NotePreviewDrawer
            mapPath={path}
            workspacePath={workspacePath}
            notePath={drawerNode.notePath}
            nodeText={drawerNode.text}
            onRelink={() => setLinkPickerNodeId(drawerNode.id)}
            onClose={() => setDrawerNodeId(null)}
          />
        )}
      </div>

      {linkPickerNode && (
        <LinkNoteDialog
          mapPath={path}
          workspacePath={workspacePath}
          nodeText={linkPickerNode.text}
          currentNotePath={linkPickerNode.notePath}
          onSelect={(rel, suggestedText) => {
            commit({
              ...doc,
              root: updateNode(doc.root, linkPickerNode.id, {
                notePath: rel,
                ...(suggestedText ? { text: suggestedText } : {}),
              }),
            })
          }}
          onUnlink={() => {
            commit({
              ...doc,
              root: updateNode(doc.root, linkPickerNode.id, { notePath: undefined }),
            })
            if (drawerNodeId === linkPickerNode.id) setDrawerNodeId(null)
          }}
          onClose={() => setLinkPickerNodeId(null)}
        />
      )}
    </div>
  )
}
