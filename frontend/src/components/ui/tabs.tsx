import { cn } from '@/lib/utils'

export function Tabs({ tabs, activeTab, onTabChange, className }: {
  tabs: { id: string; label: string }[]
  activeTab: string
  onTabChange: (id: string) => void
  className?: string
}) {
  return (
    <div className={cn('inline-flex gap-1 bg-surface/80 rounded-xl p-1 border border-base-800/80', className)}>
      {tabs.map(tab => (
        <button type="button"
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          className={cn(
            'px-3 py-1.5 text-[12px] font-medium rounded-lg transition-all duration-150 select-none cursor-pointer',
            tab.id === activeTab
              ? 'bg-base-800 text-base-50 shadow-xs'
              : 'text-base-400 hover:text-base-200',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
