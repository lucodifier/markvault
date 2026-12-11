export type TopicStatus = 'quero_estudar' | 'em_andamento' | 'revisando' | 'dominado' | 'pausado'
export type SourceType = 'site' | 'video' | 'livro' | 'pdf'

export interface TopicSource {
  tipo: SourceType
  titulo: string
  url?: string
  caminhoLocal?: string
  timestamp?: string
}

export interface ReviewMetadata {
  algoritmo: 'sm2'
  intervalo_dias: number
  fator_facilidade: number
  repeticoes: number
  proxima_revisao: string | null
}

export interface TopicFrontmatter {
  id: string
  titulo: string
  categoria: string
  tags: string[]
  status: TopicStatus
  progresso: number
  conexoes: string[]
  fontes: TopicSource[]
  revisao: ReviewMetadata
  criado_em: string
  atualizado_em: string
  [key: string]: unknown
}

export interface TopicDocument {
  path: string
  frontmatter: TopicFrontmatter
  body: string
  revision: string
}

export interface TopicSummary {
  path: string
  id: string
  titulo: string
  categoria: string
  tags: string[]
  status: TopicStatus
  progresso: number
  proximaRevisao: string | null
}

export interface CategoryProgress {
  categoria: string
  total: number
  progressoMedio: number
  dominados: number
}
