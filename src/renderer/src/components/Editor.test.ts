// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Editor as TipTapEditor } from '@tiptap/react'
import Editor from './Editor'

describe('Editor document navigation', () => {
  let root: Root
  let container: HTMLElement
  let flush: () => Promise<boolean>
  let fileChanged: (change: { path: string; newPath?: string }) => void
  const sidecar = 'VideoNotes/Library/Meeting.mp4/note.md'
  const documents = new Map<string, string>()
  const read = vi.fn((path: string) => Promise.resolve(documents.get(path) ?? null))
  const write = vi.fn(async (path: string, content: string) => {
    documents.set(path, content)
  })

  async function open(name: string) {
    await act(async () => {
      container.querySelector<HTMLElement>(`[title="Open ${name}.md"]`)!.click()
    })
  }

  function prose() {
    return container.querySelector<HTMLElement & { editor: TipTapEditor }>('.ProseMirror')!.editor
  }

  beforeEach(async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        unobserve = vi.fn()
        disconnect = vi.fn()
      }
    )
    vi.stubGlobal('localStorage', { getItem: () => null })
    documents.clear()
    for (const name of ['Alpha', 'Beta', 'Gamma']) documents.set(`Notes/${name}.md`, `# ${name}\n`)
    vi.stubGlobal('api', {
      getFiles: async (dir: string) =>
        [...documents.keys(), 'Library/Meeting.mp4']
          .filter((p) => p.startsWith(dir + '/'))
          .map((path) => ({
            name: path.split('/').pop(),
            path,
            isDirectory: false
          })),
      videoNoteContext: async () => ({ notePath: sidecar, assetFolder: 'Snapshots' }),
      createNote: async (path: string, content: string) => {
        if (documents.has(path)) throw new Error('already exists')
        documents.set(path, content)
      },
      tagsGet: async () => ({}),
      windowIsTopmost: async () => false,
      onEditorFlushRequested: (handler: typeof flush) => {
        flush = handler
        return () => {}
      },
      onFileChanged: (handler: typeof fileChanged) => {
        fileChanged = handler
        return () => {}
      },
      onEditorOpenFile: () => () => {},
      takePendingEditorFile: async () => null,
      readNote: read,
      updateNote: write
    })
    container = document.body.appendChild(document.createElement('div'))
    root = createRoot(container)
    await act(async () => root.render(createElement(Editor)))
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('flushes the old file before a switch and starts a separate undo history', async () => {
    await open('Alpha')
    await act(async () => {
      prose().commands.insertContent('draft')
    })
    await open('Beta')
    expect(documents.get('Notes/Alpha.md')).toContain('draft')
    expect(prose().getText().trim()).toBe('Beta')
    expect(prose().can().undo()).toBe(false)
    await act(async () => {
      expect(await flush()).toBe(true)
    })
    expect(documents.get('Notes/Beta.md')).toBe('# Beta\n')
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('keeps the latest selected document when an older read resolves last', async () => {
    let finish!: (content: string) => void
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    await open('Alpha')
    await open('Beta')
    await act(async () => finish('# Stale response'))
    expect(prose().getText().trim()).toBe('Beta')
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps the failed draft visible and retries it before switching', async () => {
    await open('Alpha')
    await act(async () => {
      prose().commands.insertContent('keep me')
    })
    write.mockRejectedValueOnce(new Error('Disk full'))
    await open('Gamma')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Disk full')
    expect(prose().getText()).toContain('keep me')
    await open('Gamma')
    expect(documents.get('Notes/Alpha.md')).toContain('keep me')
    expect(prose().getText().trim()).toBe('Gamma')
  })
  it('continues editing the new path after a rename and drops pending work on deletion', async () => {
    await open('Alpha')
    await act(async () => {
      documents.set('Notes/Moved.md', documents.get('Notes/Alpha.md')!)
      documents.delete('Notes/Alpha.md')
      fileChanged({ path: 'Notes/Alpha.md', newPath: 'Notes/Moved.md' })
      prose().commands.insertContent('renamed')
      expect(await flush()).toBe(true)
    })
    expect(documents.get('Notes/Moved.md')).toContain('renamed')
    await act(async () => {
      prose().commands.insertContent('late edit')
      documents.delete('Notes/Moved.md')
      fileChanged({ path: 'Notes/Moved.md' })
      expect(await flush()).toBe(true)
    })
    expect(documents.has('Notes/Moved.md')).toBe(false)
    expect(container.querySelector('.ProseMirror')).toBeNull()
  })

  it('creates a video sidecar on leaving, then updates the same note with Ctrl-S', async () => {
    const openVideo = () =>
      act(async () => {
        container.querySelector<HTMLElement>('[title="Open Meeting.mp4"]')!.click()
      })
    await openVideo()
    await act(async () => {
      prose().commands.insertContent('Meeting minutes')
      container.querySelector<HTMLElement>('[title="Close Broadcast Editor"]')!.click()
    })
    expect(container.querySelector('.ProseMirror')).toBeNull()
    expect(documents.get(sidecar)).toContain('Meeting minutes')
    await openVideo()
    expect(prose().getText()).toContain('Meeting minutes')
    await act(async () => {
      prose().commands.insertContent('Follow up')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))
    })
    expect(documents.get(sidecar)).toContain('Follow up')
    expect(write).toHaveBeenCalledTimes(1)
  })
  it('edits source Markdown without changing its table, math, metadata, spacing or CRLF', async () => {
    const markdown = [
      '---',
      'title: 数论',
      '---',
      '',
      '| n | φ(n) |',
      '|---|:----:|',
      '| 5 |  4   |',
      '',
      '$$',
      'f(x) = x^2',
      '$$',
      '',
      '- [ ] 复核',
      ''
    ].join('\r\n')
    documents.set('Notes/Alpha.md', markdown)
    await open('Alpha')
    const source = container.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Markdown source"]'
    )!
    expect(source.value).toBe(markdown.replaceAll('\r\n', '\n'))
    expect(container.querySelector('.ProseMirror')).toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        source,
        source.value + '补充'
      )
      source.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await open('Beta')
    expect(documents.get('Notes/Alpha.md')).toBe(markdown + '补充')
    await open('Alpha')
    expect(
      container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Markdown source"]')!.value
    ).toContain('补充')
  })

  it('preserves complex Markdown pasted into a normal note', async () => {
    await open('Alpha')
    const formula = '$$\nE = mc^2\n$$'
    await act(async () => {
      const clipboard = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(clipboard, 'clipboardData', {
        value: { getData: (type: string) => (type === 'text/plain' ? formula : '') }
      })
      prose().view.dom.dispatchEvent(clipboard)
      expect(clipboard.defaultPrevented).toBe(true)
    })
    await open('Beta')
    expect(documents.get('Notes/Alpha.md')).toContain(formula)
  })
  it('previews structured Markdown in Mind-Nexus without writing back its outline', async () => {
    const original =
      '# Title\r\n\r\n| x | y |\r\n|---|---|\r\n| 1 | 2 |\r\n\r\n$$\r\nf(x) = x\r\n$$\r\n'
    documents.set('Notes/Alpha.md', original)
    await open('Alpha')
    await act(async () => {
      container.querySelector<HTMLElement>('[title="Dynamic Mind-Nexus View"]')!.click()
    })
    expect(container.textContent).toContain('Outline preview')
    const labels = [...container.querySelectorAll<HTMLElement>('.react-flow__node-text')].filter(
      (node) => node.textContent?.includes('Title')
    )
    expect(labels).toHaveLength(1)
    await act(async () => {
      labels[0]
        .querySelector<HTMLElement>('[class*="cursor-text"]')!
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(labels[0].querySelector('input')).toBeNull()
    expect(labels[0].querySelector('[title="Add Child Node"]')).toBeNull()
    await act(async () => {
      container.querySelector<HTMLElement>('[title="Edit Markdown source"]')!.click()
    })
    await open('Beta')
    expect(documents.get('Notes/Alpha.md')).toBe(original)
    expect(write).not.toHaveBeenCalled()
  })
})
