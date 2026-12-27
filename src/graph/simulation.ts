import type { GraphEdge, GraphNode } from './types'

export interface SimNode {
  id: string
  node: GraphNode
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  pinned: boolean
}

export interface SimEdge {
  id: string
  source: SimNode
  target: SimNode
  kind: GraphEdge['kind']
}

export interface GraphSimulation {
  nodes: SimNode[]
  edges: SimEdge[]
  nodeById: Map<string, SimNode>
  alpha: number
}

export function nodeRadius(node: GraphNode): number {
  if (node.kind === 'tag') return 5.5 + Math.min(5, Math.sqrt(node.degree) * 1.3)
  if (node.kind === 'unresolved') return 5
  return 6 + Math.min(11, Math.sqrt(node.degree) * 2.1)
}

export function createGraphSimulation(
  nodes: GraphNode[],
  edges: GraphEdge[],
  previous?: GraphSimulation | null,
  centerNodeId?: string,
): GraphSimulation {
  const prevMap = previous?.nodeById
  const simNodes: SimNode[] = []
  const nodeById = new Map<string, SimNode>()

  // Golden-angle spiral for deterministic, non-overlapping initial positions
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const spread = Math.max(18, Math.min(34, 280 / Math.sqrt(Math.max(1, nodes.length))))

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    const prev = prevMap?.get(n.id)
    let x: number
    let y: number
    if (prev) {
      x = prev.x
      y = prev.y
    } else if (centerNodeId && n.id === centerNodeId) {
      x = 0
      y = 0
    } else {
      const r = spread * Math.sqrt(i + 1)
      const angle = i * goldenAngle
      x = Math.cos(angle) * r
      y = Math.sin(angle) * r
    }
    const simNode: SimNode = {
      id: n.id,
      node: n,
      x,
      y,
      vx: prev ? prev.vx * 0.4 : 0,
      vy: prev ? prev.vy * 0.4 : 0,
      radius: nodeRadius(n),
      pinned: false,
    }
    simNodes.push(simNode)
    nodeById.set(n.id, simNode)
  }

  const simEdges: SimEdge[] = []
  for (const e of edges) {
    const source = nodeById.get(e.source)
    const target = nodeById.get(e.target)
    if (source && target) {
      simEdges.push({ id: e.id, source, target, kind: e.kind })
    }
  }

  return {
    nodes: simNodes,
    edges: simEdges,
    nodeById,
    alpha: 1,
  }
}

export function stepSimulation(sim: GraphSimulation, compact = false): void {
  const { nodes, edges } = sim
  if (!nodes.length || sim.alpha < 0.004) return

  const repulsion = compact ? 1500 : 2800
  const linkLength = compact ? 68 : 95
  const tagLinkLength = compact ? 54 : 74
  const linkStrength = 0.09
  const centerGravity = compact ? 0.025 : 0.014
  const damping = 0.82
  const alpha = sim.alpha

  // 1. Many-body repulsion + soft collision
  const n = nodes.length
  for (let i = 0; i < n; i++) {
    const a = nodes[i]
    for (let j = i + 1; j < n; j++) {
      const b = nodes[j]
      let dx = b.x - a.x
      let dy = b.y - a.y
      let distSq = dx * dx + dy * dy
      if (distSq < 1) {
        dx = ((i * 7 + j * 13) % 11 - 5) * 0.2 || 0.5
        dy = ((i * 11 + j * 3) % 11 - 5) * 0.2 || 0.5
        distSq = dx * dx + dy * dy
      }
      const dist = Math.sqrt(distSq)
      const force = (repulsion * alpha) / (distSq + 40)
      const fx = (dx / dist) * force
      const fy = (dy / dist) * force

      // Collision push when nodes get too close
      const minDist = a.radius + b.radius + (compact ? 14 : 20)
      let cx = 0
      let cy = 0
      if (dist < minDist) {
        const push = ((minDist - dist) / dist) * 0.35 * alpha
        cx = dx * push
        cy = dy * push
      }

      if (!a.pinned) {
        a.vx -= fx + cx
        a.vy -= fy + cy
      }
      if (!b.pinned) {
        b.vx += fx + cx
        b.vy += fy + cy
      }
    }
  }

  // 2. Spring attraction along edges
  for (const e of edges) {
    const a = e.source
    const b = e.target
    const dx = b.x - a.x
    const dy = b.y - a.y
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.001
    const targetLen = e.kind === 'tag' ? tagLinkLength : linkLength
    const displacement = dist - targetLen
    const force = displacement * linkStrength * alpha
    const fx = (dx / dist) * force
    const fy = (dy / dist) * force

    if (!a.pinned) {
      a.vx += fx
      a.vy += fy
    }
    if (!b.pinned) {
      b.vx -= fx
      b.vy -= fy
    }
  }

  // 3. Center gravity + integrate positions
  for (const node of nodes) {
    if (node.pinned) {
      node.vx = 0
      node.vy = 0
      continue
    }
    node.vx -= node.x * centerGravity * alpha
    node.vy -= node.y * centerGravity * alpha
    node.vx *= damping
    node.vy *= damping

    // Clamp max velocity per tick to prevent instability
    const speed = Math.sqrt(node.vx * node.vx + node.vy * node.vy)
    const maxSpeed = 28
    if (speed > maxSpeed) {
      node.vx = (node.vx / speed) * maxSpeed
      node.vy = (node.vy / speed) * maxSpeed
    }
    node.x += node.vx
    node.y += node.vy
  }

  sim.alpha *= 0.985
}
