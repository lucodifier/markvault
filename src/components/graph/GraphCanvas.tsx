import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { Maximize2, Minus, Plus, RefreshCw } from 'lucide-react'
import { createGraphSimulation, stepSimulation, type GraphSimulation, type SimNode } from '../../graph/simulation'
import type { GraphEdge, GraphNode } from '../../graph/types'

interface Props {
  nodes: GraphNode[]
  edges: GraphEdge[]
  activeNodeId?: string
  compact?: boolean
  onSelectNode(node: GraphNode): void
}

interface Palette {
  bg: string
  accent: string
  accentStrong: string
  text: string
  muted: string
  border: string
  tag: string
  unresolved: string
  edge: string
  edgeTag: string
  folderColors: string[]
}

function readPalette(): Palette {
  const styles = getComputedStyle(document.documentElement)
  const get = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
  const isLight = document.documentElement.dataset.theme === 'light'
  return {
    bg: get('--bg', '#15171b'),
    accent: get('--accent', '#a6b8a1'),
    accentStrong: get('--accent-strong', '#a9bf9e'),
    text: get('--text-strong', '#e3e7e1'),
    muted: get('--muted', '#858e9f'),
    border: get('--border-strong', '#3a414c'),
    tag: isLight ? '#7c3aed' : '#a78bfa',
    unresolved: get('--muted-subtle', '#626d7c'),
    edge: isLight ? 'rgba(31, 38, 48, 0.22)' : 'rgba(214, 217, 224, 0.18)',
    edgeTag: isLight ? 'rgba(124, 58, 237, 0.24)' : 'rgba(167, 139, 250, 0.24)',
    folderColors: isLight
      ? ['#2f6f52', '#2563eb', '#b45309', '#be185d', '#0f766e', '#6d28d9']
      : ['#a6b8a1', '#60a5fa', '#f59e0b', '#f472b6', '#2dd4bf', '#c084fc'],
  }
}

function folderColorIndex(folder: string | undefined, count: number): number {
  if (!folder) return 0
  let hash = 0
  for (let i = 0; i < folder.length; i++) {
    hash = ((hash << 5) - hash + folder.charCodeAt(i)) | 0
  }
  return (Math.abs(hash) % (count - 1)) + 1
}

const MIN_ZOOM = 0.2
const MAX_ZOOM = 3.2

