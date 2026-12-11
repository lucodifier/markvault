import type { TopicFrontmatter } from '../domain/types'

export function TopicHeader({ frontmatter, onChange }: { frontmatter: TopicFrontmatter; onChange: (value: Partial<TopicFrontmatter>) => void }) {
  return <header className="topic-header"><input aria-label="Título" value={frontmatter.titulo} onChange={e => onChange({ titulo: e.target.value })} /><select aria-label="Status" value={frontmatter.status} onChange={e => onChange({ status: e.target.value as TopicFrontmatter['status'] })}><option value="quero_estudar">Quero estudar</option><option value="em_andamento">Em andamento</option><option value="revisando">Revisando</option><option value="dominado">Dominado</option><option value="pausado">Pausado</option></select><input aria-label="Progresso" type="range" min="0" max="100" value={frontmatter.progresso} onChange={e => onChange({ progresso: Number(e.target.value) })} /><output>{frontmatter.progresso}%</output></header>
}
