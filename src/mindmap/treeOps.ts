import { createNodeId } from './parser'
import { nextAutoBranchColor, type BranchColor, type MindMapNode } from './types'

export interface NodePatch {
  text?: string
  notePath?: string | undefined
  color?: BranchColor | undefined
  collapsed?: boolean | undefined
}

export interface NodeLocation {
  node: MindMapNode
  parent: MindMapNode | null
  index: number
  depth: number
}

export function findNode(root: MindMapNode, id: string): MindMapNode | null {
  if (root.id === id) return root
  for (const child of root.children) {
    const found = findNode(child, id)
    if (found) return found
  }
  return null
}

export function findNodeLocation(root: MindMapNode, id: string, parent: MindMapNode | null = null, index = 0, depth = 0): NodeLocation | null {
  if (root.id === id) return { node: root, parent, index, depth }
  for (let i = 0; i < root.children.length; i += 1) {
    const found = findNodeLocation(root.children[i], id, root, i, depth + 1)
    if (found) return found
  }
  return null
}

export function isDescendant(root: MindMapNode, ancestorId: string, possibleDescendantId: string): boolean {
  const ancestor = findNode(root, ancestorId)
  if (!ancestor) return false
  return ancestor.id === possibleDescendantId || findNode(ancestor, possibleDescendantId) !== null
}

export function countNodes(root: MindMapNode): { total: number; linked: number } {
  let total = 1
  let linked = root.notePath ? 1 : 0
  for (const child of root.children) {
    const sub = countNodes(child)
    total += sub.total
    linked += sub.linked
  }
  return { total, linked }
}

export function countDescendants(node: MindMapNode): number {
  let count = 0
  for (const child of node.children) {
    count += 1 + countDescendants(child)
  }
  return count
}

export function flattenVisibleNodes(root: MindMapNode): Array<{ node: MindMapNode; depth: number; branchColor: BranchColor }> {
  const items: Array<{ node: MindMapNode; depth: number; branchColor: BranchColor }> = []
  const visit = (node: MindMapNode, depth: number, inheritedColor: BranchColor) => {
    const color = depth === 1 ? (node.color ?? inheritedColor) : inheritedColor
    items.push({ node, depth, branchColor: color })
    if (node.collapsed) return
    node.children.forEach((child, index) => {
      const nextColor = depth === 0 ? (child.color ?? nextAutoBranchColor(index)) : color
      visit(child, depth + 1, nextColor)
    })
  }
  visit(root, 0, root.color ?? 'sage')
  return items
}

function mapTree(node: MindMapNode, fn: (n: MindMapNode) => MindMapNode): MindMapNode {
  const nextChildren = node.children.map(child => mapTree(child, fn))
  const updated = nextChildren.some((c, i) => c !== node.children[i])
    ? { ...node, children: nextChildren }
    : node
  return fn(updated)
}

export function updateNode(root: MindMapNode, id: string, patch: NodePatch): MindMapNode {
  return mapTree(root, node => {
    if (node.id !== id) return node
    const next: MindMapNode = { ...node }
    if ('text' in patch && patch.text !== undefined) next.text = patch.text
    if ('notePath' in patch) {
      if (patch.notePath) next.notePath = patch.notePath
      else delete next.notePath
    }
    if ('color' in patch) {
      if (patch.color) next.color = patch.color
      else delete next.color
    }
    if ('collapsed' in patch) {
      if (patch.collapsed) next.collapsed = true
      else delete next.collapsed
    }
    return next
  })
}

export function toggleCollapse(root: MindMapNode, id: string): MindMapNode {
  const target = findNode(root, id)
  if (!target || !target.children.length) return root
  return updateNode(root, id, { collapsed: !target.collapsed })
}

export function addChild(
  root: MindMapNode,
  parentId: string,
  initial: { text?: string; notePath?: string } = {},
): { root: MindMapNode; createdId: string } {
  const createdId = createNodeId()
  const parentLoc = findNodeLocation(root, parentId)
  const autoColor = parentLoc && parentLoc.depth === 0
    ? nextAutoBranchColor(parentLoc.node.children.length)
    : undefined

  const created: MindMapNode = {
    id: createdId,
    text: initial.text ?? '',
    notePath: initial.notePath,
    color: autoColor,
    children: [],
  }

  const nextRoot = mapTree(root, node => {
    if (node.id !== parentId) return node
    const updated: MindMapNode = {
      ...node,
      children: [...node.children, created],
    }
    delete updated.collapsed
    return updated
  })

  return { root: nextRoot, createdId }
}

export function addSibling(
  root: MindMapNode,
  targetId: string,
  position: 'after' | 'before' = 'after',
  initial: { text?: string; notePath?: string } = {},
): { root: MindMapNode; createdId: string } {
  const loc = findNodeLocation(root, targetId)
  if (!loc || !loc.parent) {
    return addChild(root, root.id, initial)
  }

  const createdId = createNodeId()
  const autoColor = loc.depth === 1 ? nextAutoBranchColor(loc.parent.children.length) : undefined
  const created: MindMapNode = {
    id: createdId,
    text: initial.text ?? '',
    notePath: initial.notePath,
    color: autoColor,
    children: [],
  }

  const parentId = loc.parent.id
  const insertAt = position === 'before' ? loc.index : loc.index + 1

  const nextRoot = mapTree(root, node => {
    if (node.id !== parentId) return node
    const nextChildren = [...node.children]
    nextChildren.splice(insertAt, 0, created)
    return { ...node, children: nextChildren }
  })

  return { root: nextRoot, createdId }
}

