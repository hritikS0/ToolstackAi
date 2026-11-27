import { useState, type ReactNode } from 'react'
import { Check, Copy, Terminal } from 'lucide-react'

interface CodeBlockProps {
  language?: string
  children: ReactNode
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children)
  }
  return ''
}

export function CodeBlock({ language, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)
  const displayLang = language || 'code'

  const handleCopy = () => {
    const raw = extractText(children).replace(/\n$/, '')
    navigator.clipboard.writeText(raw)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="my-4 rounded-xl border border-base-800/90 bg-[#0b0c0f] overflow-hidden shadow-sm">
      <div className="flex items-center justify-between h-9 px-3.5 border-b border-base-800/70 bg-base-950/70">
        <div className="flex items-center gap-2 text-[11px] font-mono text-base-400">
          <Terminal className="size-3.5 text-base-500" />
          <span className="lowercase tracking-wide">{displayLang}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-sans text-base-400 hover:text-base-100 hover:bg-base-800/70 transition-colors cursor-pointer"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="size-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="size-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="m-0 p-4 overflow-x-auto text-[13px] leading-[1.6] font-mono text-base-100 scrollbar-thin">
        {children}
      </pre>
    </div>
  )
}