export function GraphCanvas({ nodes, edges, activeNodeId, compact = false, onSelectNode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<GraphSimulation | null>(null)
  const viewRef = useRef({ x: 0, y: 0, zoom: compact ? 0.9 : 1 })
  const hoveredRef = useRef<string | null>(null)
  const draggedRef = useRef<{ node: SimNode; moved: boolean; startX: number; startY: number } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; viewX: number; viewY: number } | null>(null)
  const sizeRef = useRef({ width: 0, height: 0 })

  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null)
  const [cursor, setCursor] = useState<'grab' | 'grabbing' | 'pointer'>('grab')

  // Adjacency map for fast hover neighbor highlighting
  const neighborsMap = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const e of edges) {
      let a = map.get(e.source)
      if (!a) { a = new Set(); map.set(e.source, a) }
      a.add(e.target)
      let b = map.get(e.target)
      if (!b) { b = new Set(); map.set(e.target, b) }
      b.add(e.source)
    }
    return map
  }, [edges])

  // Rebuild simulation when graph topology changes, preserving positions of existing nodes
  useEffect(() => {
    simRef.current = createGraphSimulation(nodes, edges, simRef.current, activeNodeId)
    // Pre-settle a few steps so the initial frame looks organized immediately
    const preSteps = Math.min(80, Math.max(24, nodes.length))
    for (let i = 0; i < preSteps; i++) {
      stepSimulation(simRef.current, compact)
    }
  }, [nodes, edges, activeNodeId, compact])

  const fitToView = useCallback(() => {
    const sim = simRef.current
    const { width, height } = sizeRef.current
    if (!sim || !sim.nodes.length || !width || !height) return
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const n of sim.nodes) {
      minX = Math.min(minX, n.x - n.radius)
      maxX = Math.max(maxX, n.x + n.radius)
      minY = Math.min(minY, n.y - n.radius)
      maxY = Math.max(maxY, n.y + n.radius)
    }
    const pad = compact ? 42 : 76
    const bw = Math.max(60, maxX - minX)
    const bh = Math.max(60, maxY - minY)
    const zoom = Math.max(MIN_ZOOM, Math.min(compact ? 1.15 : 1.35, Math.min((width - pad * 2) / bw, (height - pad * 2) / bh)))
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    viewRef.current = { x: -cx * zoom, y: -cy * zoom, zoom }
  }, [compact])

  // Observe container resize + fit initially
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let didFit = false
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      sizeRef.current = { width: rect.width, height: rect.height }
      if (!didFit && rect.width > 0 && rect.height > 0) {
        didFit = true
        fitToView()
      }
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [fitToView])

  // Refit when switching center node in compact/local mode
  useEffect(() => {
    if (compact) {
      const id = requestAnimationFrame(() => fitToView())
      return () => cancelAnimationFrame(id)
    }
  }, [activeNodeId, compact, fitToView])

  // Main animation + render loop
  useEffect(() => {
    let rafId = 0
    const draw = () => {
      const canvas = canvasRef.current
      const sim = simRef.current
      const { width, height } = sizeRef.current
      if (canvas && sim && width > 0 && height > 0) {
        const dpr = window.devicePixelRatio || 1
        const targetW = Math.round(width * dpr)
        const targetH = Math.round(height * dpr)
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW
          canvas.height = targetH
        }

        stepSimulation(sim, compact)

        const ctx = canvas.getContext('2d')
        if (ctx) {
          const palette = readPalette()
          const view = viewRef.current
          const hoveredId = hoveredRef.current
          const hoveredNeighbors = hoveredId ? neighborsMap.get(hoveredId) : null

          ctx.save()
          ctx.scale(dpr, dpr)
          ctx.clearRect(0, 0, width, height)

          // Transform to world space (origin at canvas center + pan)
          ctx.translate(width / 2 + view.x, height / 2 + view.y)
          ctx.scale(view.zoom, view.zoom)

          // 1. Draw edges
          for (const e of sim.edges) {
            const isHighlighted = hoveredId !== null && (e.source.id === hoveredId || e.target.id === hoveredId)
            const isDimmed = hoveredId !== null && !isHighlighted

            ctx.beginPath()
            ctx.moveTo(e.source.x, e.source.y)
            ctx.lineTo(e.target.x, e.target.y)

            if (isHighlighted) {
              ctx.strokeStyle = e.kind === 'tag' ? palette.tag : palette.accentStrong
              ctx.lineWidth = 1.6 / Math.sqrt(view.zoom)
              ctx.globalAlpha = 0.9
            } else {
              ctx.strokeStyle = e.kind === 'tag' ? palette.edgeTag : palette.edge
              ctx.lineWidth = 1 / Math.sqrt(view.zoom)
              ctx.globalAlpha = isDimmed ? 0.18 : 1
            }
            ctx.stroke()

            // Subtle directional arrowhead for note links on highlight
            if (isHighlighted && e.kind === 'link') {
              const dx = e.target.x - e.source.x
              const dy = e.target.y - e.source.y
              const dist = Math.hypot(dx, dy)
              if (dist > e.target.radius + 8) {
                const ux = dx / dist
                const uy = dy / dist
                const tipX = e.target.x - ux * (e.target.radius + 3)
                const tipY = e.target.y - uy * (e.target.radius + 3)
                const arrowLen = 6 / Math.sqrt(view.zoom)
                ctx.beginPath()
                ctx.moveTo(tipX, tipY)
                ctx.lineTo(tipX - ux * arrowLen - uy * arrowLen * 0.45, tipY - uy * arrowLen + ux * arrowLen * 0.45)
                ctx.lineTo(tipX - ux * arrowLen + uy * arrowLen * 0.45, tipY - uy * arrowLen - ux * arrowLen * 0.45)
                ctx.closePath()
                ctx.fillStyle = palette.accentStrong
                ctx.fill()
              }
            }
          }

          // 2. Draw nodes
          ctx.globalAlpha = 1
          for (const n of sim.nodes) {
            const isActive = n.id === activeNodeId
            const isHovered = n.id === hoveredId
            const isNeighbor = hoveredNeighbors?.has(n.id) ?? false
            const isDimmed = hoveredId !== null && !isHovered && !isNeighbor

            ctx.globalAlpha = isDimmed ? 0.2 : 1

            // Active node halo
            if (isActive || isHovered) {
              ctx.beginPath()
              ctx.arc(n.x, n.y, n.radius + 4, 0, Math.PI * 2)
              ctx.fillStyle = isHovered ? palette.accentStrong : palette.accent
              ctx.globalAlpha = isDimmed ? 0.1 : 0.24
              ctx.fill()
              ctx.globalAlpha = isDimmed ? 0.2 : 1
            }

            if (n.node.kind === 'tag') {
              // Diamond shape for tags
              const r = n.radius
              ctx.beginPath()
              ctx.moveTo(n.x, n.y - r)
              ctx.lineTo(n.x + r, n.y)
              ctx.lineTo(n.x, n.y + r)
              ctx.lineTo(n.x - r, n.y)
              ctx.closePath()
              ctx.fillStyle = palette.tag
              ctx.fill()
            } else if (n.node.kind === 'unresolved') {
              // Hollow dashed circle for unresolved/ghost notes
              ctx.beginPath()
              ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2)
              ctx.fillStyle = palette.bg
              ctx.fill()
              ctx.setLineDash([2.5, 2])
              ctx.strokeStyle = palette.unresolved
              ctx.lineWidth = 1.4
              ctx.stroke()
              ctx.setLineDash([])
            } else {
              // Solid circle colored by folder
              const color = isActive
                ? palette.accentStrong
                : palette.folderColors[folderColorIndex(n.node.folder, palette.folderColors.length)]
              ctx.beginPath()
              ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2)
              ctx.fillStyle = color
              ctx.fill()
              if (isActive || isHovered) {
                ctx.strokeStyle = palette.text
                ctx.lineWidth = 1.6 / Math.sqrt(view.zoom)
                ctx.stroke()
              }
            }
          }

          // 3. Draw labels
          const fontSize = (compact ? 10.5 : 11.5) / Math.pow(view.zoom, 0.35)
          ctx.font = `500 ${fontSize}px Inter, "Segoe UI", system-ui, sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'top'

          for (const n of sim.nodes) {
            const isActive = n.id === activeNodeId
            const isHovered = n.id === hoveredId
            const isNeighbor = hoveredNeighbors?.has(n.id) ?? false
            const showLabel =
              isHovered ||
              isActive ||
              isNeighbor ||
              compact ||
              view.zoom >= 0.78 ||
              n.node.degree >= 3

            if (!showLabel) continue

            const isDimmed = hoveredId !== null && !isHovered && !isNeighbor
            ctx.globalAlpha = isDimmed ? 0.14 : (isHovered || isActive ? 1 : 0.85)
            ctx.fillStyle = isHovered || isActive ? palette.text : (n.node.kind === 'tag' ? palette.tag : palette.muted)
            const label = n.node.label.length > 28 ? `${n.node.label.slice(0, 27)}…` : n.node.label
            ctx.fillText(label, n.x, n.y + n.radius + 4)
          }

          ctx.restore()
        }
      }
      rafId = requestAnimationFrame(draw)
    }
    rafId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafId)
  }, [activeNodeId, compact, neighborsMap])

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const sx = clientX - rect.left
    const sy = clientY - rect.top
    const view = viewRef.current
    return {
      x: (sx - rect.width / 2 - view.x) / view.zoom,
      y: (sy - rect.height / 2 - view.y) / view.zoom,
    }
  }

  const findNodeAt = (worldX: number, worldY: number): SimNode | null => {
    const sim = simRef.current
    if (!sim) return null
    const hitPad = 6 / viewRef.current.zoom
    for (let i = sim.nodes.length - 1; i >= 0; i--) {
      const n = sim.nodes[i]
      const dist = Math.hypot(worldX - n.x, worldY - n.y)
      if (dist <= n.radius + hitPad) return n
    }
    return null
  }

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const world = screenToWorld(e.clientX, e.clientY)
    const hit = findNodeAt(world.x, world.y)
    if (hit) {
      hit.pinned = true
      draggedRef.current = { node: hit, moved: false, startX: e.clientX, startY: e.clientY }
      setCursor('grabbing')
    } else {
      panRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        viewX: viewRef.current.x,
        viewY: viewRef.current.y,
      }
      setCursor('grabbing')
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (draggedRef.current) {
      const drag = draggedRef.current
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
        drag.moved = true
      }
      const world = screenToWorld(e.clientX, e.clientY)
      drag.node.x = world.x
      drag.node.y = world.y
      if (simRef.current && simRef.current.alpha < 0.25) {
        simRef.current.alpha = 0.25
      }
      return
    }
    if (panRef.current) {
      const pan = panRef.current
      viewRef.current.x = pan.viewX + (e.clientX - pan.startX)
      viewRef.current.y = pan.viewY + (e.clientY - pan.startY)
      return
    }
    const world = screenToWorld(e.clientX, e.clientY)
    const hit = findNodeAt(world.x, world.y)
    const nextId = hit?.id ?? null
    if (hoveredRef.current !== nextId) {
      hoveredRef.current = nextId
      setHoveredNode(hit?.node ?? null)
      setCursor(hit ? 'pointer' : 'grab')
    }
  }

  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (draggedRef.current) {
      const drag = draggedRef.current
      drag.node.pinned = false
      draggedRef.current = null
      setCursor(hoveredRef.current ? 'pointer' : 'grab')
      if (!drag.moved) {
        onSelectNode(drag.node.node)
      }
      return
    }
    if (panRef.current) {
      panRef.current = null
      setCursor(hoveredRef.current ? 'pointer' : 'grab')
    }
  }

  const onPointerLeave = () => {
    if (!draggedRef.current && !panRef.current) {
      hoveredRef.current = null
      setHoveredNode(null)
      setCursor('grab')
    }
  }

  const onWheel = (e: WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const sx = e.clientX - rect.left - rect.width / 2
    const sy = e.clientY - rect.top - rect.height / 2
    const view = viewRef.current
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor))
    const scale = nextZoom / view.zoom
    view.x = sx - (sx - view.x) * scale
    view.y = sy - (sy - view.y) * scale
    view.zoom = nextZoom
  }

  const zoomBy = (factor: number) => {
    const view = viewRef.current
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor))
    const scale = nextZoom / view.zoom
    view.x *= scale
    view.y *= scale
    view.zoom = nextZoom
  }

  const reheat = () => {
    if (simRef.current) {
      simRef.current.alpha = 1
    }
  }

  return (
    <div ref={containerRef} className={`graph-canvas-wrap ${compact ? 'compact' : ''}`}>
      <canvas
        ref={canvasRef}
        className="graph-canvas"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onWheel={onWheel}
      />
      {hoveredNode && (
        <div className="graph-tooltip">
          <strong>{hoveredNode.label}</strong>
          {hoveredNode.path && <span>{hoveredNode.path}</span>}
          <small>
            {hoveredNode.kind === 'tag'
              ? `${hoveredNode.inDegree} ${hoveredNode.inDegree === 1 ? 'nota' : 'notas'}`
              : hoveredNode.kind === 'unresolved'
                ? 'Nota ainda não criada · clique para criar'
                : `${hoveredNode.inDegree} backlinks · ${hoveredNode.outDegree} links`}
          </small>
        </div>
      )}
      <div className="graph-controls" aria-label="Controles do grafo">
        <button type="button" className="icon-button" title="Aproximar" aria-label="Aproximar" onClick={() => zoomBy(1.22)}>
          <Plus size={14} />
        </button>
        <button type="button" className="icon-button" title="Afastar" aria-label="Afastar" onClick={() => zoomBy(1 / 1.22)}>
          <Minus size={14} />
        </button>
        <button type="button" className="icon-button" title="Ajustar à tela" aria-label="Ajustar à tela" onClick={fitToView}>
          <Maximize2 size={14} />
        </button>
        {!compact && (
          <button type="button" className="icon-button" title="Reorganizar física" aria-label="Reorganizar física" onClick={reheat}>
            <RefreshCw size={14} />
          </button>
        )}
      </div>
    </div>
  )
}
