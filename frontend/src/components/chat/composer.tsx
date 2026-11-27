import { useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, ImagePlus, X, Square, FileText, ArrowUp, Globe, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ComposerProps {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  onStop?: () => void
  disabled?: boolean
  placeholder?: string
  attachedImage?: { file: File; preview: string } | null
  attachedPdf?: { file: File; name: string; size: string } | null
  onAttachImage?: () => void
  onRemoveImage?: () => void
  onAttachPdf?: () => void
  onRemovePdf?: () => void
  onAttachFile?: (file: File) => void
  uploadProgress?: { progress: number; label: string } | null
  webSearchEnabled?: boolean
  onToggleWebSearch?: () => void
  togglingWebSearch?: boolean
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  disabled,
  placeholder,
  attachedImage,
  attachedPdf,
  onAttachImage,
  onRemoveImage,
  onAttachPdf,
  onRemovePdf,
  onAttachFile,
  uploadProgress,
  webSearchEnabled,
  onToggleWebSearch,
  togglingWebSearch,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.nativeEvent.isComposing || disabled || !canSend) return
      e.preventDefault()
      onSend()
    }
    if (e.key === 'Escape' && disabled && onStop) {
      e.preventDefault()
      onStop()
    }
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    if (!onAttachFile) return
    const files = e.clipboardData?.files
    if (files && files.length > 0) {
      e.preventDefault()
      // Validation and user feedback live in the page so unsupported files
      // (and PDFs with an empty MIME type) get a clear message.
      onAttachFile(files[0])
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!onAttachFile || disabled) return
    const files = e.dataTransfer?.files
    if (files && files.length > 0) {
      onAttachFile(files[0])
    }
  }

  useEffect(() => {
    const el = textareaRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = Math.min(el.scrollHeight, 200) + 'px'
    }
  }, [value])

  const canSend = (!!value.trim() || !!attachedImage || !!attachedPdf) && !disabled

  return (
    <div
      className="shrink-0 bg-gradient-to-t from-workspace via-workspace/95 to-transparent pt-2 pb-3 sm:pb-4 px-3 sm:px-6"
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDrop={handleDrop}
    >
      <div className="max-w-[820px] mx-auto">
        <div
          className={cn(
            'rounded-2xl border bg-surface/95 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.28)] transition-all duration-200',
            'border-base-700/70 focus-within:border-base-600 focus-within:shadow-[0_8px_32px_rgba(0,0,0,0.38)]'
          )}
        >
          {(attachedImage || attachedPdf) && (
            <div className="flex items-center gap-2 px-3.5 pt-3 pb-1 flex-wrap">
              {attachedImage && (
                <div className="relative group inline-flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl bg-base-900/90 border border-base-700/70 animate-fade-in">
                  <img
                    src={attachedImage.preview}
                    alt="Attached"
                    className="size-10 rounded-lg object-cover border border-base-700/60"
                  />
                  <div className="flex flex-col min-w-0 max-w-[150px]">
                    <span className="text-[12px] text-base-200 truncate">{attachedImage.file.name}</span>
                    <span className="text-[10px] text-base-500">Image</span>
                  </div>
                  {onRemoveImage && (
                    <button
                      type="button"
                      onClick={onRemoveImage}
                      className="size-5 rounded-full bg-base-800 border border-base-700 flex items-center justify-center hover:bg-base-700 transition-colors ml-1 cursor-pointer"
                      title="Remove image"
                    >
                      <X className="size-3 text-base-300" />
                    </button>
                  )}
                </div>
              )}

              {attachedPdf && (
                <div className="relative group inline-flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl bg-base-900/90 border border-base-700/70 animate-fade-in">
                  <div className="size-9 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center shrink-0">
                    <FileText className="size-4 text-red-400" />
                  </div>
                  <div className="flex flex-col min-w-0 max-w-[170px]">
                    <span className="text-[12px] text-base-200 truncate">{attachedPdf.name}</span>
                    <span className="text-[10px] text-base-500">{attachedPdf.size}</span>
                  </div>
                  {onRemovePdf && (
                    <button
                      type="button"
                      onClick={onRemovePdf}
                      className="size-5 rounded-full bg-base-800 border border-base-700 flex items-center justify-center hover:bg-base-700 transition-colors ml-1 cursor-pointer"
                      title="Remove PDF"
                    >
                      <X className="size-3 text-base-300" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {uploadProgress && (
            <div className="px-4 pt-3" aria-live="polite">
              <div className="flex items-center justify-between gap-3 text-[11px] text-base-400 mb-1.5">
                <span className="flex items-center gap-1.5 min-w-0 truncate">
                  <Loader2 className="size-3 animate-spin shrink-0" />
                  <span className="truncate">{uploadProgress.label}</span>
                </span>
                <span className="font-mono text-base-500 shrink-0">{uploadProgress.progress}%</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-base-800">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-200"
                  style={{ width: `${Math.max(4, Math.min(100, uploadProgress.progress))}%` }}
                />
              </div>
            </div>
          )}

          <div className="px-4 pt-3.5 pb-1.5">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={e => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                placeholder ||
                (attachedPdf
                  ? 'Ask anything about this PDF...'
                  : attachedImage
                    ? 'Ask anything about this image...'
                    : 'Message ToolStackAI...')
              }
              rows={1}
              maxLength={8000}
              disabled={disabled}
              autoFocus
              className="w-full bg-transparent text-[15px] text-base-100 placeholder:text-base-500 resize-none outline-none min-h-[26px] max-h-[200px] leading-relaxed disabled:opacity-40"
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
            <div className="flex items-center gap-1">
              {onAttachPdf && (
                <button
                  type="button"
                  onClick={onAttachPdf}
                  disabled={disabled}
                  className="size-8 rounded-xl flex items-center justify-center text-base-400 hover:text-base-100 hover:bg-base-800/80 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Attach PDF document"
                >
                  <FileText className="size-4" />
                </button>
              )}

              {onAttachImage && (
                <button
                  type="button"
                  onClick={onAttachImage}
                  disabled={disabled}
                  className="size-8 rounded-xl flex items-center justify-center text-base-400 hover:text-base-100 hover:bg-base-800/80 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Attach image"
                >
                  <ImagePlus className="size-4" />
                </button>
              )}

              {onToggleWebSearch && (
                <button
                  type="button"
                  disabled={togglingWebSearch}
                  onClick={onToggleWebSearch}
                  className={cn(
                    'flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-[12px] transition-all duration-200 cursor-pointer disabled:opacity-50',
                    webSearchEnabled
                      ? 'bg-accent-muted text-accent border border-accent/30 font-medium'
                      : 'text-base-400 hover:text-base-200 hover:bg-base-800/80 border border-transparent'
                  )}
                  title="Toggle web search"
                >
                  <Globe className={cn('size-3.5', webSearchEnabled && 'animate-pulse')} />
                  <span className="hidden sm:inline">Search</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Link
                to="/settings"
                className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] text-base-400 hover:text-base-200 hover:bg-base-800/70 transition-colors"
                title="Configure API Keys & Models"
              >
                <Sparkles className="size-3 text-accent/80" />
                <span>Nemotron 3.5 Bolt</span>
              </Link>

              {disabled && onStop ? (
                <button
                  type="button"
                  onClick={onStop}
                  className="size-8 rounded-full flex items-center justify-center bg-base-100 text-base-950 hover:bg-base-200 transition-colors cursor-pointer shrink-0"
                  title="Stop generating"
                >
                  <Square className="size-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  className={cn(
                    'size-8 rounded-full flex items-center justify-center transition-all duration-150 shrink-0',
                    canSend
                      ? 'bg-accent text-neutral-950 hover:bg-accent-hover cursor-pointer shadow-sm'
                      : 'bg-base-800 text-base-600 cursor-not-allowed'
                  )}
                  title="Send message"
                >
                  {disabled ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4 stroke-[2.25]" />}
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-base-600 mt-2 select-none">
          Enter to send · Shift + Enter for new line
        </p>
      </div>
    </div>
  )
}
