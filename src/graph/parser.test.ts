import { describe, expect, it } from 'vitest'
import {
  extractFrontmatter,
  parseDocumentLinksAndTags,
  preprocessWikilinksForMarkdown,
  resolveWikilinkTarget,
} from './parser'

describe('graph parser', () => {
  it('extracts frontmatter tags from YAML arrays and lists', () => {
    const inline = `---\ntitle: Index\ntags: [claude, memoria/wiki, "Estudos"]\n---\n# Body`
    expect(extractFrontmatter(inline)).toEqual({
      tags: ['claude', 'memoria/wiki', 'estudos'],
      bodyStartLine: 4,
    })

    const list = `---\ntags:\n  - regras\n  - "#Arquitetura"\n---\nTexto`
    expect(extractFrontmatter(list)).toEqual({
      tags: ['regras', 'arquitetura'],
      bodyStartLine: 5,
    })
  })

  it('parses wikilinks, markdown links, and inline tags while ignoring code blocks and hex colors', () => {
    const content = [
      '---',
      'tags: [wiki]',
      '---',
      '# Indice Geral',
      'Veja [[CLAUDE]] e [[regras/estilo|Regras de Estilo]] e [[arquitetura#Camadas]].',
      'Link padrao: [Estudos](./estudos/ts.md) e externo [Google](https://google.com).',
      'Tags reais: #estudos #claude/regras, cor #ff00aa e #abc ignoradas.',
      '```md',
      '[[ignorado-no-bloco]] #tag-ignorada [x](./ignorado.md)',
      '```',
      'Inline `[[ignorado-inline]] #tag-inline` fora: [[ativo]].',
    ].join('\n')

    const parsed = parseDocumentLinksAndTags(content)
    expect(parsed.links.map(l => ({ kind: l.kind, target: l.target, alias: l.alias, heading: l.heading, line: l.line }))).toEqual([
      { kind: 'wikilink', target: 'CLAUDE', alias: undefined, heading: undefined, line: 5 },
      { kind: 'wikilink', target: 'regras/estilo', alias: 'Regras de Estilo', heading: undefined, line: 5 },
      { kind: 'wikilink', target: 'arquitetura', alias: undefined, heading: 'Camadas', line: 5 },
      { kind: 'markdown', target: './estudos/ts.md', alias: 'Estudos', heading: undefined, line: 6 },
      { kind: 'wikilink', target: 'ativo', alias: undefined, heading: undefined, line: 11 },
    ])
    expect(parsed.tags).toEqual(['claude/regras', 'estudos', 'wiki'])
  })

  it('resolves wikilink targets by exact path, relative path, suffix, and basename', () => {
    const candidates = [
      { workspacePath: '/vault', path: 'CLAUDE.md' },
      { workspacePath: '/vault', path: 'regras/estilo.md' },
      { workspacePath: '/vault', path: 'estudos/react/hooks.md' },
      { workspacePath: '/other', path: 'CLAUDE.md' },
    ]

    expect(resolveWikilinkTarget('CLAUDE', 'index.md', '/vault', candidates)).toEqual({
      workspacePath: '/vault',
      path: 'CLAUDE.md',
    })
    expect(resolveWikilinkTarget('react/hooks', 'index.md', '/vault', candidates)).toEqual({
      workspacePath: '/vault',
      path: 'estudos/react/hooks.md',
    })
    expect(resolveWikilinkTarget('hooks', 'index.md', '/vault', candidates)).toEqual({
      workspacePath: '/vault',
      path: 'estudos/react/hooks.md',
    })
    expect(resolveWikilinkTarget('inexistente', 'index.md', '/vault', candidates)).toBeNull()
  })

  it('rewrites wikilinks for markdown preview without touching code blocks or inline code', () => {
    const input = [
      'Veja [[CLAUDE]] e [[regras/estilo|Estilo]] e `[[nao-mexer]]`.',
      '```',
      '[[bloco-codigo]]',
      '```',
    ].join('\n')

    const output = preprocessWikilinksForMarkdown(input)
    expect(output).toContain('[CLAUDE](wikilink://CLAUDE)')
    expect(output).toContain('[Estilo](wikilink://regras%2Festilo)')
    expect(output).toContain('`[[nao-mexer]]`')
    expect(output).toContain('[[bloco-codigo]]')
  })
})
