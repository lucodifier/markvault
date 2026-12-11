export interface Flashcard { index: number; question: string; answer: string }

export function extractFlashcards(markdownBody: string): Flashcard[] {
  const cards: Flashcard[] = []
  const re = /^>\s*\*\*P:\*\*\s*(.+(?:\n>\s*(?!\*\*R:\*\*)[^\n]*)*)\n>\s*\*\*R:\*\*\s*(.+(?:\n>\s*(?!\*\*P:\*\*)[^\n]*)*)/gm
  for (const match of markdownBody.matchAll(re)) {
    const question = match[1].replace(/\n>\s?/g, '\n').trim()
    const answer = match[2].replace(/\n>\s?/g, '\n').trim()
    cards.push({ index: cards.length + 1, question, answer })
  }
  return cards
}
