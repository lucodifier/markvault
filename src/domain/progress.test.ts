import { describe, expect, it } from 'vitest'
import { aggregateCategoryProgress, computeChecklistProgress, extractWikilinks } from './progress'

describe('progress', () => {
  it('ignores checkboxes in fenced code', () => {
    expect(computeChecklistProgress('- [x] feito\n- [ ] falta\n```\n- [x] no code\n```')).toBe(50)
  })

  it('returns -1 when there are no checkboxes', () => {
    expect(computeChecklistProgress('texto')).toBe(-1)
  })

  it('extracts and de-duplicates wikilinks', () => {
    expect(extractWikilinks('[[SQL]] e [[Banco]] e [[SQL]]')).toEqual(['SQL', 'Banco'])
  })

  it('aggregates category progress', () => {
    expect(aggregateCategoryProgress([
      { path: 'a.md', id: 'a', titulo: 'A', categoria: 'Banco', tags: [], status: 'dominado', progresso: 100, proximaRevisao: null },
      { path: 'b.md', id: 'b', titulo: 'B', categoria: 'Banco', tags: [], status: 'em_andamento', progresso: 50, proximaRevisao: null },
    ])[0]).toEqual({ categoria: 'Banco', total: 2, progressoMedio: 75, dominados: 1 })
  })
})