export function deleteNode(root: MindMapNode, id: string): { root: MindMapNode; nextFocusId: string } {
  const loc = findNodeLocation(root, id)
  if (!loc || !loc.parent) return { root, nextFocusId: root.id }

  const parent = loc.parent
  const siblingBefore = loc.index > 0 ? parent.children[loc.index - 1] : null
  const siblingAfter = loc.index + 1 < parent.children.length ? parent.children[loc.index + 1] : null
  const nextFocusId = siblingBefore?.id ?? siblingAfter?.id ?? parent.id

  const nextRoot = mapTree(root, node => {
    if (node.id !== parent.id) return node
    return { ...node, children: node.children.filter(c => c.id !== id) }
  })

  return { root: nextRoot, nextFocusId }
}

export function indentNode(root: MindMapNode, id: string): MindMapNode {
  const loc = findNodeLocation(root, id)
  if (!loc || !loc.parent || loc.index === 0) return root

  const prevSibling = loc.parent.children[loc.index - 1]
  const movingNode: MindMapNode = { ...loc.node }
  if (loc.depth === 1) delete movingNode.color

  const parentId = loc.parent.id
  return mapTree(root, node => {
    if (node.id !== parentId) return node
    return {
      ...node,
      children: node.children
        .filter(c => c.id !== id)
        .map(c => {
          if (c.id !== prevSibling.id) return c
          const expanded: MindMapNode = { ...c, children: [...c.children, movingNode] }
          delete expanded.collapsed
          return expanded
        }),
    }
  })
}

export function outdentNode(root: MindMapNode, id: string): MindMapNode {
  const loc = findNodeLocation(root, id)
  if (!loc || !loc.parent) return root
  const parentLoc = findNodeLocation(root, loc.parent.id)
  if (!parentLoc || !parentLoc.parent) return root

  const grandParent = parentLoc.parent
  const movingNode: MindMapNode = { ...loc.node }
  if (parentLoc.depth === 1 && !movingNode.color) {
    movingNode.color = nextAutoBranchColor(grandParent.children.length)
  }

  return mapTree(root, node => {
    if (node.id !== grandParent.id) return node
    const nextChildren: MindMapNode[] = []
    for (const child of node.children) {
      if (child.id === loc.parent!.id) {
        nextChildren.push({ ...child, children: child.children.filter(c => c.id !== id) })
        nextChildren.push(movingNode)
      } else {
        nextChildren.push(child)
      }
    }
    return { ...node, children: nextChildren }
  })
}

export function moveNode(
  root: MindMapNode,
  sourceId: string,
  targetId: string,
  placement: 'child' | 'before' | 'after',
): MindMapNode {
  if (sourceId === targetId || sourceId === root.id) return root
  if (isDescendant(root, sourceId, targetId)) return root

  const sourceLoc = findNodeLocation(root, sourceId)
  const targetLoc = findNodeLocation(root, targetId)
  if (!sourceLoc || !sourceLoc.parent || !targetLoc) return root
  if (placement !== 'child' && !targetLoc.parent) return root

  const moving: MindMapNode = { ...sourceLoc.node }
  const withoutSource = mapTree(root, node => {
    if (node.id !== sourceLoc.parent!.id) return node
    return { ...node, children: node.children.filter(c => c.id !== sourceId) }
  })

  if (placement === 'child') {
    const newTargetLoc = findNodeLocation(withoutSource, targetId)
    if (!newTargetLoc) return root
    if (newTargetLoc.depth === 0 && !moving.color) {
      moving.color = nextAutoBranchColor(newTargetLoc.node.children.length)
    } else if (newTargetLoc.depth > 0) {
      delete moving.color
    }
    return mapTree(withoutSource, node => {
      if (node.id !== targetId) return node
      const next: MindMapNode = { ...node, children: [...node.children, moving] }
      delete next.collapsed
      return next
    })
  }

  const newTargetLoc = findNodeLocation(withoutSource, targetId)
  if (!newTargetLoc || !newTargetLoc.parent) return root
  const destParent = newTargetLoc.parent
  if (newTargetLoc.depth === 1 && !moving.color) {
    moving.color = nextAutoBranchColor(destParent.children.length)
  } else if (newTargetLoc.depth > 1) {
    delete moving.color
  }

  const insertIndex = placement === 'before' ? newTargetLoc.index : newTargetLoc.index + 1
  return mapTree(withoutSource, node => {
    if (node.id !== destParent.id) return node
    const nextChildren = [...node.children]
    nextChildren.splice(insertIndex, 0, moving)
    return { ...node, children: nextChildren }
  })
}
