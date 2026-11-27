import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[84px] w-full rounded-xl border border-base-800/80 bg-surface/90 px-3 py-2 text-[13px] text-base-100 placeholder:text-base-500',
        'focus-visible:outline-none focus-visible:border-base-600 transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-40 resize-none',
        className,
      )}
      {...props}
    />
  ),
)
Textarea.displayName = 'Textarea'
export { Textarea }
