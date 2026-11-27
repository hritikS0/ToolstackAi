import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from './button'

interface DialogProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmLabel?: string
  isLoading?: boolean
  icon?: ReactNode
}

export function Dialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Delete', isLoading, icon }: DialogProps) {
  const overlayRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center"
      onClick={(e) => { if (e.target === overlayRef.current) onClose() }}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" />
      <div className="relative bg-surface/95 backdrop-blur-md border border-base-800/80 rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="p-5">
          {icon && <div className="mb-3">{icon}</div>}
          <h2 className="text-[15px] font-semibold text-base-100 mb-1.5">{title}</h2>
          <p className="text-[13px] text-base-400 leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2 px-5 pb-5">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={onConfirm} loading={isLoading} className="bg-red-500 hover:bg-red-600">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
