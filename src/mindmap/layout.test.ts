import { describe, expect, it } from 'vitest'
import { computeMindMapLayout } from './layout'
import { parseMindMap } from './parser'

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

describe('mindmap auto-layout', () => {
  const sample = [
    '---',
    'markvault: mindmap',
    'layout: bilateral',
    '---',
    '',
    '# Mapa Completo',
    '',
    '- Ramo 1 <!-- mv:color=sage -->',
    '  - Item 1.1',
    '  - Item 1.2',
    '    - Detalhe 1.2.1',
    '- Ramo 2 <!-- mv:color=sky -->',
    '  - [Nota Vinculada](docs/nota.md)',
    '- Ramo 3 <!-- mv:color=amber -->',
    '  - Item 3.1',
    '- Ramo 4 <!-- mv:color=rose -->',
    '  - Item 4.1',
    '',
  ].join('\n')

  it('produces collision-free bilateral layout with balanced left/right branches', () => {
    const doc = parseMindMap(sample)
    const result = computeMindMapLayout(doc)

    const left = result.nodes.filter(n => n.side === 'left')
    const right = result.nodes.filter(n => n.side === 'right')
    expect(left.length).toBeGreaterThan(0)
    expect(right.length).toBeGreaterThan(0)
    expect(result.edges).toHaveLength(result.nodes.length - 1)

    for (let i = 0; i < result.nodes.length; i += 1) {
      for (let j = i + 1; j < result.nodes.length; j += 1) {
        expect(overlaps(result.nodes[i], result.nodes[j])).toBe(false)
      }
    }
  })

  it('places all non-root nodes on the right in right-only layout', () => {
    const doc = parseMindMap(sample)
    doc.layout = 'right'
    const result = computeMindMapLayout(doc)
    expect(result.nodes.filter(n => n.side === 'left')).toHaveLength(0)
    expect(result.nodes.filter(n => n.side === 'right').length).toBe(result.nodes.length - 1)
  })

  it('hides descendants of collapsed branches and reports hiddenChildrenCount', () => {
    const doc = parseMindMap(sample)
    doc.root.children[0].collapsed = true
    const result = computeMindMapLayout(doc)
    const branch1 = result.nodes.find(n => n.node.text === 'Ramo 1')
    expect(branch1?.hiddenChildrenCount).toBe(3)
    expect(result.nodes.some(n => n.node.text === 'Item 1.1')).toBe(false)
  })
})
