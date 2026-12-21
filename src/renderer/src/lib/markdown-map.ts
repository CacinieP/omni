import dagre from 'dagre'

export interface MapData {
  nodes: any[]
  edges: any[]
}

const NODE_WIDTH = 172
const NODE_HEIGHT = 36

interface FenceState {
  char: '`' | '~'
  length: number
}

function updateFenceState(line: string, current: FenceState | null): FenceState | null {
  const match = /^\s*(`{3,}|~{3,})(.*)$/.exec(line)
  if (!match) return current
  const fence = match[1]
  const rest = match[2]
  if (!current) {
    return { char: fence[0] as '`' | '~', length: fence.length }
  }
  if (fence[0] === current.char && fence.length >= current.length && rest.trim() === '') {
    return null
  }
  return current
}

export function addChildHeading(
  markdown: string,
  parentId: string,
  newNodeLabel = 'New Node'
): string | null {
  const lines = markdown.split('\n')
  const lineIndex = parseInt(parentId.replace('heading-', ''), 10)
  if (isNaN(lineIndex) || !lines[lineIndex]) return null

  const parentLine = lines[lineIndex]
  const match = parentLine.match(/^(#+)\s/)
  if (!match) return null

  const parentLevel = match[1].length
  // CommonMark only supports heading levels 1..6.
  const childHashes = '#'.repeat(Math.min(parentLevel + 1, 6))

  // Find insertion point at the end of parent's section, skipping fenced code blocks
  // so `# comments` inside Python/Bash blocks never split the fence (#71).
  let insertIndex = lineIndex + 1
  let fence: FenceState | null = null
  while (insertIndex < lines.length) {
    const line = lines[insertIndex]
    const nextFence = updateFenceState(line, fence)
    if (fence || nextFence) {
      fence = nextFence
      insertIndex++
      continue
    }
    const hMatch = line.match(/^(#{1,6})\s/)
    if (hMatch && hMatch[1].length <= parentLevel) {
      break
    }
    insertIndex++
  }

  lines.splice(insertIndex, 0, '', `${childHashes} ${newNodeLabel}`)
  return lines.join('\n')
}

export function renameHeading(markdown: string, id: string, newLabel: string): string | null {
  const clean = newLabel.replace(/[\r\n]+/g, ' ').trim()
  if (!clean) return null
  const lines = markdown.split('\n')
  const lineIndex = parseInt(id.replace('heading-', ''), 10)
  if (isNaN(lineIndex) || !lines[lineIndex]) return null

  const line = lines[lineIndex]
  if (!line.match(/^(#+)\s/)) return null
  lines[lineIndex] = line.replace(/^(#+\s+)(.*)/, (_, prefix) => prefix + clean)
  return lines.join('\n')
}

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
  let fence: FenceState | null = null

  lines.forEach((line, index) => {
    // Code fences: a `# comment` inside a fence is code, not a heading — and
    // must never become a renamable node (the write-back would edit code).
    const nextFence = updateFenceState(line, fence)
    if (fence || nextFence) {
      fence = nextFence
      if (currentContent.length < 10) currentContent.push(line)
      return
    }

    const match = line.match(/^(#{1,6})\s+(.*)/)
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
