import { useCallback, useEffect, useMemo } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  BackgroundVariant,
  useReactFlow,
  ReactFlowProvider
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Plus } from 'lucide-react'
import NoteNode from './NoteNode'
import TextNode from './TextNode'

interface WhiteboardProps {
  initialData?: { nodes: any[]; edges: any[] }
  onSave: (data: any) => void
  onOpenNote?: (path: string) => void
}

const initialNodes = [
  { id: '1', type: 'text', position: { x: 100, y: 100 }, data: { label: 'Start Here' } }
]
const initialEdges = []

function WhiteboardInner({ initialData, onSave, onOpenNote }: WhiteboardProps): React.JSX.Element {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialData?.nodes || initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialData?.edges || initialEdges)
  const { screenToFlowPosition } = useReactFlow()

  // Pass onOpenNote to data
  const nodeTypes = useMemo(() => ({ note: NoteNode, text: TextNode }), [])

  // Autosave when nodes/edges change
  useEffect(() => {
    onSave({ nodes, edges })
  }, [nodes, edges, onSave])

  // Update nodes with callback if it changes (rare, but good for linking)
  useEffect(() => {
    setNodes((nds) =>
      nds.map((node) => {
        if (node.type === 'note') {
          return { ...node, data: { ...node.data, onOpen: onOpenNote } }
        }
        return node
      })
    )
  }, [onOpenNote, setNodes])

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  )

  const onDragOver = useCallback((event) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const onDrop = useCallback(
    (event) => {
      event.preventDefault()
      // Try getting custom type, fallback to text/plain
      const raw =
        event.dataTransfer.getData('application/omini-note') ||
        event.dataTransfer.getData('text/plain')

      if (!raw) return

      try {
        const file = JSON.parse(raw)
        if (!file.path || !file.name) return

        const position = screenToFlowPosition({
          x: event.clientX,
          y: event.clientY
        })

        const newNode = {
          id: Math.random().toString(),
          type: 'note',
          position,
          data: { label: file.name, path: file.path, onOpen: onOpenNote }
        }

        setNodes((nds) => nds.concat(newNode))
      } catch (e) {
        console.error('Drop failed parsing', e)
      }
    },
    [screenToFlowPosition, onOpenNote, setNodes]
  )

  const addNode = () => {
    const id = Math.random().toString()
    const newNode = {
      id,
      type: 'text',
      position: { x: Math.random() * 400 + 100, y: Math.random() * 400 + 100 },
      data: { label: 'New Idea' }
    }
    setNodes((nds) => nds.concat(newNode))
  }

  return (
    <div
      className="w-full h-full relative font-sans text-black bg-zinc-50 dark:bg-zinc-900"
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      {/* Floating Tools */}
      <div className="absolute top-4 left-4 z-10 flex gap-2">
        <button
          onClick={addNode}
          className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-xl hover:bg-gray-50 text-sm font-medium border border-gray-200"
        >
          <Plus className="w-4 h-4" /> Add Box
        </button>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        fitView
        className="bg-transparent"
      >
        <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
        <Controls className="bg-white border-gray-200 shadow-xl" />
        <MiniMap className="bg-white border-gray-200" />
      </ReactFlow>
    </div>
  )
}

// Wrap in Provider to use hooks
function Whiteboard(props: WhiteboardProps) {
  return (
    <ReactFlowProvider>
      <WhiteboardInner {...props} />
    </ReactFlowProvider>
  )
}

export default Whiteboard
