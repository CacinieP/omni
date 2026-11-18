import { useEffect, useMemo, useCallback } from 'react'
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
  onMarkdownChange?: (newMarkdown: string) => void
}

function MindMapInner({ markdown, onMarkdownChange }: MindMapProps): React.JSX.Element {
  const [nodes, setNodes, onNodesChange] = useNodesState<any>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<any>([])

  const nodeTypes = useMemo(() => ({ text: TextNode }), [])

  const handleAddChild = useCallback(
    (parentId: string) => {
      if (!onMarkdownChange) return
      const lines = markdown.split('\n')
      const lineIndex = parseInt(parentId.replace('heading-', ''), 10)

      if (isNaN(lineIndex) || !lines[lineIndex]) return

      const parentLine = lines[lineIndex]
      const match = parentLine.match(/^(#+)\s/)
      if (!match) return

      const parentLevel = match[1].length
      // Limit depth if needed, but standard md is fine
      const childHashes = '#'.repeat(parentLevel + 1)
      const newNodeLabel = 'New Node'

      // Find insertion point: end of parent's section (before next sibling/uncle)
      let insertIndex = lineIndex + 1
      while (insertIndex < lines.length) {
        const line = lines[insertIndex]
        const hMatch = line.match(/^(#+)\s/)
        if (hMatch) {
          const level = hMatch[1].length
          if (level <= parentLevel) {
            break
          }
        }
        insertIndex++
      }

      // Insert new lines
      const newLines = ['', `${childHashes} ${newNodeLabel}`]
      lines.splice(insertIndex, 0, ...newLines)

      onMarkdownChange(lines.join('\n'))
    },
    [markdown, onMarkdownChange]
  )

  const handleRename = useCallback(
    (id: string, newLabel: string) => {
      if (!onMarkdownChange) return
      const lines = markdown.split('\n')
      const lineIndex = parseInt(id.replace('heading-', ''), 10)

      if (isNaN(lineIndex) || !lines[lineIndex]) return

      // Replace label, keeping hashes
      const line = lines[lineIndex]
      if (line.match(/^(#+)\s/)) {
        lines[lineIndex] = line.replace(/^(#+\s+)(.*)/, (_, prefix) => prefix + newLabel)
        onMarkdownChange(lines.join('\n'))
      }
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
        className="bg-background"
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
