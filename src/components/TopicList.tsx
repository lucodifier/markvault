import type { TopicSummary } from '../domain/types'

export function TopicList({ topics, onOpen }: { topics: TopicSummary[]; onOpen: (path: string) => void }) {
  return <div className="topic-list">{topics.map(topic => <button key={topic.path} onClick={() => onOpen(topic.path)}><strong>{topic.titulo}</strong><span>{topic.categoria}</span><span className="progress-track"><i style={{ width: `${topic.progresso}%` }} /></span></button>)}</div>
}
