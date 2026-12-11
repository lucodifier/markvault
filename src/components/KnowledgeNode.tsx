import type { Node, NodeProps } from '@xyflow/react'
import type { KnowledgeNodeData } from '../domain/graph'

export function KnowledgeNode({ data }: NodeProps<Node<KnowledgeNodeData>>) {
  const radius = 30
  const circumference = 2 * Math.PI * radius
  const dash = circumference * (data.progresso / 100)
  return <button className={`knowledge-node state-${data.visualState}`} onClick={() => window.dispatchEvent(new CustomEvent('senecal:open-topic', { detail: data.path }))}>
    {data.visualState === 'in_progress' && <svg className="progress-ring" viewBox="0 0 70 70"><circle cx="35" cy="35" r={radius} /><circle cx="35" cy="35" r={radius} strokeDasharray={`${dash} ${circumference}`} /></svg>}
    <strong>{data.titulo}</strong><small>{data.categoria}</small>{data.isOverdue && <span className="overdue">Revisão vencida</span>}
  </button>
}
