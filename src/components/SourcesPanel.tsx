import type { TopicSource } from '../domain/types'

export function SourcesPanel({ sources, onChange }: { sources: TopicSource[]; onChange: (sources: TopicSource[]) => void }) {
  const add = () => onChange([...sources, { tipo: 'site', titulo: 'Nova fonte', url: '' }])
  return <aside className="sources-panel"><header><strong>Fontes</strong><button onClick={add}>Adicionar</button></header>{sources.map((source, index) => <div key={index}><input value={source.titulo} onChange={e => onChange(sources.map((v,i) => i === index ? { ...v, titulo: e.target.value } : v))} /><select value={source.tipo} onChange={e => onChange(sources.map((v,i) => i === index ? { ...v, tipo: e.target.value as TopicSource['tipo'] } : v))}><option value="site">Site</option><option value="video">Vídeo</option><option value="livro">Livro</option><option value="pdf">PDF</option></select><button onClick={() => onChange(sources.filter((_,i) => i !== index))}>Remover</button></div>)}</aside>
}
