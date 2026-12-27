export type GraphNodeKind = 'note' | 'unresolved' | 'tag'
export type GraphEdgeKind = 'link' | 'tag'

export interface GraphNode {
  id: string
  kind: GraphNodeKind
  label: string
  path?: string
  workspacePath?: string
  workspaceName?: string
  folder?: string
  degree: number
  inDegree: number
  outDegree: number
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  kind: GraphEdgeKind
}

export interface BacklinkEntry {
  sourceId: string
  sourcePath: string
  sourceWorkspacePath: string
  sourceName: string
  line: number
  snippet: string
}

export interface OutgoingLinkEntry {
  targetId: string
  label: string
  kind: 'note' | 'unresolved'
  path?: string
  workspacePath?: string
  line: number
}

export interface VaultGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  nodeMap: Map<string, GraphNode>
  backlinksByNode: Map<string, BacklinkEntry[]>
  outgoingByNode: Map<string, OutgoingLinkEntry[]>
  tagsByNode: Map<string, string[]>
}

export interface ParsedLink {
  kind: 'wikilink' | 'markdown'
  target: string
  alias?: string
  heading?: string
  line: number
  snippet: string
}

export interface ParsedDocumentLinks {
  links: ParsedLink[]
  tags: string[]
}

export interface GraphFilterOptions {
  query: string
  showTags: boolean
  showUnresolved: boolean
  showOrphans: boolean
  workspacePath?: string
}
