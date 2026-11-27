import { useState, memo } from 'react'
import { cn } from '@/lib/utils'
import { Copy, Check, RefreshCw, Pencil, Sparkles, Globe, FileText, ExternalLink } from 'lucide-react'
import { MarkdownRenderer } from './markdown-renderer'

interface MessageBlockProps {
  role: 'user' | 'assistant'
  content: string
  timestamp?: string
  modelName?: string
  tokenSpeed?: string
  isStreaming?: boolean
  isThinking?: boolean
  thinkingMessage?: string
  onRetry?: () => void
  onCopy?: () => void
  onEdit?: () => void
  imageUrl?: string
  pdfAttachment?: { fileName: string; url?: string } | null
  onViewPdf?: () => void
  sources?: { title: string; url: string; description?: string }[]
}

function StreamingCursor() {
  return (
    <span
      aria-hidden="true"
      className="inline-block w-1.5 h-4 ml-1 align-middle rounded-full bg-accent/80 animate-pulse"
    />
  )
}

function AssistantMessage({
  content, timestamp, modelName, tokenSpeed, isStreaming, isThinking, thinkingMessage,
  onRetry, onEdit, sources,
}: MessageBlockProps) {
  const [copied, setCopied] = useState(false)
  const safeContent = String(content)
  const hasContent = safeContent.length > 0
  const showThinking = isThinking && !hasContent

  const handleCopy = () => {
    navigator.clipboard.writeText(safeContent)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="group flex gap-3 sm:gap-4 items-start font-sans">
      <div className="size-7 rounded-full bg-accent-muted border border-accent/25 flex items-center justify-center shrink-0 mt-0.5">
        <Sparkles className={cn('size-3.5 text-accent', (isStreaming || showThinking) && 'animate-pulse')} />
      </div>

      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center gap-2 text-[12px]">
          <span className="font-semibold text-base-200">{modelName || 'ToolStackAI'}</span>
          {timestamp && (
            <span className="text-base-600 text-[11px]">{timestamp}</span>
          )}
          {tokenSpeed && (
            <span className="text-base-600 text-[11px] font-mono">{tokenSpeed}</span>
          )}
        </div>

        <div className="min-h-[24px]">
          {showThinking ? (
            <div className="inline-flex items-center gap-2.5 py-1.5 text-[13px] text-base-400">
              <span className="flex gap-1">
                <span className="size-1.5 rounded-full bg-accent/70 animate-bounce [animation-delay:-0.2s]" />
                <span className="size-1.5 rounded-full bg-accent/70 animate-bounce [animation-delay:-0.1s]" />
                <span className="size-1.5 rounded-full bg-accent/70 animate-bounce" />
              </span>
              {thinkingMessage ? <span>{thinkingMessage}</span> : null}
            </div>
          ) : hasContent ? (
            <div>
              <MarkdownRenderer content={safeContent} isStreaming={isStreaming} />
              {isStreaming && (
                <div className="mt-1">
                  <StreamingCursor />
                </div>
              )}
            </div>
          ) : (
            <span className="text-base-600 text-[14px] italic">Ready</span>
          )}
        </div>

        {!showThinking && sources && sources.length > 0 && (
          <div className="pt-3 mt-2 border-t border-base-800/60">
            <div className="flex items-center gap-1.5 mb-2.5 text-[11px] text-base-400 font-medium uppercase tracking-wider">
              <Globe className="size-3.5 text-accent/80" />
              <span>Sources ({sources.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {sources.map((src, index) => {
                let domain = ''
                try {
                  domain = new URL(src.url).hostname.replace(/^www\./, '')
                } catch {
                  domain = src.url
                }
                return (
                  <a
                    key={index}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col p-2.5 rounded-xl border border-base-800/80 bg-surface/50 hover:border-accent/40 hover:bg-surface-alt/70 transition-all duration-150 group/source"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-base-200 group-hover/source:text-accent truncate">
                        {src.title || domain}
                      </span>
                      <ExternalLink className="size-3 text-base-600 group-hover/source:text-accent shrink-0" />
                    </div>
                    <span className="text-[11px] text-base-500 truncate mt-0.5">
                      {domain}
                    </span>
                    {src.description && (
                      <p className="text-[11px] text-base-400 line-clamp-2 mt-1 leading-normal">
                        {src.description}
                      </p>
                    )}
                  </a>
                )
              })}
            </div>
          </div>
        )}

        {!isStreaming && hasContent && (
          <div className="flex items-center gap-1 pt-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 h-7 px-2 rounded-lg text-[12px] text-base-500 hover:text-base-200 hover:bg-base-800/70 transition-colors cursor-pointer"
              title="Copy response"
            >
              {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="flex items-center gap-1.5 h-7 px-2 rounded-lg text-[12px] text-base-500 hover:text-base-200 hover:bg-base-800/70 transition-colors cursor-pointer"
                title="Edit"
              >
                <Pencil className="size-3.5" />
                <span>Edit</span>
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="flex items-center gap-1.5 h-7 px-2 rounded-lg text-[12px] text-base-500 hover:text-base-200 hover:bg-base-800/70 transition-colors cursor-pointer"
                title="Retry"
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function UserMessage({ content, imageUrl, pdfAttachment, onViewPdf }: { content: string; imageUrl?: string; pdfAttachment?: MessageBlockProps['pdfAttachment']; onViewPdf?: () => void }) {
  const isDefaultPlaceholder = content === '(Image analysis)' || (pdfAttachment && content.startsWith('📄 '))
  const displayText = !isDefaultPlaceholder && content ? String(content).trim() : ''

  return (
    <div className="flex justify-end font-sans">
      <div className="max-w-[82%] sm:max-w-[75%] rounded-2xl rounded-br-md bg-surface-alt border border-base-800/80 px-4 py-2.5 space-y-2 shadow-sm">
        {imageUrl && (
          <img src={imageUrl} alt="Attached" className="max-w-full h-auto max-h-56 rounded-xl border border-base-700/60" />
        )}
        {pdfAttachment && (
          <button
            type="button"
            onClick={onViewPdf}
            className="flex items-center gap-2.5 rounded-xl border border-base-700/70 bg-base-950/60 px-3 py-2 hover:border-accent/40 transition-colors w-full text-left cursor-pointer"
          >
            <FileText className="size-4 text-accent shrink-0" />
            <span className="text-[12px] text-base-200 truncate flex-1">{pdfAttachment.fileName}</span>
            {onViewPdf && <span className="text-[10px] text-base-400 shrink-0 uppercase tracking-wider">View</span>}
          </button>
        )}
        {displayText ? (
          <div className="text-[15px] leading-relaxed text-base-100 whitespace-pre-wrap break-words">
            {displayText}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function arePropsEqual(prev: MessageBlockProps, next: MessageBlockProps) {
  return (
    prev.role === next.role &&
    prev.content === next.content &&
    prev.timestamp === next.timestamp &&
    prev.modelName === next.modelName &&
    prev.tokenSpeed === next.tokenSpeed &&
    prev.isStreaming === next.isStreaming &&
    prev.isThinking === next.isThinking &&
    prev.thinkingMessage === next.thinkingMessage &&
    prev.imageUrl === next.imageUrl &&
    prev.pdfAttachment?.fileName === next.pdfAttachment?.fileName &&
    prev.pdfAttachment?.url === next.pdfAttachment?.url &&
    JSON.stringify(prev.sources) === JSON.stringify(next.sources)
  )
}

export const MessageBlock = memo(function MessageBlock(props: MessageBlockProps) {
  if (props.role === 'assistant') {
    return <AssistantMessage {...props} />
  }
  return <UserMessage content={String(props.content)} imageUrl={props.imageUrl} pdfAttachment={props.pdfAttachment} onViewPdf={props.onViewPdf} />
}, arePropsEqual)
