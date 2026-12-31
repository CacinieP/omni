import { Handle, Position } from '@xyflow/react'
import { useState, useCallback } from 'react'

interface TextNodeData {
  label: string
  preview?: string
  onAddChild?: (id: string) => void
  onRename?: (id: string, newLabel: string) => void
}

function TextNode({ id, data }: { id: string; data: TextNodeData }) {
  const [isEditing, setIsEditing] = useState(false)
  const [text, setText] = useState(data.label)
  const [isHovered, setIsHovered] = useState(false)

  const onLabelChange = useCallback((evt) => {
    setText(evt.target.value)
  }, [])

  const onBlur = useCallback(() => {
    setIsEditing(false)
    if (data.onRename && text !== data.label) {
      data.onRename(id, text)
    }
  }, [id, text, data])

  const onKeyDown = (evt) => {
    if (evt.key === 'Enter') {
      onBlur()
    }
  }

  return (
    <div
      className="relative shadow-md rounded-xl bg-card border-2 border-border min-w-[100px] text-foreground group hover:border-primary transition-colors z-10"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="bg-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity"
      />

      {/* Preview Popover */}
      {isHovered && data.preview && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 w-64 bg-popover text-popover-foreground border border-border text-xs p-2.5 rounded-xl shadow-xl z-50 pointer-events-none text-left">
          <div className="line-clamp-6 whitespace-pre-wrap">{data.preview}</div>
        </div>
      )}

      <div className="p-2">
        {isEditing ? (
          <input
            autoFocus
            value={text}
            onChange={onLabelChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            className="w-full text-xs bg-transparent outline-none text-center font-medium"
          />
        ) : (
          <div
            onDoubleClick={
              data.onRename
                ? () => {
                    setText(data.label)
                    setIsEditing(true)
                  }
                : undefined
            }
            className="text-xs font-medium text-center cursor-text min-h-[16px]"
          >
            {data.label}
          </div>
        )}
      </div>

      {/* Add Child Button */}
      {data.onAddChild && isHovered && !isEditing && (
        <button
          className="absolute -right-3 top-1/2 -translate-y-1/2 bg-primary text-primary-foreground rounded-full w-5 h-5 flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity shadow-sm hover:scale-110 z-50 pointer-events-auto"
          onClick={(e) => {
            e.stopPropagation()
            data.onAddChild?.(id)
          }}
          title="Add Child Node"
        >
          +
        </button>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        className="bg-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity"
      />
    </div>
  )
}

export default TextNode
