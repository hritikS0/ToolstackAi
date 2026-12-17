import { useRef, useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Loader2,
  ImagePlus,
  X,
  Square,
  FileText,
  ArrowUp,
  Globe,
  Sparkles,
  WandSparkles,
  ChevronDown,
  Check,
  Undo2,
  Scissors,
  Briefcase,
  ListTree,
  PenLine,
  CornerDownLeft,
  Command,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { EnhancePromptMode } from '@/services/chat.service'

export type { EnhancePromptMode }

interface EnhanceAction {
  id: EnhancePromptMode
  label: string
  hint: string
  icon: LucideIcon
}

const ENHANCE_ACTIONS: EnhanceAction[] = [
  { id: 'improve', label: 'Improve prompt', hint: 'Clarify it and add useful context', icon: WandSparkles },
  { id: 'concise', label: 'Make concise', hint: 'Shorten it without losing meaning', icon: Scissors },
  { id: 'professional', label: 'More professional', hint: 'Polish the tone and wording', icon: Briefcase },
  { id: 'detailed', label: 'Add detail', hint: 'Expand into a structured prompt', icon: ListTree },
]

interface SlashCommand {
  id: string
  label: string
  hint: string
  template: string
  icon: LucideIcon
}

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'explain',
    label: 'Explain',
    hint: 'Break down a concept or piece of code',
    template: 'Explain the following in simple terms, with examples:\n\n',
    icon: PenLine,
  },
  {
    id: 'summarize',
    label: 'Summarize',
    hint: 'Condense text and pull out action items',
    template: 'Summarize the following, keeping the key points and any action items:\n\n',
    icon: ListTree,
  },
  {
    id: 'review',
    label: 'Review code',
    hint: 'Find bugs, edge cases, and improvements',
    template: 'Review this code for bugs, edge cases, and performance issues. Suggest fixes:\n\n```\n\n```',
    icon: Scissors,
  },
  {
    id: 'plan',
    label: 'Make a plan',
    hint: 'Turn a goal into clear steps',
    template: 'Create a step-by-step plan for the following goal, including milestones and risks:\n\n',
    icon: Command,
  },
  {
    id: 'brainstorm',
    label: 'Brainstorm',
    hint: 'Generate and rank ideas',
    template: 'Brainstorm 10 ideas for the following, then rank the best three:\n\n',
    icon: Sparkles,
  },
  {
    id: 'translate',
    label: 'Translate',
    hint: 'Translate text while keeping the tone',
    template: 'Translate the following into English, preserving tone and formatting:\n\n',
    icon: Globe,
  },
]

export interface ChatModelOption {
  id: string
  label: string
  hint: string
}

