import { describe, expect, it } from 'vitest'
import {
  countVisibleElements,
  createDefaultExcalidrawContent,
  parseExcalidrawScene,
  replaceNthExcalidrawBlock,
} from './scene'

describe('excalidraw scene helpers', () => {
  it('creates and parses a valid default scene', () => {
    const raw = createDefaultExcalidrawContent()
    const parsed = parseExcalidrawScene(raw)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.scene.type).toBe('excalidraw')
      expect(parsed.scene.version).toBe(2)
      expect(parsed.scene.elements).toEqual([])
    }
  })

  it('rejects malformed or non-excalidraw JSON', () => {
    expect(parseExcalidrawScene('{bad').ok).toBe(false)
    expect(parseExcalidrawScene('[]').ok).toBe(false)
    expect(parseExcalidrawScene('{"type":"other","elements":[]}').ok).toBe(false)
    expect(parseExcalidrawScene('{"type":"excalidraw"}').ok).toBe(false)
  })

  it('counts only non-deleted elements', () => {
    const raw = JSON.stringify({
      type: 'excalidraw',
      version: 2,
      elements: [{ id: 'a' }, { id: 'b', isDeleted: true }, { id: 'c', isDeleted: false }],
    })
    expect(countVisibleElements(raw)).toBe(2)
  })

  it('replaces only the targeted excalidraw fenced block in markdown', () => {
    const doc = [
      '# Arquitetura',
      '',
      '```excalidraw',
      '{"type":"excalidraw","version":2,"elements":[{"id":"1"}]}',
      '```',
      '',
      'Texto entre diagramas.',
      '',
      '```excalidraw',
      '{"type":"excalidraw","version":2,"elements":[{"id":"2"}]}',
      '```',
      '',
    ].join('\n')

    const updated = replaceNthExcalidrawBlock(
      doc,
      1,
      '{\n  "type": "excalidraw",\n  "version": 2,\n  "elements": [{"id":"2-editado"}]\n}',
    )
    expect(updated).not.toBeNull()
    expect(updated).toContain('"elements":[{"id":"1"}]')
    expect(updated).toContain('"elements": [{"id":"2-editado"}]')
    expect(updated).toContain('Texto entre diagramas.')
    expect(replaceNthExcalidrawBlock(doc, 5, '{}')).toBeNull()
  })
})
