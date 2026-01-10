import React from 'react'
import { cn } from '../lib/utils'

interface BookSpineProps {
  title: string
  color?: string
  height?: string
  onClick?: () => void
  selected?: boolean
}

export const BookSpine: React.FC<BookSpineProps> = ({ title, onClick, selected }) => {
  return (
    <div
      onClick={onClick}
      className={cn(
        'group relative h-full w-12 flex flex-col items-center justify-center cursor-pointer transition-all',
        selected ? 'bg-primary/20 border-primary' : 'bg-muted/20 border-muted',
        'border border-border/30 rounded-t-lg rounded-b-lg overflow-hidden hover:shadow-lg hover:-translate-y-1'
      )}
    >
      {/* Spine background */}
      <div className="absolute inset-0 bg-gradient-to-b from-primary/10 to-primary/30" />
      {/* Vertical title */}
      <span className="relative text-xs font-bold uppercase text-primary transform -rotate-90 whitespace-nowrap">
        {title}
      </span>
    </div>
  )
}

export default BookSpine
