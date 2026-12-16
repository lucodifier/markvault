import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_THEME, THEME_STORAGE_KEY, applyTheme, initTheme, isThemeId, makeThemeStore, readStoredTheme } from './theme'

describe('theme store and persistence', () => {
  let storageData: Map<string, string>

  beforeEach(() => {
    storageData = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storageData.get(key) ?? null,
      setItem: (key: string, value: string) => { storageData.set(key, value) },
      removeItem: (key: string) => { storageData.delete(key) },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('validates allowed theme ids', () => {
    expect(isThemeId('dark')).toBe(true)
    expect(isThemeId('blue')).toBe(true)
    expect(isThemeId('light')).toBe(true)
    expect(isThemeId('sepia')).toBe(false)
    expect(isThemeId(null)).toBe(false)
  })

  it('falls back to default theme when storage is empty or invalid', () => {
    expect(readStoredTheme()).toBe(DEFAULT_THEME)
    storageData.set(THEME_STORAGE_KEY, 'unknown-theme')
    expect(readStoredTheme()).toBe(DEFAULT_THEME)
  })

  it('persists and restores selected theme across store instances', () => {
    const store = makeThemeStore()
    expect(store.getState().theme).toBe('dark')

    store.getState().setTheme('blue')
    expect(store.getState().theme).toBe('blue')
    expect(storageData.get(THEME_STORAGE_KEY)).toBe('blue')

    const reopened = makeThemeStore()
    expect(reopened.getState().theme).toBe('blue')

    reopened.getState().setTheme('light')
    expect(storageData.get(THEME_STORAGE_KEY)).toBe('light')
    expect(readStoredTheme()).toBe('light')
  })

  it('applies data-theme, colorScheme and theme-color meta tag on document', () => {
    const meta = { setAttribute: vi.fn() }
    const root = { dataset: {} as Record<string, string>, style: { colorScheme: '' } }
    vi.stubGlobal('document', {
      documentElement: root,
      querySelector: vi.fn(() => meta),
    })

    storageData.set(THEME_STORAGE_KEY, 'blue')
    expect(initTheme()).toBe('blue')
    expect(root.dataset.theme).toBe('blue')
    expect(root.style.colorScheme).toBe('dark')
    expect(meta.setAttribute).toHaveBeenCalledWith('content', '#0b1220')

    applyTheme('light')
    expect(root.dataset.theme).toBe('light')
    expect(root.style.colorScheme).toBe('light')
    expect(meta.setAttribute).toHaveBeenCalledWith('content', '#f3f5f8')
  })
})
