import * as Dialog from '@radix-ui/react-dialog'
import { Check, Droplets, Moon, Sun, X } from 'lucide-react'
import { THEMES, useTheme, type ThemeId } from '../stores/theme'

const THEME_ICON: Record<ThemeId, typeof Moon> = {
  dark: Moon,
  blue: Droplets,
  light: Sun,
}

export function SettingsDialog({ onClose }: { onClose(): void }) {
  const theme = useTheme(s => s.theme)
  const setTheme = useTheme(s => s.setTheme)

  return <Dialog.Root open onOpenChange={value => { if (!value) onClose() }}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay" />
      <Dialog.Content className="modal settings-modal">
        <Dialog.Title>Configurações</Dialog.Title>
        <Dialog.Description>Personalize a aparência do MarkVault. Suas escolhas ficam salvas automaticamente.</Dialog.Description>
        <section className="settings-section">
          <h3 className="settings-section-title">Tema</h3>
          <div className="theme-grid" role="radiogroup" aria-label="Tema da interface">
            {THEMES.map(option => {
              const Icon = THEME_ICON[option.id]
              const active = theme === option.id
              return <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`theme-card ${active ? 'active' : ''}`}
                onClick={() => setTheme(option.id)}
              >
                <div className="theme-preview" style={{ background: option.preview.panel, borderColor: option.preview.border }} aria-hidden="true">
                  <div className="theme-preview-sidebar" style={{ background: option.preview.bg, borderColor: option.preview.border }}>
                    <span className="theme-preview-line" style={{ background: option.preview.text, width: '75%' }} />
                    <span className="theme-preview-line" style={{ background: option.preview.accent, width: '90%', opacity: 0.8 }} />
                    <span className="theme-preview-line" style={{ background: option.preview.text, width: '60%' }} />
                  </div>
                  <div className="theme-preview-main">
                    <span className="theme-preview-heading" style={{ background: option.preview.text }} />
                    <span className="theme-preview-accent" style={{ background: option.preview.accent }} />
                  </div>
                </div>
                <div className="theme-card-header">
                  <Icon size={14} />
                  <span>{option.label}</span>
                  {active && <Check size={14} className="theme-card-check" />}
                </div>
                <span className="theme-card-desc">{option.description}</span>
              </button>
            })}
          </div>
        </section>
        <Dialog.Close asChild><button className="modal-close icon-button" aria-label="Fechar"><X size={18} /></button></Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
