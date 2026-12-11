import type { DailyActivityPoint } from '../storage/types'

export function ConsistencyHeatmap({ points }: { points: DailyActivityPoint[] }) {
  const map = new Map(points.map(point => [point.activityDate, point.reviewsCount + point.editsCount]))
  const cells = Array.from({ length: 365 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (364 - index))
    const key = date.toISOString().slice(0, 10)
    const count = map.get(key) ?? 0
    const level = count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 6 ? 3 : 4
    return <span key={key} className={`heatmap-cell level-${level}`} title={`${key}: ${count} atividades`} />
  })
  return <div className="heatmap" aria-label="Heatmap de consistência">{cells}</div>
}
