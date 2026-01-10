import { Handle, Position } from '@xyflow/react'
import { FileText } from 'lucide-react'

function NoteNode({
  data
}: {
  data: { label: string; path: string; onOpen?: (path: string) => void }
}) {
  const handleDoubleClick = () => {
    if (data.onOpen && data.path) {
      data.onOpen(data.path)
    }
  }

  return (
    <div
      className="bg-zinc-900 border border-zinc-700 rounded-lg p-3 min-w-[150px] shadow-lg"
      onDoubleClick={handleDoubleClick}
    >
      <Handle type="target" position={Position.Top} className="bg-zinc-400" />
      <div className="flex items-center gap-2 mb-1 cursor-pointer">
        <div className="p-1 bg-zinc-800 rounded text-zinc-400">
          <FileText className="w-4 h-4" />
        </div>
        <span className="text-xs font-semibold text-zinc-200 truncate max-w-[100px]">
          {data.label}
        </span>
      </div>
      <div className="text-[10px] text-zinc-500 truncate">{data.path}</div>
      <Handle type="source" position={Position.Bottom} className="bg-zinc-400" />
    </div>
  )
}

export default NoteNode
