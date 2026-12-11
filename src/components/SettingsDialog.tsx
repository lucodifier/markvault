import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { storage } from '../storage/LocalFilesystemProvider'
import type { WorkspaceConfig } from '../storage/types'

export function SettingsDialog({ open, onClose, workspace }: { open: boolean; onClose: () => void; workspace?: string }) {
  const [config, setConfig] = useState<WorkspaceConfig>({ version: 1, dailyReviewGoal: 5, dailyStudyMinutesGoal: 45, defaultCategory: 'Geral', autoSyncChecklistProgress: true })
  return <Dialog.Root open={open} onOpenChange={value => !value && onClose()}><Dialog.Portal><Dialog.Overlay className="dialog-backdrop" /><Dialog.Content className="dialog">
    <Dialog.Title>Configurações</Dialog.Title>
    <label>Meta diária de revisões<input type="number" min="1" value={config.dailyReviewGoal} onChange={e => setConfig(v => ({ ...v, dailyReviewGoal: Number(e.target.value) }))} /></label>
    <label>Meta de estudo em minutos<input type="number" min="5" value={config.dailyStudyMinutesGoal} onChange={e => setConfig(v => ({ ...v, dailyStudyMinutesGoal: Number(e.target.value) }))} /></label>
    <label><input type="checkbox" checked={config.autoSyncChecklistProgress} onChange={e => setConfig(v => ({ ...v, autoSyncChecklistProgress: e.target.checked }))} /> Sincronizar progresso com checklists</label>
    <button onClick={async () => { await storage.saveWorkspaceConfig?.(config, workspace); onClose() }}>Salvar</button>
    <button onClick={() => void storage.rebuildIndex?.(workspace)}>Reconstruir Índice SQLite</button>
  </Dialog.Content></Dialog.Portal></Dialog.Root>
}
