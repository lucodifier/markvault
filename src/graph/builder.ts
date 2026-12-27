import { resolveRelative, type VaultDocument } from '../storage/types'
import { parseDocumentLinksAndTags, resolveWikilinkTarget, type FileCandidate } from './parser'
import type {
  BacklinkEntry,
  GraphEdge,
  GraphFilterOptions,
  GraphNode,
  OutgoingLinkEntry,
  VaultGraph,
} from './types'

export function makeNoteNodeId(workspacePath: string, path: string): string {
  return `note:${workspacePath}::${path}`
}

export function makeUnresolvedNodeId(workspacePath: string, target: string): string {
  const norm = target.replaceAll('\\', '/').trim().replace(/\.md$/i, '').toLowerCase()
  return `unresolved:${workspacePath}::${norm}`
}

export function makeTagNodeId(tag: string): string {
  return `tag:${tag.toLowerCase()}`
}

export function noteDisplayLabel(path: string): string {
  const file = path.split('/').pop() ?? path
  return file.replace(/\.map\.md$/i, '').replace(/\.md$/i, '')
}

function topFolder(path: string): string | undefined {
  const idx = path.indexOf('/')
  return idx === -1 ? undefined : path.slice(0, idx)
}

export function buildVaultGraph(documents: VaultDocument[]): VaultGraph {
  const nodeMap = new Map<string, GraphNode>()
  const edgeMap = new Map<string, GraphEdge>()
  const backlinksByNode = new Map<string, BacklinkEntry[]>()
  const outgoingByNode = new Map<string, OutgoingLinkEntry[]>()
  const tagsByNode = new Map<string, string[]>()

  const candidates: FileCandidate[] = documents.map(d => ({
    workspacePath: d.workspacePath,
    path: d.path,
  }))

  // 1. Register every existing note node
  for (const doc of documents) {
    const id = makeNoteNodeId(doc.workspacePath, doc.path)
    nodeMap.set(id, {
      id,
      kind: 'note',
      label: noteDisplayLabel(doc.path),
      path: doc.path,
      workspacePath: doc.workspacePath,
      workspaceName: doc.workspaceName,
      folder: topFolder(doc.path),
      degree: 0,
      inDegree: 0,
      outDegree: 0,
    })
  }

  // Lookup by lowercase path per workspace for exact markdown relative link resolution
  const docLookup = new Map<string, VaultDocument>()
  for (const doc of documents) {
    docLookup.set(`${doc.workspacePath}::${doc.path.toLowerCase()}`, doc)
  }

  // 2. Parse each document for links and tags
  for (const doc of documents) {
    const sourceId = makeNoteNodeId(doc.workspacePath, doc.path)
    const parsed = parseDocumentLinksAndTags(doc.content)
    tagsByNode.set(sourceId, parsed.tags)

    const outgoing: OutgoingLinkEntry[] = []
    const seenOutgoingTargets = new Set<string>()

    for (const link of parsed.links) {
      let targetNodeId: string | null = null
      let targetLabel = link.target.replace(/\.md$/i, '')
      let targetKind: 'note' | 'unresolved' = 'unresolved'
      let targetPath: string | undefined
      let targetWorkspacePath: string | undefined

      if (link.kind === 'markdown') {
        const resolved = resolveRelative(doc.path, link.target)
        if (resolved) {
          const hit = docLookup.get(`${doc.workspacePath}::${resolved.toLowerCase()}`)
          if (hit) {
            targetNodeId = makeNoteNodeId(hit.workspacePath, hit.path)
            targetLabel = noteDisplayLabel(hit.path)
            targetKind = 'note'
            targetPath = hit.path
            targetWorkspacePath = hit.workspacePath
          } else {
            targetNodeId = makeUnresolvedNodeId(doc.workspacePath, resolved)
            targetLabel = noteDisplayLabel(resolved)
            targetPath = resolved
            targetWorkspacePath = doc.workspacePath
          }
        }
      } else {
        const hit = resolveWikilinkTarget(link.target, doc.path, doc.workspacePath, candidates)
        if (hit) {
          targetNodeId = makeNoteNodeId(hit.workspacePath, hit.path)
          targetLabel = noteDisplayLabel(hit.path)
          targetKind = 'note'
          targetPath = hit.path
          targetWorkspacePath = hit.workspacePath
        } else {
          targetNodeId = makeUnresolvedNodeId(doc.workspacePath, link.target)
          targetLabel = link.target.split('/').pop()?.replace(/\.md$/i, '') ?? link.target
          targetPath = link.target.endsWith('.md') ? link.target : `${link.target}.md`
          targetWorkspacePath = doc.workspacePath
        }
      }

      if (!targetNodeId || targetNodeId === sourceId) continue

      if (targetKind === 'unresolved' && !nodeMap.has(targetNodeId)) {
        nodeMap.set(targetNodeId, {
          id: targetNodeId,
          kind: 'unresolved',
          label: targetLabel,
          path: targetPath,
          workspacePath: doc.workspacePath,
          workspaceName: doc.workspaceName,
          degree: 0,
          inDegree: 0,
          outDegree: 0,
        })
      }

      const edgeId = `link:${sourceId}->${targetNodeId}`
      if (!edgeMap.has(edgeId)) {
        edgeMap.set(edgeId, { id: edgeId, source: sourceId, target: targetNodeId, kind: 'link' })
      }

      if (!seenOutgoingTargets.has(targetNodeId)) {
        seenOutgoingTargets.add(targetNodeId)
        outgoing.push({
          targetId: targetNodeId,
          label: targetLabel,
          kind: targetKind,
          path: targetPath,
          workspacePath: targetWorkspacePath,
          line: link.line,
        })
      }

      const backlinks = backlinksByNode.get(targetNodeId) ?? []
      backlinks.push({
        sourceId,
        sourcePath: doc.path,
        sourceWorkspacePath: doc.workspacePath,
        sourceName: noteDisplayLabel(doc.path),
        line: link.line,
        snippet: link.snippet,
      })
      backlinksByNode.set(targetNodeId, backlinks)
    }

    outgoingByNode.set(sourceId, outgoing)

    // 3. Tag nodes & edges
    for (const tag of parsed.tags) {
      const tagId = makeTagNodeId(tag)
      if (!nodeMap.has(tagId)) {
        nodeMap.set(tagId, {
          id: tagId,
          kind: 'tag',
          label: `#${tag}`,
          degree: 0,
          inDegree: 0,
          outDegree: 0,
        })
      }
      const edgeId = `tag:${sourceId}->${tagId}`
      if (!edgeMap.has(edgeId)) {
        edgeMap.set(edgeId, { id: edgeId, source: sourceId, target: tagId, kind: 'tag' })
      }
    }
  }

  // 4. Compute degrees
  const edges = Array.from(edgeMap.values())
  for (const edge of edges) {
    const src = nodeMap.get(edge.source)
    const dst = nodeMap.get(edge.target)
    if (src) {
      src.degree += 1
      src.outDegree += 1
    }
    if (dst) {
      dst.degree += 1
      dst.inDegree += 1
    }
  }

  return {
    nodes: Array.from(nodeMap.values()),
    edges,
    nodeMap,
    backlinksByNode,
    outgoingByNode,
    tagsByNode,
  }
}

