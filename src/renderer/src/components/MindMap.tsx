import { useEffect, useMemo, useCallback, useState } from 'react'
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
import { addChildHeading, parseMarkdownToMap, renameHeading } from '../lib/markdown-map'
import { readStoredThemeIsDark, subscribeThemeSync } from '../lib/theme'

interface MindMapProps {
  markdown: string
  onNodeClick?: (label: string) => void
  onMarkdownChange?: (newMarkdown: string) => void
}

function MindMapInner({ markdown, onMarkdownChange }: MindMapProps): React.JSX.Element {
  const [nodes, setNodes, onNodesChange] = useNodesState<any>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([])
  const [isDark, setIsDark] = useState(readStoredThemeIsDark)

  useEffect(() => subscribeThemeSync(setIsDark), [])

  const nodeTypes = useMemo(() => ({ text: TextNode }), [])

  const handleAddChild = useCallback(
    (parentId: string) => {
      if (!onMarkdownChange) return
      const updated = addChildHeading(markdown, parentId)
      if (updated !== null) onMarkdownChange(updated)
    },
    [markdown, onMarkdownChange]
  )

  const handleRename = useCallback(
    (id: string, newLabel: string) => {
      if (!onMarkdownChange) return
      const updated = renameHeading(markdown, id, newLabel)
      if (updated !== null) onMarkdownChange(updated)
    },
    [markdown, onMarkdownChange]
  )

  // Recalculate layout when markdown changes
  useEffect(() => {
    const { nodes: newNodes, edges: newEdges } = parseMarkdownToMap(markdown)

    // Inject interactive handlers
    const interactiveNodes = newNodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        onAddChild: onMarkdownChange ? handleAddChild : undefined,
        onRename: onMarkdownChange ? handleRename : undefined
      }
    }))

    setNodes(interactiveNodes)
    setEdges(newEdges)
  }, [markdown, setNodes, setEdges, handleAddChild, handleRename, onMarkdownChange])

  return (
    <div className="w-full h-full relative font-sans text-foreground animate-in fade-in duration-700">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        className={isDark ? 'bg-background dark' : 'bg-background'}
        style={{ colorScheme: isDark ? 'dark' : 'light' }}
        minZoom={0.1}
      >
        <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
        <Controls className="bg-card border-border shadow-xl rounded-xl" />
        <MiniMap
          className="border-border rounded-xl"
          style={{ backgroundColor: 'hsl(var(--card))' }}
        />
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
