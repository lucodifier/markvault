import { useCallback, useEffect, useMemo, useState } from 'react'
import { storage } from '../storage/LocalFilesystemProvider'
import { isMarkdown, type VaultDocument } from '../storage/types'
import { useWorkspace } from '../stores/workspaceStore'
import { buildVaultGraph } from '../graph/builder'
import type { VaultGraph } from '../graph/types'

export interface UseVaultGraphResult {
  graph: VaultGraph
  loading: boolean
  error: string | null
  reload(): void
}

export function useVaultGraph(enabled: boolean): UseVaultGraphResult {
  const workspaces = useWorkspace(s => s.workspaces)
  const filesByWorkspace = useWorkspace(s => s.filesByWorkspace)
  const activeDoc = useWorkspace(s => s.document)

  const [diskDocs, setDiskDocs] = useState<VaultDocument[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  const reload = useCallback(() => setVersion(v => v + 1), [])

  useEffect(() => {
    if (!enabled) return
    if (!workspaces.length) {
      setDiskDocs([])
      setError(null)
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    storage.readVaultDocuments()
      .then(docs => {
        if (!alive) return
        setDiskDocs(docs)
        setLoading(false)
      })
      .catch(err => {
        if (!alive) return
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      })
    return () => { alive = false }
  }, [enabled, workspaces, filesByWorkspace, version])

  // Overlay the live in-memory buffer of the active document so the graph and
  // backlinks react immediately as the user writes [[wikilinks]] or #tags.
  const mergedDocs = useMemo(() => {
    if (!activeDoc || !isMarkdown(activeDoc.path)) return diskDocs
    let found = false
    const next = diskDocs.map(doc => {
      if (doc.workspacePath === activeDoc.workspacePath && doc.path === activeDoc.path) {
        found = true
        return doc.content === activeDoc.content ? doc : { ...doc, content: activeDoc.content }
      }
      return doc
    })
    if (!found && diskDocs.length > 0) {
      const wsName = workspaces.find(w => w.path === activeDoc.workspacePath)?.name ?? ''
      next.push({
        workspacePath: activeDoc.workspacePath,
        workspaceName: wsName,
        path: activeDoc.path,
        name: activeDoc.path.split('/').pop() ?? activeDoc.path,
        content: activeDoc.content,
      })
    }
    return next
  }, [diskDocs, activeDoc, workspaces])

  const graph = useMemo(() => buildVaultGraph(mergedDocs), [mergedDocs])

  return { graph, loading, error, reload }
}