export function filterVaultGraph(
  graph: VaultGraph,
  options: GraphFilterOptions,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const { query, showTags, showUnresolved, showOrphans, workspacePath } = options
  const q = query.trim().toLowerCase()

  const allowedNodeIds = new Set<string>()
  for (const node of graph.nodes) {
    if (node.kind === 'tag' && !showTags) continue
    if (node.kind === 'unresolved' && !showUnresolved) continue
    if (workspacePath && node.kind !== 'tag' && node.workspacePath !== workspacePath) continue
    allowedNodeIds.add(node.id)
  }

  // Keep edges whose endpoints are both allowed
  let edges = graph.edges.filter(e => allowedNodeIds.has(e.source) && allowedNodeIds.has(e.target))

  // Drop tag nodes that have no remaining edges (e.g. when filtering to a single workspace)
  const connectedIds = new Set<string>()
  for (const e of edges) {
    connectedIds.add(e.source)
    connectedIds.add(e.target)
  }

  let nodes = graph.nodes.filter(n => {
    if (!allowedNodeIds.has(n.id)) return false
    if (n.kind === 'tag' && !connectedIds.has(n.id)) return false
    if (!showOrphans && n.kind === 'note' && !connectedIds.has(n.id)) return false
    return true
  })

  if (q) {
    const matchedIds = new Set<string>()
    for (const n of nodes) {
      const hay = `${n.label} ${n.path ?? ''} ${n.folder ?? ''}`.toLowerCase()
      if (hay.includes(q)) matchedIds.add(n.id)
    }
    // Include 1-hop neighbors of matched nodes so search results show their context
    const expandedIds = new Set<string>(matchedIds)
    for (const e of edges) {
      if (matchedIds.has(e.source)) expandedIds.add(e.target)
      if (matchedIds.has(e.target)) expandedIds.add(e.source)
    }
    nodes = nodes.filter(n => expandedIds.has(n.id))
    edges = edges.filter(e => expandedIds.has(e.source) && expandedIds.has(e.target))
  }

  return { nodes, edges }
}

export function extractLocalSubgraph(
  graph: VaultGraph,
  centerNodeId: string,
  depth: 1 | 2,
  includeTags: boolean,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  if (!graph.nodeMap.has(centerNodeId)) return { nodes: [], edges: [] }

  const eligibleEdges = includeTags ? graph.edges : graph.edges.filter(e => e.kind !== 'tag')
  const adj = new Map<string, string[]>()
  for (const e of eligibleEdges) {
    const a = adj.get(e.source) ?? []
    a.push(e.target)
    adj.set(e.source, a)
    const b = adj.get(e.target) ?? []
    b.push(e.source)
    adj.set(e.target, b)
  }

  const visited = new Set<string>([centerNodeId])
  let frontier = [centerNodeId]

  for (let hop = 0; hop < depth; hop++) {
    const next: string[] = []
    for (const id of frontier) {
      for (const neighbor of adj.get(id) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor)
          next.push(neighbor)
        }
      }
    }
    frontier = next
    if (!frontier.length) break
  }

  const nodes = Array.from(visited)
    .map(id => graph.nodeMap.get(id))
    .filter((n): n is GraphNode => Boolean(n))
  const edges = eligibleEdges.filter(e => visited.has(e.source) && visited.has(e.target))

  return { nodes, edges }
}
