import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ExternalLink, Maximize2, Pencil, Save, X } from 'lucide-react'
import { parseExcalidrawScene } from '../../excalidraw/scene'
import { storage } from '../../storage/LocalFilesystemProvider'
import { getThemeOption, useTheme } from '../../stores/theme'

const LazyModalCanvas = lazy(async () => {
  await import('@excalidraw/excalidraw/index.css')
  const mod = await import('@excalidraw/excalidraw')
  return {
    default: function ModalExcalidrawCanvas({
      initialData,
      theme,
      onChangeJson,
    }: {
      initialData: Record<string, unknown>
      theme: 'dark' | 'light'
      onChangeJson: (json: string) => void
    }) {
      const { Excalidraw, serializeAsJSON } = mod
      return (
        <Excalidraw
          theme={theme}
          initialData={initialData as never}
          onChange={(elements, appState, files) => {
            onChangeJson(serializeAsJSON(elements, appState, files, 'local'))
          }}
        />
      )
    },
  }
})

async function renderSceneToSvg(raw: string, isDark: boolean): Promise<string> {
  const parsed = parseExcalidrawScene(raw)
  if (!parsed.ok) throw new Error(parsed.error)
  const visible = parsed.scene.elements.filter(el => !el.isDeleted)
  if (!visible.length) {
    return ''
  }
  const { exportToSvg } = await import('@excalidraw/excalidraw')
  const svg = await exportToSvg({
    elements: parsed.scene.elements as never,
    appState: {
      ...(parsed.scene.appState ?? {}),
      exportWithDarkMode: isDark,
      exportBackground: false,
    } as never,
    files: (parsed.scene.files ?? {}) as never,
    exportPadding: 16,
  })
  return new XMLSerializer().serializeToString(svg)
}

export function ExcalidrawDiagram({
  source,
  title,
  onSaveBlock,
  onOpenFile,
}: {
  source: string
  title?: string
  onSaveBlock?: (nextJson: string) => void
  onOpenFile?: () => void
}) {
  const themeId = useTheme(s => s.theme)
  const isDark = getThemeOption(themeId).isDark
  const [svg, setSvg] = useState<string | null>(null)
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const draftJsonRef = useRef(source)

  useEffect(() => {
    draftJsonRef.current = source
  }, [source])

  useEffect(() => {
    let alive = true
    setSvg(null)
    setError(undefined)
    const timer = setTimeout(() => {
      renderSceneToSvg(source, isDark)
        .then(result => { if (alive) setSvg(result) })
        .catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)) })
    }, 120)
    return () => { alive = false; clearTimeout(timer) }
  }, [source, isDark])

  const parsed = parseExcalidrawScene(source)

  if (error) {
    return (
      <div className="mermaid-error" role="alert">
        <strong>Desenho Excalidraw inválido</strong>
        <pre>{error}</pre>
      </div>
    )
  }

  if (svg === null) {
    return <div className="mermaid-diagram muted">Renderizando desenho Excalidraw…</div>
  }

  const openModal = (startEditing: boolean) => {
    draftJsonRef.current = source
    setEditing(startEditing)
    setOpen(true)
  }

  return (
    <>
      <div
        className="mermaid-diagram excalidraw-diagram clickable"
        role="button"
        tabIndex={0}
        title={onSaveBlock ? 'Clique para ampliar ou editar' : 'Clique para ampliar'}
        aria-label={title ? `Desenho ${title}` : 'Ampliar desenho Excalidraw'}
        onClick={() => openModal(false)}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openModal(false)
          }
        }}
      >
        <span className="mermaid-hint">
          {onSaveBlock ? <><Pencil size={12} />Ampliar / Editar</> : <><Maximize2 size={13} />Ampliar</>}
        </span>
        {svg ? (
          <div className="mermaid-inline excalidraw-inline" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          <div className="excalidraw-empty-inline muted">
            Desenho vazio — clique para {onSaveBlock ? 'desenhar' : 'abrir'}
          </div>
        )}
      </div>

      {open && (
        <Dialog.Root open onOpenChange={v => { if (!v) { setOpen(false); setEditing(false) } }}>
          <Dialog.Portal>
            <Dialog.Overlay className="modal-overlay" />
            <Dialog.Content className="diagram-viewer excalidraw-modal" aria-describedby={undefined}>
              <Dialog.Title className="sr-only">{title || 'Desenho Excalidraw'}</Dialog.Title>
              <div className="diagram-toolbar">
                <span className="diagram-zoom">{title || 'Desenho Excalidraw'}</span>
                <div className="diagram-toolbar-actions">
                  {onSaveBlock && !editing && (
                    <button type="button" className="primary" onClick={() => setEditing(true)}>
                      <Pencil size={14} /> Editar desenho
                    </button>
                  )}
                  {onSaveBlock && editing && (
                    <button
                      type="button"
                      className="primary"
                      onClick={() => {
                        onSaveBlock(draftJsonRef.current)
                        setEditing(false)
                        setOpen(false)
                      }}
                    >
                      <Save size={14} /> Aplicar na nota
                    </button>
                  )}
                  {onOpenFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false)
                        onOpenFile()
                      }}
                    >
                      <ExternalLink size={14} /> Abrir arquivo
                    </button>
                  )}
                </div>
                <span className="diagram-help">Esc fecha</span>
                <Dialog.Close className="icon-button" aria-label="Fechar"><X size={18} /></Dialog.Close>
              </div>
              {editing && parsed.ok ? (
                <div className="excalidraw-modal-canvas">
                  <Suspense fallback={<div className="excalidraw-loading muted">Carregando editor Excalidraw…</div>}>
                    <LazyModalCanvas
                      initialData={{
                        elements: parsed.scene.elements,
                        appState: parsed.scene.appState,
                        files: parsed.scene.files,
                        scrollToContent: parsed.scene.elements.length > 0,
                      }}
                      theme={isDark ? 'dark' : 'light'}
                      onChangeJson={json => { draftJsonRef.current = json }}
                    />
                  </Suspense>
                </div>
              ) : (
                <div className="diagram-scroll" onClick={() => setOpen(false)}>
                  <div className="diagram-stage" onClick={e => e.stopPropagation()}>
                    {svg ? (
                      <div className="diagram-svg" dangerouslySetInnerHTML={{ __html: svg }} />
                    ) : (
                      <p className="muted">Este desenho ainda não possui elementos.</p>
                    )}
                  </div>
                </div>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </>
  )
}

export function ExcalidrawEmbeddedFile({
  filePath,
  workspacePath,
  alt,
  onOpenFile,
}: {
  filePath: string
  workspacePath: string
  alt?: string
  onOpenFile(): void
}) {
  const [content, setContent] = useState<string>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let alive = true
    setContent(undefined)
    setError(undefined)
    storage.readFile(filePath, workspacePath)
      .then(snap => { if (alive) setContent(snap.content) })
      .catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)) })
    return () => { alive = false }
  }, [filePath, workspacePath])

  if (error) {
    return <span className="image-error" title={error}>Desenho indisponível: {alt || filePath}</span>
  }
  if (content === undefined) {
    return <span className="muted">Carregando desenho…</span>
  }
  return <ExcalidrawDiagram source={content} title={alt || filePath} onOpenFile={onOpenFile} />
}
