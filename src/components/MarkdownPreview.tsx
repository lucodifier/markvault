import { Children, isValidElement, useEffect, useMemo, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import { MermaidDiagram } from './MermaidDiagram'
import { ExcalidrawDiagram, ExcalidrawEmbeddedFile } from './excalidraw/ExcalidrawDiagram'
import { replaceNthExcalidrawBlock } from '../excalidraw/scene'
import remarkGfm from 'remark-gfm'
import remarkBreaks from 'remark-breaks'
import { storage } from '../storage/LocalFilesystemProvider'
import { isDocumentFile, isExcalidrawFile, isMarkdown, resolveRelative, type FileEntry } from '../storage/types'
import { useWorkspace } from '../stores/workspaceStore'
import { preprocessWikilinksForMarkdown, resolveWikilinkTarget, type FileCandidate } from '../graph/parser'

function LocalImage({ source, alt, document, workspacePath }: { source?: string; alt?: string; document: string; workspacePath: string }) {
  const [url, setUrl] = useState<string>()
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let alive = true
    setUrl(undefined); setError(undefined)
    const path = source && resolveRelative(document, source)
    if (source?.startsWith('https://')) setUrl(source)
    else if (path) storage.readAsset(path, workspacePath).then(value => { if (alive) setUrl(value) }).catch(e => { if (alive) setError(String(e)) })
    else setError('Caminho de imagem não permitido')
    return () => { alive = false }
  }, [source, document, workspacePath])
  if (error) return <span className="image-error" title={error}>Imagem indisponível: {alt || source}</span>
  if (!url) return <span className="muted">Carregando imagem…</span>
  return <>
    <img src={url} alt={alt || ''} loading="lazy" className="clickable-image" title="Clique para ampliar" onClick={() => setOpen(true)} />
    {open && <Dialog.Root open onOpenChange={v => { if (!v) setOpen(false) }}><Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content className="diagram-viewer" aria-describedby={undefined}>
        <Dialog.Title className="sr-only">{alt || 'Imagem ampliada'}</Dialog.Title>
        <div className="diagram-toolbar">
          <span className="diagram-zoom">{alt || source}</span>
          <span className="diagram-help">Esc fecha</span>
          <Dialog.Close className="icon-button" aria-label="Fechar"><X size={18} /></Dialog.Close>
        </div>
        <div className="diagram-scroll" onClick={() => setOpen(false)}>
          <img src={url} alt={alt || ''} className="image-viewer-img" onClick={e => e.stopPropagation()} />
        </div>
      </Dialog.Content>
    </Dialog.Portal></Dialog.Root>}
  </>
}

function flattenMarkdownCandidates(filesByWorkspace: Record<string, FileEntry[]>): FileCandidate[] {
  const result: FileCandidate[] = []
  const visit = (workspacePath: string, entries: FileEntry[]) => {
    for (const entry of entries) {
      if (entry.directory) visit(workspacePath, entry.children)
      else if (isMarkdown(entry.path)) result.push({ workspacePath, path: entry.path })
    }
  }
  for (const [wsPath, entries] of Object.entries(filesByWorkspace)) {
    visit(wsPath, entries)
  }
  return result
}

export function MarkdownPreview({ content, path, workspacePath }: { content: string; path: string; workspacePath: string }) {
  const open = useWorkspace(s => s.openDocument)
  const edit = useWorkspace(s => s.edit)
  const create = useWorkspace(s => s.create)
  const filesByWorkspace = useWorkspace(s => s.filesByWorkspace)
  const candidates = useMemo(() => flattenMarkdownCandidates(filesByWorkspace), [filesByWorkspace])
  const processedContent = useMemo(() => preprocessWikilinksForMarkdown(content), [content])
  let excalidrawBlockIndex = 0
  return <article className="prose"><ReactMarkdown
    remarkPlugins={[remarkGfm, remarkBreaks]}
    urlTransform={url => (url.startsWith('wikilink://') ? url : defaultUrlTransform(url))}
    components={{
    pre: ({ children }) => {
      const child = Children.toArray(children)[0]
      const className = isValidElement<{ className?: string }>(child) ? (child.props.className ?? '') : ''
      const isDiagram = /language-(?:mermaid|excalidraw)/.test(className)
      return isDiagram ? <>{children}</> : <pre>{children}</pre>
    },
    code: ({ className, children }) => {
      if (/language-mermaid/.test(className ?? '')) {
        return <MermaidDiagram source={String(children).replace(/\n$/, '')} />
      }
      if (/language-excalidraw/.test(className ?? '')) {
        const blockIndex = excalidrawBlockIndex++
        const source = String(children).replace(/\n$/, '')
        return (
          <ExcalidrawDiagram
            source={source}
            title={`Desenho ${blockIndex + 1}`}
            onSaveBlock={nextJson => {
              const latest = useWorkspace.getState().document?.content ?? content
              const updated = replaceNthExcalidrawBlock(latest, blockIndex, nextJson)
              if (updated !== null) edit(updated)
            }}
          />
        )
      }
      return <code className={className}>{children}</code>
    },
    img: ({ src, alt }) => {
      const relative = src ? resolveRelative(path, src) : null
      if (relative && isExcalidrawFile(relative)) {
        return (
          <ExcalidrawEmbeddedFile
            filePath={relative}
            workspacePath={workspacePath}
            alt={alt}
            onOpenFile={() => void open(relative, workspacePath)}
          />
        )
      }
      return <LocalImage source={src} alt={alt} document={path} workspacePath={workspacePath} />
    },
    a: ({ href, children }) => {
      if (href?.startsWith('wikilink://')) {
        const rawTarget = decodeURIComponent(href.slice('wikilink://'.length))
        const hit = resolveWikilinkTarget(rawTarget, path, workspacePath, candidates)
        return (
          <a
            href={href}
            className={hit ? 'wikilink' : 'wikilink wikilink-unresolved'}
            title={hit ? `Abrir nota: ${hit.path}` : `Nota "${rawTarget}" ainda não existe — clique para criar`}
            onClick={event => {
              event.preventDefault()
              if (hit) {
                void open(hit.path, hit.workspacePath)
              } else {
                const cleanName = rawTarget.split('#')[0].replaceAll('\\', '/').replace(/^\.?\//, '').trim()
                if (!cleanName) return
                const fileName = cleanName.split('/').pop() ?? cleanName
                const newPath = /\.md$/i.test(fileName) ? fileName : `${fileName}.md`
                const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''
                const targetPath = cleanName.includes('/') ? (/\.md$/i.test(cleanName) ? cleanName : `${cleanName}.md`) : `${dir}${newPath}`
                const title = fileName.replace(/\.md$/i, '')
                void create(targetPath, false, workspacePath, `# ${title}\n\n`)
              }
            }}
          >
            {children}
          </a>
        )
      }
      return <a href={href} onClick={event => {
        if (!href) { event.preventDefault(); return }
        if (href.startsWith('#')) return
        event.preventDefault()
        const relative = resolveRelative(path, href)
        if (relative && isDocumentFile(relative)) void open(relative, workspacePath)
        else if (relative) void storage.openAttachment(relative, workspacePath).catch(e => useWorkspace.setState({ error: String(e) }))
        else if (/^https?:\/\/|^mailto:/i.test(href)) void storage.openExternal(href).catch(e => useWorkspace.setState({ error: String(e) }))
        else useWorkspace.setState({ error: 'O link deve apontar para um arquivo do workspace ou um endereço web permitido.' })
      }}>{children}</a>
    },
  }}>{processedContent}</ReactMarkdown></article>
}
