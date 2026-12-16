import { describe, expect, it } from 'vitest'
import { addChild, addSibling, deleteNode, indentNode, moveNode, outdentNode, toggleCollapse, updateNode } from './treeOps'
import type { MindMapNode } from './types'

function sampleRoot(): MindMapNode {
  return {
    id: 'root',
    text: 'Central',
    children: [
      {
        id: 'a',
        text: 'Ramo A',
        color: 'sage',
        children: [
          { id: 'a1', text: 'Filho A1', children: [] },
        ],
      },
      {
        id: 'b',
        text: 'Ramo B',
        color: 'sky',
        children: [],
      },
    ],
  }
}

describe('mindmap treeOps', () => {
  it('adds children, siblings, updates metadata, and deletes safely', () => {
    let root = sampleRoot()
    const added = addChild(root, 'b', { text: 'Filho B1', notePath: 'notas/b1.md' })
    root = added.root
    expect(root.children[1].children).toHaveLength(1)
    expect(root.children[1].children[0].notePath).toBe('notas/b1.md')

    const sib = addSibling(root, 'a', 'after', { text: 'Ramo Intermediário' })
    root = sib.root
    expect(root.children.map(c => c.text)).toEqual(['Ramo A', 'Ramo Intermediário', 'Ramo B'])

    root = updateNode(root, added.createdId, { notePath: undefined, text: 'Somente texto' })
    expect(root.children[2].children[0].notePath).toBeUndefined()
    expect(root.children[2].children[0].text).toBe('Somente texto')

    const removed = deleteNode(root, sib.createdId)
    expect(removed.root.children.map(c => c.id)).toEqual(['a', 'b'])
    expect(removed.nextFocusId).toBe('a')

    // Root cannot be deleted
    expect(deleteNode(removed.root, 'root').root.id).toBe('root')
  })

  it('supports Xiaomi Notes outliner indent and outdent', () => {
    let root = sampleRoot()
    root = indentNode(root, 'b')
    expect(root.children).toHaveLength(1)
    expect(root.children[0].children.map(c => c.id)).toEqual(['a1', 'b'])

    root = outdentNode(root, 'b')
    expect(root.children.map(c => c.id)).toEqual(['a', 'b'])
    expect(root.children[1].color).toBeTruthy()
  })

  it('reparents/reorders nodes and blocks cycles', () => {
    const root = sampleRoot()
    // Cycle: moving 'a' into its own child 'a1' must be a no-op
    expect(moveNode(root, 'a', 'a1', 'child')).toBe(root)

    // Move 'a1' to be a child of 'b'
    const moved = moveNode(root, 'a1', 'b', 'child')
    expect(moved.children[0].children).toHaveLength(0)
    expect(moved.children[1].children.map(c => c.id)).toEqual(['a1'])

    // Reorder 'b' before 'a'
    const reordered = moveNode(moved, 'b', 'a', 'before')
    expect(reordered.children.map(c => c.id)).toEqual(['b', 'a'])
  })

  it('toggles collapse only on nodes with children and expands when adding a child', () => {
    let root = sampleRoot()
    root = toggleCollapse(root, 'a')
    expect(root.children[0].collapsed).toBe(true)
    const { root: expanded } = addChild(root, 'a', { text: 'Novo' })
    expect(expanded.children[0].collapsed).toBeUndefined()
  })
})
