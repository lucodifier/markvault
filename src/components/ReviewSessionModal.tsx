import { useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { TopicDocument } from '../domain/types'
import { extractFlashcards } from '../domain/flashcards'
import type { ReviewRating } from '../domain/sm2'
import { calculateNextReview } from '../domain/sm2'

export function ReviewSessionModal({ topic, open, onClose, onReview }: { topic: TopicDocument | null; open: boolean; onClose: () => void; onReview: (rating: ReviewRating) => void }) {
  const cards = topic ? extractFlashcards(topic.body) : []
  const [card, setCard] = useState(0)
  const [revealed, setRevealed] = useState(false)
  useEffect(() => { setCard(0); setRevealed(false) }, [topic?.path])
  const today = new Date().toISOString().slice(0, 10)
  return <Dialog.Root open={open} onOpenChange={value => !value && onClose()}>
    <Dialog.Portal><Dialog.Overlay className="dialog-backdrop" /><Dialog.Content className="dialog review-dialog">
      <Dialog.Title>Revisão: {topic?.frontmatter.titulo}</Dialog.Title>
      <Dialog.Close className="dialog-close" aria-label="Fechar"><X size={16} /></Dialog.Close>
      {cards.length ? <div className="flashcard"><button onClick={() => setRevealed(v => !v)}><strong>{revealed ? cards[card]?.answer : cards[card]?.question}</strong><small>{revealed ? 'Resposta' : 'Clique para revelar'}</small></button></div> : <div className="review-content"><p>Revise a nota inteira e avalie sua retenção.</p></div>}
      {cards.length > 1 && <button onClick={() => { setCard(v => (v + 1) % cards.length); setRevealed(false) }}>Próximo flashcard</button>}
      <div className="review-ratings">{(['errei','dificil','bom','facil'] as const).map(rating => {
        const next = topic ? calculateNextReview(topic.frontmatter.revisao, rating, today) : null
        return <button key={rating} onClick={() => onReview(rating)}><strong>{rating === 'errei' ? 'Errei' : rating === 'dificil' ? 'Difícil' : rating === 'bom' ? 'Bom' : 'Fácil'}</strong><small>{next ? `${next.intervalo_dias} dia(s)` : ''}</small></button>
      })}</div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>
}
