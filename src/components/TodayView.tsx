import { useEffect, useState } from 'react'
import { makeStudyStore } from '../stores/studyStore'
import { storage } from '../storage/LocalFilesystemProvider'
import { ConsistencyHeatmap } from './ConsistencyHeatmap'
import type { DailyActivityPoint } from '../storage/types'

const studyStore = makeStudyStore(storage)

export function TodayView({ workspacePath }: { workspacePath?: string }) {
  const state = studyStore()
  const [points, setPoints] = useState<DailyActivityPoint[]>([])
  useEffect(() => {
    void studyStore.getState().loadTodayDashboard(workspacePath)
    void storage.getConsistencyHeatmap?.(365, workspacePath).then(setPoints)
  }, [workspacePath])
  return <section className="study-view">
    <header><span className="eyebrow">ROTINA DIÁRIA</span><h1>Hoje</h1></header>
    <div className="goal-card"><strong>{state.completedTodayCount} / {state.dailyReviewGoal}</strong><span>revisões concluídas</span></div>
    <h2>Revisões vencidas / de hoje</h2>
    <div className="topic-cards">{state.dueReviews.map(topic => <button key={topic.path} onClick={() => void storage.recordReview?.(topic.path, 'bom', workspacePath)}><strong>{topic.titulo}</strong><small>{topic.categoria} · {topic.progresso}%</small></button>)}</div>
    <h2>Em andamento</h2>
    <div className="topic-cards">{state.inProgressTopics.map(topic => <article key={topic.path}><strong>{topic.titulo}</strong><span className="progress-track"><i style={{ width: `${topic.progresso}%` }} /></span></article>)}</div>
    <h2>Consistência</h2><ConsistencyHeatmap points={points} />
  </section>
}
