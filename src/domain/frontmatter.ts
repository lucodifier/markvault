import yaml from 'js-yaml'
import type { TopicFrontmatter } from './types'

const today = () => new Date().toISOString().slice(0, 10)

export function defaultTopicFrontmatter(fallbackPath: string): TopicFrontmatter {
  const name = fallbackPath.split('/').pop()?.replace(/\.md$/i, '') || 'Novo tópico'
  const date = today()
  return {
    id: name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || crypto.randomUUID(),
    titulo: name,
    categoria: 'Geral',
    tags: [],
    status: 'quero_estudar',
    progresso: 0,
    conexoes: [],
    fontes: [],
    revisao: { algoritmo: 'sm2', intervalo_dias: 0, fator_facilidade: 2.5, repeticoes: 0, proxima_revisao: null },
    criado_em: date,
    atualizado_em: date,
  }
}

export function parseTopicMarkdown(raw: string, fallbackPath: string): { frontmatter: TopicFrontmatter; body: string } {
  const match = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/)
  const defaults = defaultTopicFrontmatter(fallbackPath)
  let parsed: Record<string, unknown> = {}
  if (match) {
    try {
      const value = yaml.load(match[1])
      if (value && typeof value === 'object') parsed = value as Record<string, unknown>
    } catch { parsed = {} }
  }
  const revisao = parsed.revisao && typeof parsed.revisao === 'object'
    ? parsed.revisao as Record<string, unknown>
    : {}
  const progress = typeof parsed.progresso === 'number' ? Math.max(0, Math.min(100, Math.round(parsed.progresso))) : defaults.progresso
  const statusValues = ['quero_estudar', 'em_andamento', 'revisando', 'dominado', 'pausado']
  const status = statusValues.includes(String(parsed.status)) ? parsed.status as TopicFrontmatter['status'] : defaults.status
  const frontmatter: TopicFrontmatter = {
    ...defaults,
    ...parsed,
    id: typeof parsed.id === 'string' ? parsed.id : defaults.id,
    titulo: typeof parsed.titulo === 'string' ? parsed.titulo : defaults.titulo,
    categoria: typeof parsed.categoria === 'string' ? parsed.categoria : defaults.categoria,
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
    status,
    progresso: progress,
    conexoes: Array.isArray(parsed.conexoes) ? parsed.conexoes.map(String) : [],
    fontes: Array.isArray(parsed.fontes) ? parsed.fontes as TopicFrontmatter['fontes'] : [],
    revisao: {
      algoritmo: 'sm2',
      intervalo_dias: typeof revisao.intervalo_dias === 'number' ? revisao.intervalo_dias : 0,
      fator_facilidade: typeof revisao.fator_facilidade === 'number' ? revisao.fator_facilidade : 2.5,
      repeticoes: typeof revisao.repeticoes === 'number' ? revisao.repeticoes : 0,
      proxima_revisao: typeof revisao.proxima_revisao === 'string' ? revisao.proxima_revisao : null,
    },
  }
  return { frontmatter, body: match ? raw.slice(match[0].length).replace(/^\r?\n/, '') : raw }
}

export function serializeTopicMarkdown(frontmatter: TopicFrontmatter, body: string): string {
  const yamlText = yaml.dump(frontmatter, { lineWidth: -1, noRefs: true, sortKeys: false })
  return `---\n${yamlText.trimEnd()}\n---\n${body.replace(/^\r?\n/, '')}`
}
