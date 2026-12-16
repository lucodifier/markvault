import { describe, expect, it } from 'vitest'
import { extractExternalLinks, splitTextWithLinks } from './links'

describe('mindmap external links', () => {
  it('splits plain text and bare http/https URLs while trimming trailing punctuation', () => {
    const segments = splitTextWithLinks('Confira https://example.com/docs, e também http://localhost:3000/app.')
    expect(segments).toEqual([
      { type: 'text', value: 'Confira ' },
      { type: 'link', label: 'https://example.com/docs', url: 'https://example.com/docs' },
      { type: 'text', value: ',' },
      { type: 'text', value: ' e também ' },
      { type: 'link', label: 'http://localhost:3000/app', url: 'http://localhost:3000/app' },
      { type: 'text', value: '.' },
    ])
  })

  it('preserves balanced parentheses in URLs and strips unmatched closing ones', () => {
    const segments = splitTextWithLinks('(veja https://en.wikipedia.org/wiki/Mind_map_(example))')
    expect(segments).toEqual([
      { type: 'text', value: '(veja ' },
      { type: 'link', label: 'https://en.wikipedia.org/wiki/Mind_map_(example)', url: 'https://en.wikipedia.org/wiki/Mind_map_(example)' },
      { type: 'text', value: ')' },
    ])
  })

  it('supports markdown-formatted external links and extracts deduplicated chips', () => {
    const links = extractExternalLinks('Abrir [Whimsical](https://whimsical.com) ou https://whimsical.com')
    expect(links).toEqual([{ label: 'Whimsical', url: 'https://whimsical.com' }])
  })
})
