import dagre from 'dagre'

export interface MapData {
  nodes: any[]
  edges: any[]
}

const NODE_WIDTH = 172
const NODE_HEIGHT = 36

export function parseMarkdownToMap(markdown: string): MapData {
  const lines = markdown.split('\n')
  const nodes: any[] = []
  const edges: any[] = []

  // Virtual root: content before the first heading and headings without a
  // parent still belong to the map instead of silently vanishing.
  const rootNode = {
    id: 'root',
    type: 'text',
    data: { label: 'Note', level: 0, preview: '' },
    position: { x: 0, y: 0 }
  }
  nodes.push(rootNode)

  // Track hierarchy: { level: number, id: string }
  const stack: { level: number; id: string }[] = [{ level: 0, id: 'root' }]

  let currentContent: string[] = []
  let lastNode: any = rootNode
  let inFence = false

  lines.forEach((line, index) => {
    // Code fences: a `# comment` inside a fence is code, not a heading — and
    // must never become a renamable node (the write-back would edit code).
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      if (currentContent.length < 10) currentContent.push(line)
      return
    }
    if (inFence) {
      if (currentContent.length < 10) currentContent.push(line)
      return
    }

    const match = line.match(/^(#+)\s+(.*)/)
    if (match) {
      // If we have a previous node, attach the accumulated content to it
      if (lastNode) {
        lastNode.data.preview = currentContent.join('\n').trim()
      }
      // Reset content buffer
      currentContent = []

      const level = match[1].length
      const label = match[2].trim()
      const id = `heading-${index}`

      // Create Node
      const newNode = {
        id,
        type: 'text',
        data: { label, level, preview: '' },
        position: { x: 0, y: 0 }
      }
      nodes.push(newNode)
      lastNode = newNode

      // Create Edge (root catches top-level and parentless headings)
      while (stack.length > 0 && stack[stack.length - 1].level >= level) {
        stack.pop()
      }

      const parent = stack[stack.length - 1]
      edges.push({
        id: `e-${parent.id}-${id}`,
        source: parent.id,
        target: id,
        type: 'smoothstep',
        animated: true
      })

      // Push self
      stack.push({ level, id })
    } else {
      if (currentContent.length < 10) {
        currentContent.push(line)
      } else if (currentContent.length === 10) {
        currentContent.push('...')
      }
    }
  })

  // Attach content to the very last node
  if (lastNode) {
    lastNode.data.preview = currentContent.join('\n').trim()
  }

  return getLayoutedElements(nodes, edges)
}

function getLayoutedElements(nodes, edges) {
  const dagreGraph = new dagre.graphlib.Graph()
  dagreGraph.setDefaultEdgeLabel(() => ({}))

  dagreGraph.setGraph({ rankdir: 'LR' })

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT })
  })

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target)
  })

  dagre.layout(dagreGraph)

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id)
    return {
      ...node,
      targetPosition: 'left',
      sourcePosition: 'right',
      position: {
        x: nodeWithPosition.x - NODE_WIDTH / 2,
        y: nodeWithPosition.y - NODE_HEIGHT / 2
      }
    }
  })

  return { nodes: layoutedNodes, edges }
}