export const CHAT_MODELS: ChatModelOption[] = [
  { id: 'nvidia/nemotron-3.5-bolt-e4b', label: 'Nemotron 3.5 Bolt', hint: 'Fast everyday chat' },
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', label: 'Nemotron 3.5 Lightning', hint: 'Balanced speed & reasoning' },
  { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', label: 'Nemotron 3.5 Super', hint: 'Deep reasoning & complex tasks' },
  { id: 'qwen/qwen4-35b-a3b', label: 'Qwen 4 35B', hint: 'Coding & general intelligence' },
]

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
  onEnhance?: (draft: string, mode: EnhancePromptMode) => Promise<string | null>
  selectedModel?: string
  onSelectModel?: (modelId: string) => void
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
  onEnhance,
  selectedModel,
  onSelectModel,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const enhanceMenuRef = useRef<HTMLDivElement>(null)
  const modelMenuRef = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)

  const [enhanceMenuOpen, setEnhanceMenuOpen] = useState(false)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [enhancing, setEnhancing] = useState(false)
  const [enhanceResult, setEnhanceResult] = useState<{ from: string; to: string } | null>(null)
  const [paletteIndex, setPaletteIndex] = useState(0)

  const activeModel = CHAT_MODELS.find(m => m.id === selectedModel) || CHAT_MODELS[0]

  useEffect(() => {
    valueRef.current = value
  }, [value])

  const canSend = (!!value.trim() || !!attachedImage || !!attachedPdf) && !disabled && !enhancing
  const canEnhance = !!onEnhance && !!value.trim() && !disabled && !enhancing
  const showEnhanced = !!enhanceResult && value === enhanceResult.to

  const slashQuery = useMemo(() => {
    if (disabled || !value.startsWith('/') || value.includes('\n')) return null
    return value.slice(1).trim().toLowerCase()
  }, [value, disabled])

  const slashMatches = useMemo(() => {
    if (slashQuery === null || slashQuery.includes(' ')) return []
    if (!slashQuery) return SLASH_COMMANDS
    return SLASH_COMMANDS.filter(
      cmd => cmd.id.includes(slashQuery) || cmd.label.toLowerCase().includes(slashQuery),
    )
  }, [slashQuery])

  const paletteOpen = !enhancing && slashMatches.length > 0

  useEffect(() => {
    if (!enhanceMenuOpen && !modelMenuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (enhanceMenuRef.current && !enhanceMenuRef.current.contains(event.target as Node)) {
        setEnhanceMenuOpen(false)
      }
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target as Node)) {
        setModelMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [enhanceMenuOpen, modelMenuOpen])

  const focusTextareaAtEnd = () => {
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      const end = el.value.length
      el.setSelectionRange(end, end)
    })
  }

  const handleChange = (next: string) => {
    if (enhanceResult) setEnhanceResult(null)
    valueRef.current = next
    setPaletteIndex(0)
    onChange(next)
  }

  const applySlashCommand = (command: SlashCommand) => {
    handleChange(command.template)
    focusTextareaAtEnd()
  }

  const runEnhance = async (mode: EnhancePromptMode) => {
    setEnhanceMenuOpen(false)
    if (!onEnhance || !valueRef.current.trim() || enhancing) return

    const original = valueRef.current
    setEnhancing(true)
    try {
      const enhanced = await onEnhance(original, mode)
      // The user may have kept typing or switched conversations while waiting.
      if (!enhanced || valueRef.current !== original) return
      handleChange(enhanced)
      setEnhanceResult({ from: original, to: enhanced })
      focusTextareaAtEnd()
    } finally {
      setEnhancing(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (paletteOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setPaletteIndex(index => (index + 1) % slashMatches.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setPaletteIndex(index => (index - 1 + slashMatches.length) % slashMatches.length)
        return
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
        e.preventDefault()
        applySlashCommand(slashMatches[Math.min(paletteIndex, slashMatches.length - 1)])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        handleChange('')
        return
      }
    }

    if (e.key === 'Escape' && enhanceMenuOpen) {
      e.preventDefault()
      setEnhanceMenuOpen(false)
      return
    }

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

  return (
    <div
      className="shrink-0 bg-gradient-to-t from-workspace via-workspace/95 to-transparent pt-2 pb-3 sm:pb-4 px-3 sm:px-6"
      onDragOver={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onDrop={handleDrop}
    >
      <div className="max-w-[820px] mx-auto relative">
        {paletteOpen && (
          <div
            className="absolute left-0 right-0 bottom-full mb-2 z-30 overflow-hidden rounded-2xl border border-base-700/80 bg-surface/95 backdrop-blur-xl shadow-[0_16px_50px_rgba(0,0,0,0.45)] animate-fade-in"
            style={{ transformOrigin: 'bottom left' }}
            role="listbox"
            aria-label="AI commands"
          >
            <div className="flex items-center justify-between gap-3 border-b border-base-800/80 px-3 py-2">
              <span className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-base-500">
                <Command className="size-3" />
                AI commands
              </span>
              <span className="hidden sm:inline text-[10px] text-base-600">
                ↑↓ navigate · ↵ insert · esc close
              </span>
            </div>
            <div className="max-h-[284px] overflow-y-auto p-1.5">
              {slashMatches.map((command, index) => {
                const Icon = command.icon
                const active = index === paletteIndex
                return (
                  <button
                    key={command.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setPaletteIndex(index)}
                    onClick={() => applySlashCommand(command)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer',
                      active ? 'bg-base-800/80' : 'hover:bg-base-800/50',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-lg border transition-colors',
                        active
                          ? 'border-accent/30 bg-accent-muted text-accent'
                          : 'border-base-800 bg-base-900/80 text-base-400',
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="text-[13px] font-medium text-base-100">{command.label}</span>
                        <span className="font-mono text-[10px] text-base-600">/{command.id}</span>
                      </span>
                      <span className="block truncate text-[11px] text-base-500">{command.hint}</span>
                    </span>
                    {active && <CornerDownLeft className="size-3.5 shrink-0 text-base-500" />}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div
          className={cn(
            'rounded-2xl border bg-surface/95 backdrop-blur-md shadow-[0_8px_30px_rgba(0,0,0,0.28)] transition-all duration-200',
            'border-base-700/70 focus-within:border-base-600 focus-within:shadow-[0_8px_32px_rgba(0,0,0,0.38)] focus-within:ring-1 focus-within:ring-accent/20',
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

          {showEnhanced && enhanceResult && (
            <div className="flex items-center justify-between gap-2 px-4 pt-3 -mb-1 animate-fade-in">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-accent">
                <WandSparkles className="size-3" />
                Prompt enhanced by AI
              </span>
              <button
                type="button"
                onClick={() => {
                  onChange(enhanceResult.from)
                  setEnhanceResult(null)
                  focusTextareaAtEnd()
                }}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-base-400 hover:text-base-100 hover:bg-base-800/70 transition-colors cursor-pointer"
              >
                <Undo2 className="size-3" />
                Undo
              </button>
            </div>
          )}

          <div className="px-4 pt-3.5 pb-1.5">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={e => handleChange(e.target.value)}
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
              aria-label="Message"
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
                      : 'text-base-400 hover:text-base-200 hover:bg-base-800/80 border border-transparent',
                  )}
                  title="Toggle web search"
                >
                  <Globe className={cn('size-3.5', webSearchEnabled && 'animate-pulse')} />
                  <span className="hidden sm:inline">Search</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="relative" ref={modelMenuRef}>
                <button
                  type="button"
                  onClick={() => setModelMenuOpen(open => !open)}
                  className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] text-base-400 hover:text-base-100 hover:bg-base-800/70 transition-colors cursor-pointer"
                  title="Switch AI model"
                >
                  <Sparkles className="size-3 text-accent/80 shrink-0" />
                  <span className="max-w-[130px] sm:max-w-none truncate">{activeModel.label}</span>
                  <ChevronDown className={cn('size-3 transition-transform duration-150', modelMenuOpen && 'rotate-180')} />
                </button>

                {modelMenuOpen && (
                  <div
                    role="menu"
                    className="absolute bottom-full right-0 z-40 mb-2 w-[268px] overflow-hidden rounded-xl border border-base-700/80 bg-surface/95 backdrop-blur-xl p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.45)] animate-fade-in"
                  >
                    <div className="px-2 pb-1.5 pt-1 flex items-center justify-between">
                      <p className="text-[11px] font-medium text-base-200">Select Model</p>
                      <Link
                        to="/settings?tab=api-keys"
                        onClick={() => setModelMenuOpen(false)}
                        className="text-[10px] text-accent hover:underline"
                      >
                        API Key
                      </Link>
                    </div>
                    {CHAT_MODELS.map(model => {
                      const isSelected = model.id === activeModel.id
                      return (
                        <button
                          key={model.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onSelectModel?.(model.id)
                            setModelMenuOpen(false)
                          }}
                          className={cn(
                            'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer',
                            isSelected ? 'bg-accent-muted text-base-50' : 'hover:bg-base-800/70 text-base-200',
                          )}
                        >
                          <div className="min-w-0">
                            <span className="block text-[12px] font-medium truncate">{model.label}</span>
                            <span className="block text-[10px] text-base-500 truncate">{model.hint}</span>
                          </div>
                          {isSelected && <Check className="size-3.5 text-accent shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {onEnhance && (
                <div className="relative" ref={enhanceMenuRef}>
                  <div
                    className={cn(
                      'flex items-center rounded-xl border transition-colors',
                      canEnhance
                        ? 'border-base-800 hover:border-base-700 bg-base-900/40'
                        : 'border-transparent',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => runEnhance('improve')}
                      disabled={!canEnhance}
                      className={cn(
                        'flex items-center gap-1.5 h-8 pl-2.5 pr-1.5 rounded-l-xl text-[12px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                        canEnhance
                          ? 'text-base-300 hover:text-accent'
                          : 'text-base-500',
                      )}
                      title="Improve this prompt with AI"
                    >
                      {enhancing ? (
                        <Loader2 className="size-3.5 animate-spin text-accent" />
                      ) : (
                        <WandSparkles className={cn('size-3.5', canEnhance && 'text-accent/80')} />
                      )}
                      <span className="hidden sm:inline">{enhancing ? 'Enhancing' : 'Enhance'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEnhanceMenuOpen(open => !open)}
                      disabled={!canEnhance}
                      aria-label="More AI prompt options"
                      aria-haspopup="menu"
                      aria-expanded={enhanceMenuOpen}
                      className={cn(
                        'flex h-8 items-center justify-center rounded-r-xl pl-0.5 pr-2 text-base-500 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                        canEnhance && 'hover:text-base-100',
                      )}
                    >
                      <ChevronDown
                        className={cn('size-3.5 transition-transform duration-150', enhanceMenuOpen && 'rotate-180')}
                      />
                    </button>
                  </div>

                  {enhanceMenuOpen && (
                    <div
                      role="menu"
                      className="absolute bottom-full right-0 z-40 mb-2 w-[276px] overflow-hidden rounded-xl border border-base-700/80 bg-surface/95 backdrop-blur-xl p-1.5 shadow-[0_16px_50px_rgba(0,0,0,0.45)] animate-fade-in"
                    >
                      <div className="px-2 pb-1.5 pt-1">
                        <p className="text-[11px] font-medium text-base-200">Refine your prompt</p>
                        <p className="text-[10px] leading-relaxed text-base-500">
                          AI rewrites your draft here. Nothing is sent.
                        </p>
                      </div>
                      {ENHANCE_ACTIONS.map(action => {
                        const Icon = action.icon
                        return (
                          <button
                            key={action.id}
                            type="button"
                            role="menuitem"
                            onClick={() => runEnhance(action.id)}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-base-800/70 cursor-pointer"
                          >
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-base-800 bg-base-900/80 text-base-400">
                              <Icon className="size-3.5" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[12px] font-medium text-base-100">{action.label}</span>
                              <span className="block truncate text-[10px] text-base-500">{action.hint}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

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
                      : 'bg-base-800 text-base-600 cursor-not-allowed',
                  )}
                  title={enhancing ? 'Enhancing prompt...' : 'Send message'}
                >
                  {disabled ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : enhancing ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowUp className="size-4 stroke-[2.25]" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-[11px] text-base-600 mt-2 select-none">
          Enter to send · Shift + Enter for new line · <span className="text-base-500">/</span> for AI commands
        </p>
      </div>
    </div>
  )
}
