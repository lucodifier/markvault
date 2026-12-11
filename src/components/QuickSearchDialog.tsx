import * as Dialog from '@radix-ui/react-dialog'
export function QuickSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Dialog.Root open={open} onOpenChange={value => !value && onClose()}><Dialog.Portal><Dialog.Overlay className="dialog-backdrop" /><Dialog.Content className="dialog"><Dialog.Title>Busca rápida</Dialog.Title><input autoFocus placeholder="Título, categoria ou tag" /></Dialog.Content></Dialog.Portal></Dialog.Root>
}
