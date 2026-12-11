import type { ReviewMetadata } from './types'

export type ReviewRating = 'errei' | 'dificil' | 'bom' | 'facil'
export type RetentionHealth = 'new' | 'healthy' | 'due' | 'overdue'

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso.slice(0, 10)}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function calculateNextReview(current: ReviewMetadata, rating: ReviewRating, todayIso: string): ReviewMetadata {
  let ef = current.fator_facilidade
  let repetitions = current.repeticoes
  let interval = current.intervalo_dias
  let quality = 4

  if (rating === 'errei') {
    quality = 1
    repetitions = 0
    interval = 1
    ef = Math.max(1.3, Math.round((ef - 0.20) * 100) / 100)
  } else if (rating === 'dificil') {
    quality = 3
    if (repetitions === 0) interval = 1
    else if (repetitions === 1) interval = 3
    else interval = Math.max(1, Math.round(interval * 1.2))
  } else if (rating === 'bom') {
    quality = 4
    if (repetitions === 0) interval = 1
    else if (repetitions === 1) interval = 6
    else interval = Math.max(1, Math.round(interval * ef))
  } else {
    quality = 5
    if (repetitions === 0) interval = 4
    else if (repetitions === 1) interval = 10
    else interval = Math.max(1, Math.round(interval * ef * 1.3))
  }
  if (rating !== 'errei') {
    ef = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))
    ef = Math.round(ef * 100) / 100
  }
  if (rating !== 'errei') repetitions += 1
  return { ...current, algoritmo: 'sm2', fator_facilidade: ef, repeticoes: repetitions, intervalo_dias: interval, proxima_revisao: addDays(todayIso, interval) }
}

export function getRetentionHealth(topic: { revisao?: ReviewMetadata; status: string }, todayIso: string): RetentionHealth {
  if (!topic.revisao?.proxima_revisao) return 'new'
  if (topic.revisao.proxima_revisao < todayIso) return 'overdue'
  if (topic.revisao.proxima_revisao === todayIso) return 'due'
  return 'healthy'
}
