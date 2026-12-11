import { describe, expect, it } from 'vitest'
import { extractFlashcards } from './flashcards'

describe('flashcards', () => {
  it('extracts paired prompt and answer blocks', () => {
    const cards = extractFlashcards('> **P:** O que é SQL?\n> **R:** Uma linguagem de consulta.')
    expect(cards).toEqual([{ index: 1, question: 'O que é SQL?', answer: 'Uma linguagem de consulta.' }])
  })
  it('ignores non-pairs', () => {
    expect(extractFlashcards('texto')).toEqual([])
  })
})
