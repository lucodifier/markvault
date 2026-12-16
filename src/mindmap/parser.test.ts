import { describe, expect, it } from 'vitest'
import { createDefaultMindMap, isMindMapContent, parseMindMap, serializeMindMap } from './parser'

describe('mindmap parser', () => {
  it('detects mindmap frontmatter cleanly', () => {
    expect(isMindMapContent(createDefaultMindMap('Projeto'))).toBe(true)
    expect(isMindMapContent('---\ntitle: Nota normal\n---\n\n# Olá')).toBe(false)
    expect(isMindMapContent('# Apenas um markdown')).toBe(false)
  })

  it('round-trips hierarchy, linked .md notes, colors, collapsed state, and UTF-8', () => {
    const source = [
      '---',
      'markvault: mindmap',
      'layout: right',
      '---',
      '',
      '# Arquitetura 🌱',
      '',
      '- Frontend <!-- mv:color=sage -->',
      '  - [Guia de Estilos (v2)](docs/guia%20estilos%20%28v2%29.md)',
      '  - Subtópico colapsado <!-- mv:collapsed=true -->',
      '    - Item interno',
      '- Backend <!-- mv:color=sky -->',
      '  - [Storage](../storage/spec.md)',
      '',
    ].join('\n')

    const parsed = parseMindMap(source)
    expect(parsed.layout).toBe('right')
    expect(parsed.root.text).toBe('Arquitetura 🌱')
    expect(parsed.root.children).toHaveLength(2)

    const frontend = parsed.root.children[0]
    expect(frontend.text).toBe('Frontend')
    expect(frontend.color).toBe('sage')
    expect(frontend.children[0].text).toBe('Guia de Estilos (v2)')
    expect(frontend.children[0].notePath).toBe('docs/guia estilos (v2).md')
    expect(frontend.children[1].collapsed).toBe(true)
    expect(frontend.children[1].children[0].text).toBe('Item interno')

    const backend = parsed.root.children[1]
    expect(backend.color).toBe('sky')
    expect(backend.children[0].notePath).toBe('../storage/spec.md')

    const serialized = serializeMindMap(parsed)
    expect(serialized).toBe(source)
  })

  it('falls back to filename when root heading is missing', () => {
    const parsed = parseMindMap('---\nmarkvault: mindmap\n---\n\n- Primeiro ramo\n', 'Ideias.map.md')
    expect(parsed.root.text).toBe('Ideias')
    expect(parsed.root.children[0].text).toBe('Primeiro ramo')
  })
})
