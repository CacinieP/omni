import React from 'react'
import { Minus, Square, X } from 'lucide-react'
import { cn } from '../lib/utils'

interface WindowControlsProps {
  /** Extra classes for the wrapper (e.g. absolute positioning) */
  className?: string
  /** Override the default button styling (all three buttons) */
  buttonClassName?: string
  /** Compact size variant matching the Flow titlebar */
  compact?: boolean
  closeTitle?: string
}

function WindowControls({
  className,
  buttonClassName,
  compact = false,
  closeTitle = 'Close Window'
}: WindowControlsProps): React.JSX.Element {
  const size = compact
    ? 'p-1.5 rounded-lg border border-border/20 shadow-sm [&_svg]:w-3.5 [&_svg]:h-3.5'
    : 'p-2 rounded-xl border border-border/30 shadow-sm'
  const base =
    buttonClassName ||
    cn(size, 'text-muted-foreground hover:bg-muted/50 transition-all')

  return (
    <div className={cn('flex items-center gap-1.5 no-drag', className)}>
      <button onClick={() => window.api.windowMinimize()} className={base} title="Minimize">
        <Minus className="w-4 h-4" />
      </button>
      <button
        onClick={() => window.api.windowToggleMaximize()}
        className={base}
        title="Maximize / Restore"
      >
        <Square className="w-4 h-4" />
      </button>
      <button
        onClick={() => window.api.windowClose()}
        className={cn(base, 'hover:bg-red-500/10 hover:text-red-500')}
        title={closeTitle}
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}

export default WindowControls
