import { memo, useMemo, isValidElement, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import { AlertTriangle, Info, Lightbulb, Sparkles } from 'lucide-react'
import { CodeBlock } from './code-block'
import { cn } from '@/lib/utils'

interface MarkdownRendererProps {
  content: string
  isStreaming?: boolean
  className?: string
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

function getCalloutStyle(text: string) {
  const trimmed = text.trim()
  if (/^(\[!WARNING\]|warning:|caution:)/i.test(trimmed)) {
    return {
      icon: AlertTriangle,
      border: 'border-amber-500/70',
      bg: 'bg-amber-500/[0.06]',
      iconColor: 'text-amber-400',
    }
  }
  if (/^(\[!TIP\]|recommendation:|recommendations:|tip:)/i.test(trimmed)) {
    return {
      icon: Lightbulb,
      border: 'border-emerald-500/70',
      bg: 'bg-emerald-500/[0.06]',
      iconColor: 'text-emerald-400',
    }
  }
  if (/^(\[!IMPORTANT\]|key takeaway:|key takeaways:|takeaway:)/i.test(trimmed)) {
    return {
      icon: Sparkles,
      border: 'border-accent/80',
      bg: 'bg-accent/[0.06]',
      iconColor: 'text-accent',
    }
  }
  if (/^(\[!NOTE\]|note:)/i.test(trimmed)) {
    return {
      icon: Info,
      border: 'border-sky-500/70',
      bg: 'bg-sky-500/[0.06]',
      iconColor: 'text-sky-400',
    }
  }
  return null
}

const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  pre: ({ children }) => {
    let language: string | undefined
    if (isValidElement(children)) {
      const cls = (children.props as { className?: string })?.className || ''
      const match = /language-([\w-]+)/.exec(cls)
      if (match) language = match[1]
    }
    return <CodeBlock language={language}>{children}</CodeBlock>
  },
  code: ({ className, children, ...props }) => {
    const isBlock = typeof className === 'string' && (className.includes('language-') || className.includes('hljs'))
    if (isBlock) {
      return (
        <code className={cn('font-mono text-[13px]', className)} {...props}>
          {children}
        </code>
      )
    }
    return (
      <code className={className} {...props}>
        {children}
      </code>
    )
  },
  blockquote: ({ children }) => {
    const text = extractText(children)
    const callout = getCalloutStyle(text)
    if (callout) {
      const Icon = callout.icon
      return (
        <blockquote
          className={cn(
            'my-4 flex items-start gap-3 rounded-r-xl border-l-[3px] px-4 py-3 not-italic',
            callout.border,
            callout.bg,
          )}
        >
          <Icon className={cn('size-4 shrink-0 mt-1', callout.iconColor)} />
          <div className="flex-1 min-w-0">{children}</div>
        </blockquote>
      )
    }
    return <blockquote>{children}</blockquote>
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto max-w-full rounded-xl border border-base-800/80 bg-surface/40 scrollbar-thin">
      <table className="min-w-full divide-y divide-base-800/80 text-[13.5px] font-sans">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-base-950/60">{children}</thead>
  ),
  th: ({ children }) => (
    <th className="px-4 py-2.5 text-left font-semibold text-base-100 border-b border-base-800/80 whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-4 py-2.5 text-left text-base-200 border-t border-base-800/50 leading-relaxed min-w-[110px]">
      {children}
    </td>
  ),
}

const REMARK_PLUGINS = [remarkGfm]

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  isStreaming = false,
  className,
}: MarkdownRendererProps) {
  // Defer heavy syntax highlighting until stream completes to avoid main-thread jank
  const rehypePlugins = useMemo(
    () => (isStreaming ? [] : [rehypeHighlight]),
    [isStreaming],
  )

  return (
    <div className={cn('chat-prose max-w-none', className)}>
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={rehypePlugins}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
})
