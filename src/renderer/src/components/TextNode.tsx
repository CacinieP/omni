import { Handle, Position, useReactFlow } from '@xyflow/react'
import { useState, useCallback } from 'react'

function TextNode({ id, data }: { id: string; data: { label: string; preview?: string } }) {
  const { setNodes } = useReactFlow()
  const [isEditing, setIsEditing] = useState(false)
  const [text, setText] = useState(data.label)

  const [isHovered, setIsHovered] = useState(false)

  const onLabelChange = useCallback((evt) => {
    setText(evt.target.value)
  }, [])

  const onBlur = useCallback(() => {
    setIsEditing(false)
    setNodes((nds) =>
      nds.map((node) => {
        if (node.id === id) {
          node.data = { ...node.data, label: text }
        }
        return node
      })
    )
  }, [id, text, setNodes])

  const onKeyDown = (evt) => {
    if (evt.key === 'Enter') {
      onBlur()
    }
  }

  return (
    <div
      className="relative shadow-md rounded-md bg-white border-2 border-zinc-200 min-w-[100px] text-zinc-900 group hover:border-purple-400 transition-colors z-10"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="bg-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity"
      />

      {/* Preview Popover */}
      {isHovered && data.preview && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 w-64 bg-zinc-800 text-zinc-200 text-xs p-2 rounded shadow-xl z-50 pointer-events-none text-left">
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
            onDoubleClick={() => setIsEditing(true)}
            className="text-xs font-medium text-center cursor-text min-h-[16px]"
          >
            {data.label}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="bg-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity"
      />
    </div>
  )
}

export default TextNode
