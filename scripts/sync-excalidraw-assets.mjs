import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'node_modules/@excalidraw/excalidraw/dist/prod/fonts')
const target = resolve(root, 'public/excalidraw-assets/fonts')

if (!existsSync(source)) {
  console.warn('[sync-excalidraw-assets] Fonte Excalidraw não encontrada em node_modules.')
  process.exit(0)
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
cpSync(source, target, { recursive: true })
