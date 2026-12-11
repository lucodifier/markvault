import { useEffect } from 'react'

export function useGlobalShortcuts(handlers: { quickSearch?: () => void; newTopic?: () => void; save?: () => void; today?: () => void; topics?: () => void; map?: () => void }) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      const key = event.key.toLowerCase()
      if (key === 'k') { event.preventDefault(); handlers.quickSearch?.() }
      if (key === 'n') { event.preventDefault(); handlers.newTopic?.() }
      if (key === 's') { event.preventDefault(); handlers.save?.() }
      if (key === '1') { event.preventDefault(); handlers.today?.() }
      if (key === '2') { event.preventDefault(); handlers.topics?.() }
      if (key === '3') { event.preventDefault(); handlers.map?.() }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [handlers])
}
