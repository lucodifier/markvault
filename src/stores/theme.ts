import { create } from 'zustand'

export type ThemeId = 'dark' | 'blue' | 'light'

export interface ThemeOption {
  id: ThemeId
  label: string
  description: string
  themeColor: string
  isDark: boolean
  preview: {
    bg: string
    panel: string
    accent: string
    border: string
    text: string
  }
}

export const THEME_STORAGE_KEY = 'markvault:theme'
export const DEFAULT_THEME: ThemeId = 'dark'

export const THEMES: readonly ThemeOption[] = [
  {
    id: 'dark',
    label: 'Escuro',
    description: 'Grafite suave com acento sálvia',
    themeColor: '#15171b',
    isDark: true,
    preview: { bg: '#15171b', panel: '#191c22', accent: '#a9bf9e', border: '#292d35', text: '#d6d9e0' },
  },
  {
    id: 'blue',
    label: 'Azul',
    description: 'Azul-marinho profundo com acento celeste',
    themeColor: '#0b1220',
    isDark: true,
    preview: { bg: '#0b1220', panel: '#0f1829', accent: '#38bdf8', border: '#1c2b45', text: '#e6eef8' },
  },
  {
    id: 'light',
    label: 'Claro',
    description: 'Superfícies claras para leitura diurna',
    themeColor: '#f3f5f8',
    isDark: false,
    preview: { bg: '#f3f5f8', panel: '#ffffff', accent: '#2f6f52', border: '#dde2ea', text: '#1f2630' },
  },
] as const

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'dark' || value === 'blue' || value === 'light'
}

export function getThemeOption(theme: ThemeId): ThemeOption {
  return THEMES.find(item => item.id === theme) ?? THEMES[0]
}

export function readStoredTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    return isThemeId(raw) ? raw : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function writeStoredTheme(theme: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    /* Optional UI preference. */
  }
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document === 'undefined') return
  const option = getThemeOption(theme)
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = option.isDark ? 'dark' : 'light'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', option.themeColor)
}

export function initTheme(): ThemeId {
  const theme = readStoredTheme()
  applyTheme(theme)
  return theme
}

interface ThemeState {
  theme: ThemeId
  setTheme(theme: ThemeId): void
}

export function makeThemeStore(initial?: ThemeId) {
  const start = initial ?? readStoredTheme()
  return create<ThemeState>(set => ({
    theme: start,
    setTheme(theme) {
      if (!isThemeId(theme)) return
      writeStoredTheme(theme)
      applyTheme(theme)
      set({ theme })
    },
  }))
}

export const useTheme = makeThemeStore()
