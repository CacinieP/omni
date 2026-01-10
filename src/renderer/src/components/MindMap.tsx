import { useEffect, useMemo } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  BackgroundVariant,
  ReactFlowProvider
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import TextNode from './TextNode'
import { parseMarkdownToMap } from '../lib/markdown-map'

interface MindMapProps {
  markdown: string
  onNodeClick?: (label: string) => void
}

function MindMapInner({ markdown }: MindMapProps): React.JSX.Element {
  const [nodes, setNodes, onNodesChange] = useNodesState<any>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([])

  const nodeTypes = useMemo(() => ({ text: TextNode }), [])

  // Recalculate layout when markdown changes
  useEffect(() => {
    const { nodes: newNodes, edges: newEdges } = parseMarkdownToMap(markdown)
    setNodes(newNodes)
    setEdges(newEdges)
  }, [markdown, setNodes, setEdges])

  return (
    <div className="w-full h-full relative font-sans text-black">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        className="bg-zinc-50 dark:bg-zinc-900"
        minZoom={0.1}
      >
        <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
        <Controls className="bg-white border-gray-200 shadow-xl" />
        <MiniMap className="bg-white border-gray-200" />
      </ReactFlow>
    </div>
  )
}

function MindMap(props: MindMapProps) {
  return (
    <ReactFlowProvider>
      <MindMapInner {...props} />
    </ReactFlowProvider>
  )
}

export default MindMap
