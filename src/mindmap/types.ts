export type BranchColor = 'sage' | 'sky' | 'amber' | 'rose' | 'violet' | 'teal'

export type MindMapLayoutMode = 'bilateral' | 'right'

export type MindMapViewMode = 'map' | 'tree' | 'markdown'

export interface MindMapNode {
  id: string
  text: string
  notePath?: string
  color?: BranchColor
  collapsed?: boolean
  children: MindMapNode[]
}

export interface MindMapDocument {
  layout: MindMapLayoutMode
  root: MindMapNode
}

export interface BranchColorOption {
  id: BranchColor
  label: string
}

export const BRANCH_COLORS: readonly BranchColorOption[] = [
  { id: 'sage', label: 'Sálvia' },
  { id: 'sky', label: 'Celeste' },
  { id: 'amber', label: 'Âmbar' },
  { id: 'rose', label: 'Rosa' },
  { id: 'violet', label: 'Violeta' },
  { id: 'teal', label: 'Turquesa' },
] as const

export function isBranchColor(value: string | undefined): value is BranchColor {
  return value === 'sage' || value === 'sky' || value === 'amber' || value === 'rose' || value === 'violet' || value === 'teal'
}

export function nextAutoBranchColor(index: number): BranchColor {
  return BRANCH_COLORS[index % BRANCH_COLORS.length].id
}
