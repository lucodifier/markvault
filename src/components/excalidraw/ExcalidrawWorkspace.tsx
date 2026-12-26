import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Code2 } from 'lucide-react'
import { parseExcalidrawScene } from '../../excalidraw/scene'
import { getThemeOption, useTheme } from '../../stores/theme'
import { MarkdownEditor } from '../MarkdownEditor'

export type ExcalidrawViewMode = 'canvas' | 'json'

const LazyExcalidrawCanvas = lazy(async () => {
  await import('@excalidraw/excalidraw/index.css')
  const mod = await import('@excalidraw/excalidraw')
  return {
    default: function ExcalidrawCanvasInner({
      initialData,
      theme,
      viewOnly,
      onSceneChange,
    }: {
      initialData: Record<string, unknown>
      theme: 'dark' | 'light'
      viewOnly: boolean
      onSceneChange: (json: string, signature: string) => void
    }) {
      const { Excalidraw, serializeAsJSON } = mod
      return (
        <Excalidraw
          theme={theme}
          viewModeEnabled={viewOnly}
          initialData={initialData as never}
          onChange={(elements, appState, files) => {
            const signature = JSON.stringify({
              elements: elements.map(el => ({ id: el.id, version: el.version, versionNonce: el.versionNonce, isDeleted: el.isDeleted })),
              bg: appState.viewBackgroundColor,
              grid: appState.gridSize,
              files: Object.keys(files ?? {}).sort(),
            })
            const json = `${serializeAsJSON(elements, appState, files, 'local')}\n`
            onSceneChange(json, signature)
          }}
        />
      )
    },
  }
})

function sceneSignature(raw: string): string {
  const parsed = parseExcalidrawScene(raw)
  if (!parsed.ok) return ''
  const appState = parsed.scene.appState ?? {}
  return JSON.stringify({
    elements: parsed.scene.elements.map(el => ({
      id: el.id,
      version: el.version,
      versionNonce: el.versionNonce,
      isDeleted: el.isDeleted,
    })),
    bg: appState.viewBackgroundColor ?? '#ffffff',
    grid: appState.gridSize ?? null,
    files: Object.keys(parsed.scene.files ?? {}).sort(),
  })
}

export function ExcalidrawWorkspace({
  workspacePath,
  path,
  content,
  viewMode,
  disabled,
  onChangeContent,
  onSwitchView,
}: {
  workspacePath: string
  path: string
  content: string
  viewMode: ExcalidrawViewMode
  disabled: boolean
  onChangeContent(next: string): void
  onSwitchView(mode: ExcalidrawViewMode): void
}) {
  const themeId = useTheme(s => s.theme)
  const isDark = getThemeOption(themeId).isDark
  const parsed = useMemo(() => parseExcalidrawScene(content), [content])
  const [canvasKey, setCanvasKey] = useState(0)
  const lastSignatureRef = useRef<string>(sceneSignature(content))
  const lastExternalContentRef = useRef<string>(content)

  // If content changed externally (e.g. edited in JSON tab or reloaded from disk), remount canvas.
  useEffect(() => {
    if (content !== lastExternalContentRef.current) {
      lastExternalContentRef.current = content
      lastSignatureRef.current = sceneSignature(content)
      setCanvasKey(k => k + 1)
    }
  }, [content])

  if (viewMode === 'json') {
    return (
      <div className="document-area mode-markdown">
        <section className="source-pane">
          <div className="pane-label">JSON<span>.excalidraw</span></div>
          <MarkdownEditor
            key={`${workspacePath}:${path}:json`}
            value={content}
            onChange={onChangeContent}
            disabled={disabled}
          />
        </section>
      </div>
    )
  }

  if (!parsed.ok) {
    return (
      <div className="excalidraw-error-state">
        <div className="mermaid-error" role="alert">
          <strong>Arquivo Excalidraw inválido</strong>
          <pre>{parsed.error}</pre>
        </div>
        <button type="button" className="primary" onClick={() => onSwitchView('json')}>
          <Code2 size={15} /> Abrir JSON para corrigir
        </button>
      </div>
    )
  }

  const initialData = {
    elements: parsed.scene.elements,
    appState: parsed.scene.appState,
    files: parsed.scene.files,
    scrollToContent: parsed.scene.elements.length > 0,
  }

  return (
    <div className="excalidraw-workspace">
      <Suspense fallback={<div className="excalidraw-loading muted">Carregando editor Excalidraw…</div>}>
        <LazyExcalidrawCanvas
          key={`${workspacePath}:${path}:${canvasKey}`}
          initialData={initialData}
          theme={isDark ? 'dark' : 'light'}
          viewOnly={disabled}
          onSceneChange={(json, signature) => {
            if (signature === lastSignatureRef.current) return
            lastSignatureRef.current = signature
            lastExternalContentRef.current = json
            onChangeContent(json)
          }}
        />
      </Suspense>
    </div>
  )
}
