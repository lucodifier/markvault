import { describe, expect, it } from 'vitest'
import { parseTopicMarkdown, serializeTopicMarkdown } from './frontmatter'

describe('Frontmatter', () => {
  it('fills safe defaults without changing body', () => {
    const parsed = parseTopicMarkdown('# Minha nota\n\nTexto', 'caderno.md')
    expect(parsed.frontmatter.status).toBe('quero_estudar')
    expect(parsed.body).toBe('# Minha nota\n\nTexto')
  })

  it('round-trips frontmatter and preserves extra fields', () => {
    const { frontmatter, body } = parseTopicMarkdown('---\nid: teste\ntitulo: Teste\nextra: manter\nstatus: em_andamento\n---\nCorpo', 'fallback.md')
    const serialized = serializeTopicMarkdown({ ...frontmatter, tags: ['a'] }, body)
    const result = parseTopicMarkdown(serialized, 'fallback.md')
    expect(result.frontmatter.extra).toBe('manter')
    expect(result.frontmatter.status).toBe('em_andamento')
    expect(result.body).toBe('Corpo')
  })
})
