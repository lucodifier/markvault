export interface ExcalidrawSceneData {
  type: 'excalidraw'
  version: number
  source?: string
  elements: readonly Record<string, unknown>[]
  appState?: Record<string, unknown>
  files?: Record<string, unknown>
}

export type ParsedExcalidrawScene =
  | { ok: true; scene: ExcalidrawSceneData }
  | { ok: false; error: string }

export function createDefaultExcalidrawContent(): string {
  return `${JSON.stringify({
    type: 'excalidraw',
    version: 2,
    source: 'https://markvault.app',
    elements: [],
    appState: {
      gridSize: 20,
    },
    files: {},
  }, null, 2)}\n`
}

export function parseExcalidrawScene(raw: string): ParsedExcalidrawScene {
  const trimmed = raw.trim()
  if (!trimmed) {
    return {
      ok: true,
      scene: {
        type: 'excalidraw',
        version: 2,
        elements: [],
        appState: {},
        files: {},
      },
    }
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown> | null
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'O conteúdo JSON deve ser um objeto Excalidraw.' }
    }
    if (parsed.type !== undefined && parsed.type !== 'excalidraw') {
      return { ok: false, error: `Tipo de documento inválido: "${String(parsed.type)}". Esperado "excalidraw".` }
    }
    if (!Array.isArray(parsed.elements)) {
      return { ok: false, error: 'O JSON Excalidraw precisa conter um array "elements".' }
    }
    return {
      ok: true,
      scene: {
        type: 'excalidraw',
        version: typeof parsed.version === 'number' ? parsed.version : 2,
        source: typeof parsed.source === 'string' ? parsed.source : undefined,
        elements: parsed.elements as readonly Record<string, unknown>[],
        appState: parsed.appState && typeof parsed.appState === 'object' && !Array.isArray(parsed.appState)
          ? parsed.appState as Record<string, unknown>
          : {},
        files: parsed.files && typeof parsed.files === 'object' && !Array.isArray(parsed.files)
          ? parsed.files as Record<string, unknown>
          : {},
      },
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'JSON inválido.',
    }
  }
}

export function countVisibleElements(raw: string): number {
  const parsed = parseExcalidrawScene(raw)
  if (!parsed.ok) return 0
  return parsed.scene.elements.filter(el => !el.isDeleted).length
}

const FENCE_RE = /^([ ]{0,3})(`{3,}|~{3,})excalidraw(?:\s.*)?$/i

/**
 * Replaces the Nth (0-based) fenced `excalidraw` code block in a Markdown document
 * while preserving surrounding text and line endings.
 */
export function replaceNthExcalidrawBlock(markdown: string, targetIndex: number, nextJson: string): string | null {
  if (targetIndex < 0) return null
  const newline = markdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = markdown.split(/\r?\n/)
  let currentIndex = -1
  let inBlock = false
  let fenceChar = ''
  let fenceLen = 0
  let bodyStart = -1

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!inBlock) {
      const match = FENCE_RE.exec(line)
      if (match) {
        inBlock = true
        fenceChar = match[2][0]
        fenceLen = match[2].length
        currentIndex += 1
        bodyStart = i + 1
      }
      continue
    }

    const trimmed = line.trimStart()
    const isClosing = trimmed.startsWith(fenceChar.repeat(fenceLen))
      && trimmed.slice(fenceLen).replace(new RegExp(`^\\${fenceChar}*`), '').trim() === ''
    if (isClosing) {
      if (currentIndex === targetIndex) {
        const normalizedBody = nextJson.replace(/\r?\n/g, newline).replace(/(?:\r?\n)+$/, '')
        const replacementLines = normalizedBody ? normalizedBody.split(newline) : []
        const updated = [
          ...lines.slice(0, bodyStart),
          ...replacementLines,
          ...lines.slice(i),
        ]
        return updated.join(newline)
      }
      inBlock = false
    }
  }
  return null
}
