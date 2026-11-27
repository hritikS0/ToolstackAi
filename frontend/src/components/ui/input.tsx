import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-base-800/80 bg-surface/90 px-3 py-2 text-[13px] text-base-100 placeholder:text-base-500',
        'focus:outline-none focus:border-base-600 transition-colors',
        className,
      )}
      {...props}
    />
  ),
)
Input.displayName = 'Input'
export { Input }
