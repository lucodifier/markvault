import { describe, expect, it } from 'vitest'
import { calculateNextReview, getRetentionHealth } from './sm2'

const base = { algoritmo: 'sm2' as const, intervalo_dias: 6, fator_facilidade: 2.5, repeticoes: 2, proxima_revisao: null }

describe('SM-2', () => {
  it('reset on Errei', () => {
    expect(calculateNextReview(base, 'errei', '2026-12-11')).toMatchObject({ intervalo_dias: 1, repeticoes: 0, fator_facilidade: 2.3, proxima_revisao: '2026-12-12' })
  })
  it('calculates easy and difficult intervals', () => {
    expect(calculateNextReview(base, 'dificil', '2026-12-11').intervalo_dias).toBe(7)
    expect(calculateNextReview(base, 'facil', '2026-12-11').intervalo_dias).toBe(20)
  })
  it('never lowers ease below 1.3', () => {
    expect(calculateNextReview({ ...base, fator_facilidade: 1.3 }, 'errei', '2026-12-11').fator_facilidade).toBe(1.3)
  })
  it('detects retention health', () => {
    expect(getRetentionHealth({ status: 'revisando', revisao: { ...base, proxima_revisao: '2026-12-10' } }, '2026-12-11')).toBe('overdue')
  })
})
