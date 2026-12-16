import { countDescendants } from './treeOps'
import { nextAutoBranchColor, type BranchColor, type MindMapDocument, type MindMapNode } from './types'

export type LayoutSide = 'center' | 'left' | 'right'

export interface PositionedNode {
  id: string
  node: MindMapNode
  x: number
  y: number
  width: number
  height: number
  depth: number
  side: LayoutSide
  branchColor: BranchColor
  hiddenChildrenCount: number
}

export interface LayoutEdge {
  id: string
  fromId: string
  toId: string
  path: string
  color: BranchColor
}

export interface LayoutBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export interface LayoutResult {
  nodes: PositionedNode[]
  edges: LayoutEdge[]
  bounds: LayoutBounds
}

const H_GAP = 64
const V_GAP = 16
const BRANCH_GAP = 26

function measureNode(node: MindMapNode, depth: number): { width: number; height: number } {
  const label = node.text.trim() || 'Sem título'
  const charWidth = depth === 0 ? 8.8 : depth === 1 ? 7.8 : 7.3
  const maxWidth = depth === 0 ? 280 : 250
  const minWidth = depth === 0 ? 144 : 108
  const horizontalPadding = depth === 0 ? 44 : 32

  const rawTextWidth = label.length * charWidth
  const chipExtra = node.notePath ? 28 : 0
  const singleLineWidth = Math.min(maxWidth, Math.max(minWidth, Math.ceil(rawTextWidth + horizontalPadding)))
  const innerWidth = Math.max(80, singleLineWidth - horizontalPadding)
  const lines = Math.max(1, Math.min(4, Math.ceil(rawTextWidth / innerWidth)))
  const lineHeight = depth === 0 ? 22 : 19
  const baseVerticalPadding = depth === 0 ? 24 : 16
  const height = lines * lineHeight + baseVerticalPadding + chipExtra

  return { width: singleLineWidth, height }
}

interface SubtreeMetrics {
  node: MindMapNode
  width: number
  height: number
  subtreeHeight: number
  children: SubtreeMetrics[]
}

function measureSubtree(node: MindMapNode, depth: number): SubtreeMetrics {
  const { width, height } = measureNode(node, depth)
  const visibleChildren = node.collapsed ? [] : node.children
  const children = visibleChildren.map(child => measureSubtree(child, depth + 1))

  if (!children.length) {
    return { node, width, height, subtreeHeight: height, children }
  }

  const gap = depth === 0 ? BRANCH_GAP : V_GAP
  const totalChildrenHeight = children.reduce((sum, child) => sum + child.subtreeHeight, 0) + gap * (children.length - 1)
  return {
    node,
    width,
    height,
    subtreeHeight: Math.max(height, totalChildrenHeight),
    children,
  }
}

function bezierPath(from: PositionedNode, to: PositionedNode): string {
  const goingLeft = to.side === 'left'
  const startX = goingLeft ? from.x : from.x + from.width
  const startY = from.y + from.height / 2
  const endX = goingLeft ? to.x + to.width : to.x
  const endY = to.y + to.height / 2
  const delta = Math.max(24, Math.abs(endX - startX) * 0.5)
  const c1x = goingLeft ? startX - delta : startX + delta
  const c2x = goingLeft ? endX + delta : endX - delta
  return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`
}

export function computeMindMapLayout(doc: MindMapDocument): LayoutResult {
  const nodes: PositionedNode[] = []
  const edges: LayoutEdge[] = []

  const rootBox = measureNode(doc.root, 0)
  const rootPos: PositionedNode = {
    id: doc.root.id,
    node: doc.root,
    x: -rootBox.width / 2,
    y: -rootBox.height / 2,
    width: rootBox.width,
    height: rootBox.height,
    depth: 0,
    side: 'center',
    branchColor: doc.root.color ?? 'sage',
    hiddenChildrenCount: doc.root.collapsed ? countDescendants(doc.root) : 0,
  }
  nodes.push(rootPos)

  if (!doc.root.collapsed && doc.root.children.length > 0) {
    const topBranches = doc.root.children.map((child, index) => ({
      metrics: measureSubtree(child, 1),
      color: child.color ?? nextAutoBranchColor(index),
      index,
    }))

    const rightBranches: typeof topBranches = []
    const leftBranches: typeof topBranches = []

    if (doc.layout === 'right') {
      rightBranches.push(...topBranches)
    } else {
      let rightWeight = 0
      let leftWeight = 0
      for (const branch of topBranches) {
        if (rightWeight <= leftWeight) {
          rightBranches.push(branch)
          rightWeight += branch.metrics.subtreeHeight + BRANCH_GAP
        } else {
          leftBranches.push(branch)
          leftWeight += branch.metrics.subtreeHeight + BRANCH_GAP
        }
      }
    }

    const placeSubtree = (
      metrics: SubtreeMetrics,
      parentPos: PositionedNode,
      side: 'left' | 'right',
      depth: number,
      branchColor: BranchColor,
      topY: number,
    ) => {
      const x = side === 'right'
        ? parentPos.x + parentPos.width + H_GAP
        : parentPos.x - H_GAP - metrics.width
      const y = topY + (metrics.subtreeHeight - metrics.height) / 2

      const positioned: PositionedNode = {
        id: metrics.node.id,
        node: metrics.node,
        x,
        y,
        width: metrics.width,
        height: metrics.height,
        depth,
        side,
        branchColor,
        hiddenChildrenCount: metrics.node.collapsed ? countDescendants(metrics.node) : 0,
      }
      nodes.push(positioned)
      edges.push({
        id: `${parentPos.id}->${positioned.id}`,
        fromId: parentPos.id,
        toId: positioned.id,
        path: bezierPath(parentPos, positioned),
        color: branchColor,
      })

      if (metrics.children.length > 0) {
        const totalHeight = metrics.children.reduce((s, c) => s + c.subtreeHeight, 0) + V_GAP * (metrics.children.length - 1)
        let cursorY = topY + (metrics.subtreeHeight - totalHeight) / 2
        for (const child of metrics.children) {
          placeSubtree(child, positioned, side, depth + 1, branchColor, cursorY)
          cursorY += child.subtreeHeight + V_GAP
        }
      }
    }

    const placeSide = (branches: typeof topBranches, side: 'left' | 'right') => {
      if (!branches.length) return
      const totalHeight = branches.reduce((s, b) => s + b.metrics.subtreeHeight, 0) + BRANCH_GAP * (branches.length - 1)
      let cursorY = -totalHeight / 2
      for (const branch of branches) {
        placeSubtree(branch.metrics, rootPos, side, 1, branch.color, cursorY)
        cursorY += branch.metrics.subtreeHeight + BRANCH_GAP
      }
    }

    placeSide(rightBranches, 'right')
    placeSide(leftBranches, 'left')
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x)
    minY = Math.min(minY, n.y)
    maxX = Math.max(maxX, n.x + n.width)
    maxY = Math.max(maxY, n.y + n.height)
  }

  return {
    nodes,
    edges,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
  }
}
