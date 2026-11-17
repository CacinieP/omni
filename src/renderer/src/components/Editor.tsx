import { useEffect, useState, useCallback, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import {
  FileText,
  Save,
  Plus,
  FilePlus,
  PenTool,
  Trash2,
  Edit2,
  Network,
  Type,
  Video,
  Play,
  Pin,
  PinOff,
  FolderOpen,
  Upload,
  Globe,
  Loader2,
  Search,
  PanelLeft,
  PanelRight,
  Presentation,
  FileType,
  Sparkles,
  Check,
  AlertCircle
} from 'lucide-react'
import { cn } from '../lib/utils'
import MindMap from './MindMap'
import WindowControls from './WindowControls'
import {
  htmlToMarkdown,
  markdownToHtml,
  noteToEditorHtml,
  markdownPasteHandler
} from '../lib/markdown'
import { FindReplace } from './FindReplace'
import { VideoEditor } from './VideoEditor'

function Editor(): React.JSX.Element {
  useEffect(() => {
    const saved = localStorage.getItem('omni-theme')
    const isDark = saved ? saved === 'dark' : true
    document.documentElement.classList.toggle('dark', isDark)
  }, [])

  // State for Files
  const [files, setFiles] = useState<{ name: string; path: string; type: 'note' | 'video' }[]>([])
  const [activeFile, setActiveFile] = useState<{
    path: string
    name: string
    type: 'note' | 'video'
    notePath?: string
  } | null>(null)
  const [viewMode, setViewMode] = useState<'text' | 'map' | 'video'>('text')
  // context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    file: { name: string; path: string }
  } | null>(null)
  const [renaming, setRenaming] = useState<{ path: string; newName: string } | null>(null)
  const [showFindReplace, setShowFindReplace] = useState(false)
  const [clipModal, setClipModal] = useState({ show: false, url: '', loading: false })
  const [searchQuery, setSearchQuery] = useState('')
  const [tagsMap, setTagsMap] = useState<Record<string, string[]>>({})
  const [showTagInput, setShowTagInput] = useState<string | null>(null)
  const [newTag, setNewTag] = useState('')
  const [videoNoteContent, setVideoNoteContent] = useState('')
  const [isTopmost, setIsTopmost] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  // Export State
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [, forceUpdate] = useState(0)
  // Save lifecycle: idle → saving → saved | error. Autosave keeps this honest.
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState('')
  // AI Assist (uses the configured General Intelligence endpoint)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState('')
  const aiRef = useRef<HTMLDivElement>(null)
  const exportRef = useRef<HTMLDivElement>(null)

  // Click-outside closes the AI / Export popovers so they never linger over
  // the toolbar / window controls.
  useEffect(() => {
    if (!aiOpen && !exportMenuOpen) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (aiOpen && aiRef.current && !aiRef.current.contains(t)) setAiOpen(false)
      if (exportMenuOpen && exportRef.current && !exportRef.current.contains(t))
        setExportMenuOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [aiOpen, exportMenuOpen])

  // Editor setup
  const editor = useEditor({
    // Image: video snapshots and Vault VLM analyses insert <img>/![...](...);
    // without this extension TipTap's schema silently strips them on save.
    extensions: [StarterKit, Image.configure({ allowBase64: false })],
    content: '# Hello OmniEditor',
    editorProps: {
      ...markdownPasteHandler(),
      attributes: {
        class:
          'prose prose-zinc dark:prose-invert max-w-none focus:outline-none min-h-[500px] text-lg font-light leading-relaxed'
      }
    }
  })

  const checkTopmost = async () => {
    const top = await window.api.windowIsTopmost()
    setIsTopmost(top)
  }

  const toggleTopmost = async () => {
    const newState = await window.api.windowToggleTopmost()
    setIsTopmost(newState)
  }

  const loadTags = async () => {
    const tags = await window.api.tagsGet()
    setTagsMap(tags)
  }

  const loadFiles = async () => {
    try {
      const notes = (await window.api.getFiles('Notes'))
        .filter((f) => f.name.endsWith('.md'))
        .map((f) => ({ ...f, type: 'note' as const }))
      const library = (await window.api.getFiles('Library'))
        .filter((f) => f.name.match(/\.(mp4|webm|mkv|mov)$/))
        .map((f) => ({ ...f, type: 'video' as const }))
      const inbox = (await window.api.getFiles('Inbox'))
        .filter((f) => f.name.match(/\.(mp4|webm|mkv|mov)$/))
        .map((f) => ({ ...f, type: 'video' as const }))

      setFiles([...notes, ...library, ...inbox])
      loadTags()
    } catch (e) {
      console.error(e)
    }
  }

  const handleImport = async () => {
    const res = await window.api.importFile('Notes')
    if (res && res.imported > 0) loadFiles()
  }

  const handleAddTag = async (path: string) => {
    if (!newTag.trim()) return
    const currentTags = tagsMap[path] || []
    if (!currentTags.includes(newTag)) {
      const newMap = { ...tagsMap, [path]: [...currentTags, newTag] }
      setTagsMap(newMap)
      await window.api.tagsUpdate(newMap)
    }
    setNewTag('')
    setShowTagInput(null)
  }

  useEffect(() => {
    loadFiles()
    checkTopmost()
    // Close context menu on click elsewhere
    const handleClick = () => {
      setContextMenu(null)
      setShowTagInput(null)
    }
    window.addEventListener('click', handleClick)
    return () => window.removeEventListener('click', handleClick)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: loadFiles/checkTopmost are stable one-shot loaders, not render-derived
  }, [])

  // Pick up files created/imported in other windows when this one refocuses.
  const loadFilesRef = useRef(loadFiles)
  useEffect(() => {
    loadFilesRef.current = loadFiles
  })
  useEffect(() => {
    const onFocus = () => {
      void loadFilesRef.current()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const filteredFiles = files.filter((f) => {
    const matchesName = f.name.toLowerCase().includes(searchQuery.toLowerCase())
    const itemTags = tagsMap[f.path] || []
    const matchesTag = itemTags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()))
    return matchesName || matchesTag
  })

  const openFile = async (file: { path: string; type: 'note' | 'video' }) => {
    if (file.type === 'note') {
      const fileName = file.path.split(/[/\\]/).pop() || ''
      setActiveFile({ ...file, name: fileName })
      setViewMode('text')
      try {
        const content = await window.api.readFile(file.path)
        editor?.commands.setContent(await noteToEditorHtml(content))
      } catch (e) {
        console.error('Failed to open file', e)
      }
    } else {
      // Video Mode
      const dir = file.path.substring(0, file.path.lastIndexOf('/'))
      const name = file.path.substring(file.path.lastIndexOf('/') + 1, file.path.lastIndexOf('.'))
      const notePath = `${dir}/${name}.md`

      let videoContent = '# Video Note\n'
      try {
        const existing = await window.api.readFile(notePath)
        if (existing) videoContent = existing
      } catch {
        // If fail, we assume it doesn't exist
      }
      videoContent = await noteToEditorHtml(videoContent)

      const fileName = file.path.split(/[/\\]/).pop() || ''
      setVideoNoteContent(videoContent)
      setActiveFile({ ...file, name: fileName, notePath })
      setViewMode('video')
    }
  }

  // Cross-window "open this file": Recent Activity / search results in Flow
  // target the existing editor through IPC; a queued file is claimed on mount.
  const openFileRef = useRef(openFile)
  openFileRef.current = openFile
  useEffect(() => {
    window.api.takePendingEditorFile().then((pending) => {
      if (pending?.path) openFileRef.current(pending as { path: string; type: 'note' | 'video' })
    })
    return window.api.onEditorOpenFile((payload) =>
      openFileRef.current(payload as { path: string; type: 'note' | 'video' })
    )
  }, [])

  const saveNote = useCallback(async () => {
    if (!activeFile || activeFile.type !== 'note' || !editor) return
    setSaveState('saving')
    try {
      const content = htmlToMarkdown(editor.getHTML())
      await window.api.writeFile(activeFile.path, content)
      setSaveState('saved')
      setSaveError('')
    } catch (e: any) {
      // A failed write must never be silent: surface it and keep the content
      // in the editor so the user can retry.
      console.error('Save failed', e)
      setSaveState('error')
      setSaveError(e?.message || 'Unknown write error')
    }
  }, [activeFile, editor])

  // Debounced autosave: every edit lands on disk ~1.2s after typing stops.
  // Switching files cancels the pending timer (cleanup), so a late save can
  // never write the previous note's content into the new file.
  useEffect(() => {
    if (!editor || !activeFile || activeFile.type !== 'note') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const onUpdate = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => void saveNote(), 1200)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
      clearTimeout(timer)
    }
  }, [editor, activeFile, saveNote])

  const runAiAssist = async (): Promise<void> => {
    if (!editor || !aiPrompt.trim() || aiBusy) return
    setAiBusy(true)
    setAiError('')
    try {
      const md = htmlToMarkdown(editor.getHTML())
      const reply = await window.api.aiTextChat([
        {
          role: 'system',
          content:
            'You are a writing assistant inside a Markdown note app. Reply with Markdown only, no preamble or code fences around the whole answer. Match the language of the note and the instruction.'
        },
        { role: 'user', content: `Instruction: ${aiPrompt.trim()}\n\n---\nNote content:\n${md}` }
      ])
      editor.commands.focus('end')
      editor.commands.insertContent(await markdownToHtml(`\n\n---\n\n${reply}\n`))
      setAiOpen(false)
      setAiPrompt('')
    } catch (e: any) {
      setAiError(e?.message || 'AI request failed')
    } finally {
      setAiBusy(false)
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        saveNote()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [saveNote])

  const createNote = async () => {
    const name = `Untitled-${Date.now()}.md`
    const relPath = `Notes/${name}`
    await window.api.writeFile(relPath, '# New Note\n')
    await loadFiles()

    const notes = await window.api.getFiles('Notes')
    const file = notes.find((f) => f.name === name)
    if (file) openFile({ ...file, type: 'note' })
  }

  const clipUrl = async () => {
    if (!clipModal.url) return
    setClipModal((prev) => ({ ...prev, loading: true }))
    try {
      const data = await window.api.clipUrl(clipModal.url)
      const sanitizedTitle = data.title.replace(/[:\\/*?"<>|]/g, '').substring(0, 50)
      const name = `${sanitizedTitle}-${Date.now()}.md`
      const relPath = `Notes/${name}`
      const finalContent = `# ${data.title}\n\n[Source](${data.url})\n\n---\n\n${data.content}`

      await window.api.writeFile(relPath, finalContent)
      await loadFiles()

      const notes = await window.api.getFiles('Notes')
      const file = notes.find((f) => f.name === name)

      setClipModal({ show: false, url: '', loading: false })
      if (file) openFile({ ...file, type: 'note' })
    } catch (e: any) {
      console.error(e)
      alert(`Clipping failed: ${e.message}`)
      setClipModal((prev) => ({ ...prev, loading: false }))
    }
  }

  const handleContextMenu = (e: React.MouseEvent, file: { name: string; path: string }) => {
    e.preventDefault()
    e.stopPropagation()
    // Clamp into the viewport so a right-click near an edge never spawns the
    // menu off-screen (menu is w-48 = 192px, up to ~150px tall).
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - 200))
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - 158))
    setContextMenu({ x, y, file })
  }

  const handleDelete = async (targetPath?: string) => {
    const path = targetPath || contextMenu?.file.path
    if (path) {
      if (!confirm('Are you sure you want to delete this asset?')) return
      try {
        await window.api.deleteFile(path)

        // Clean up tags
        if (tagsMap[path]) {
          const newTagsMap = { ...tagsMap }
          delete newTagsMap[path]
          setTagsMap(newTagsMap)
          await window.api.tagsUpdate(newTagsMap)
        }

        if (activeFile?.path === path) setActiveFile(null)
        loadFiles()
      } catch (e) {
        console.error(e)
      }
    }
  }

  const startRename = (file?: { path: string; name: string }) => {
    const target = file || contextMenu?.file
    if (target) {
      // Strip extension for cleaner UI
      const nameWithoutExt = target.name.replace(/\.[^.]+$/, '')
      setRenaming({ path: target.path, newName: nameWithoutExt })
      setContextMenu(null)
    }
  }

  const handleRenameSubmit = async () => {
    if (renaming) {
      const trimmedName = renaming.newName.trim()
      if (
        !trimmedName ||
        trimmedName ===
          renaming.path
            .split('/')
            .pop()
            ?.replace(/\.[^.]+$/, '')
      ) {
        setRenaming(null)
        return
      }

      const lastSlash = Math.max(renaming.path.lastIndexOf('/'), renaming.path.lastIndexOf('\\'))
      const dir = lastSlash !== -1 ? renaming.path.substring(0, lastSlash) : ''
      const oldName = renaming.path.substring(lastSlash + 1)
      const extMatch = oldName.match(/\.[^.]+$/)
      const ext = extMatch ? extMatch[0] : ''

      const baseName = trimmedName.endsWith(ext) ? trimmedName : `${trimmedName}${ext}`
      const newPath = dir ? `${dir}/${baseName}` : baseName

      try {
        await window.api.renameFile(renaming.path, newPath)

        // Migrate tags
        if (tagsMap[renaming.path]) {
          const newTagsMap = { ...tagsMap }
          newTagsMap[newPath] = tagsMap[renaming.path]
          delete newTagsMap[renaming.path]
          setTagsMap(newTagsMap)
          await window.api.tagsUpdate(newTagsMap)
        }

        if (activeFile?.path === renaming.path) {
          setActiveFile((prev) => (prev ? { ...prev, path: newPath, name: baseName } : null))
        }
        await loadFiles()
      } catch (e) {
        console.error(e)
      }
      setRenaming(null)
    }
  }

  const handleExport = async (format: 'pptx' | 'docx') => {
    if (!activeFile || activeFile.type !== 'note' || !editor) return
    setIsExporting(true)
    setExportMenuOpen(false)

    try {
      const textToSend = htmlToMarkdown(editor.getHTML())

      const suggestedName = activeFile.name.replace(/\.md$/i, '')

      let result
      if (format === 'pptx') {
        result = await window.api.exportPptx({
          content: textToSend,
          suggestedName
        })
      } else {
        result = await window.api.exportDocx({
          content: textToSend,
          suggestedName
        })
      }

      if (result.canceled) return
      if (result.success) {
        alert(`Export Successful!\nSaved to: ${result.path}`)
      } else {
        alert(`Export Failed: ${result.error}`)
      }
    } catch (e) {
      console.error(e)
      alert('Export failed unexpectedly')
    } finally {
      setIsExporting(false)
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault()
        if (viewMode === 'text') {
          setShowFindReplace((prev) => !prev)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [viewMode])

  return (
    <div className="flex h-screen bg-background text-foreground font-sans overflow-hidden relative">
      {/* Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-card/90 backdrop-blur-xl border border-border/50 rounded-2xl shadow-2xl py-2 w-48 transition-all animate-in fade-in zoom-in-95"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          {contextMenu.file.path.match(/\.(mp4|webm|mkv|mov)$/) && (
            <button
              onClick={() => {
                openFile(contextMenu.file as any)
                setContextMenu(null)
              }}
              className="w-full text-left px-4 py-2 text-sm hover:bg-primary hover:text-primary-foreground flex items-center gap-3 transition-colors"
            >
              <Play className="w-4 h-4" /> Initialize Media
            </button>
          )}
          <button
            onClick={() => startRename()}
            className="w-full text-left px-4 py-3 text-sm hover:bg-muted flex items-center gap-3 transition-colors"
          >
            <Edit2 className="w-4 h-4" /> Rename Asset
          </button>
          <div className="h-px bg-border/50 my-1 mx-2" />
          <button
            onClick={() => handleDelete()}
            className="w-full text-left px-4 py-3 text-sm hover:bg-red-500/10 text-red-500 flex items-center gap-3 transition-colors"
          >
            <Trash2 className="w-4 h-4" /> Permanent Delete
          </button>
        </div>
      )}

      {/* Sidebar Toggle */}
      <button
        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        className={cn(
          'absolute top-1/2 -translate-y-1/2 z-40 p-2 bg-card border border-border rounded-full shadow-xl hover:bg-primary hover:text-white transition-all transform',
          isSidebarCollapsed ? 'left-4 translate-x-0' : 'left-[320px] -translate-x-1/2'
        )}
      >
        {isSidebarCollapsed ? (
          <PanelRight className="w-4 h-4" />
        ) : (
          <PanelLeft className="w-4 h-4" />
        )}
      </button>

      {/* Sidebar / Asset Navigator */}
      <div
        className={cn(
          'border-r border-border/30 flex flex-col bg-muted/20 relative drag shrink-0 transition-all duration-300 ease-in-out',
          isSidebarCollapsed ? 'w-0 opacity-0 pointer-events-none overflow-hidden' : 'w-80'
        )}
      >
        <div className="flex border-b border-border/30 px-4 py-6 items-center justify-between gap-2 no-drag">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 shrink-0 bg-primary/20 rounded-xl flex items-center justify-center text-primary shadow-lg shadow-primary/10">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="text-sm font-black uppercase tracking-[0.2em] text-foreground/80 block truncate">
                Navigator
              </span>
              <div className="text-[10px] text-muted-foreground font-bold truncate">
                Omni Assets
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 no-drag shrink-0">
            <button
              onClick={handleImport}
              className="p-2 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-primary rounded-xl transition-all active:scale-95"
              title="Import File"
            >
              <Upload className="w-5 h-5" />
            </button>
            <button
              onClick={() => setClipModal({ ...clipModal, show: true })}
              className="p-2 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-primary rounded-xl transition-all active:scale-95"
              title="New Asset"
            >
              <FilePlus className="w-5 h-5" />
            </button>
            <button
              onClick={() => setClipModal({ ...clipModal, show: true })}
              className="p-2 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-primary rounded-xl transition-all active:scale-95"
              title="Intelligence Capture"
            >
              <Globe className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-4 pb-4 mt-4 no-drag">
          <div className="relative group">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 group-focus-within:text-primary transition-colors" />
            <input
              placeholder="Search assets or tags..."
              className="w-full bg-muted/40 border border-transparent focus:border-primary/20 focus:bg-background rounded-xl pl-9 pr-3 py-2.5 text-xs font-medium outline-none transition-all placeholder:text-muted-foreground/40"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto p-4 pt-0 custom-scrollbar space-y-1 no-drag">
          {filteredFiles.map((file) => (
            <div key={file.path}>
              {renaming?.path === file.path ? (
                <div className="p-2 bg-muted/50 rounded-xl border border-primary/50">
                  <input
                    autoFocus
                    className="bg-transparent border-none outline-none text-sm w-full font-bold"
                    value={renaming.newName}
                    onChange={(e) => setRenaming({ ...renaming, newName: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleRenameSubmit()
                      if (e.key === 'Escape') setRenaming(null)
                    }}
                    onBlur={handleRenameSubmit}
                  />
                </div>
              ) : (
                <div
                  onClick={() => openFile(file)}
                  onContextMenu={(e) => handleContextMenu(e, file)}
                  className={cn(
                    'group/item px-4 py-3.5 rounded-2xl cursor-pointer transition-all active:scale-[0.98] border border-transparent',
                    activeFile?.path === file.path
                      ? 'bg-primary text-primary-foreground shadow-xl shadow-primary/20'
                      : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground hover:border-border/30'
                  )}
                  title={`Open ${file.name}`}
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center transition-colors shadow-inner shrink-0',
                        activeFile?.path === file.path
                          ? 'bg-white/20'
                          : 'bg-muted group-hover/item:bg-primary/10 group-hover/item:text-primary'
                      )}
                    >
                      {file.type === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-medium text-sm">{file.name}</div>

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {(tagsMap[file.path] || []).map((t) => (
                          <span
                            key={t}
                            className={cn(
                              'text-[8px] px-1.5 py-0.5 rounded uppercase tracking-wider font-bold',
                              activeFile?.path === file.path
                                ? 'bg-white/20 text-white/90'
                                : 'bg-muted/80 text-muted-foreground/70'
                            )}
                          >
                            {t}
                          </span>
                        ))}
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setShowTagInput(file.path)
                          }}
                          className={cn(
                            'opacity-0 group-hover/item:opacity-100 transition-opacity text-[8px] px-1.5 py-0.5 rounded uppercase tracking-wider font-bold flex items-center gap-1',
                            activeFile?.path === file.path
                              ? 'bg-white/10 hover:bg-white/30 text-white/80'
                              : 'bg-primary/5 hover:bg-primary/20 text-primary/70'
                          )}
                        >
                          <Plus className="w-2 h-2" /> Tag
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tag Input Overlay */}
              {showTagInput === file.path && (
                <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    className="w-full bg-background border border-primary/30 rounded px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-primary text-foreground"
                    placeholder="Type tag & press Enter..."
                    autoFocus
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddTag(file.path)}
                    onBlur={() => setShowTagInput(null)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Main Stage */}
      <div className="flex-1 flex flex-col relative h-full bg-background overflow-hidden">
        {activeFile ? (
          viewMode === 'video' ? (
            <VideoEditor
              videoPath={activeFile.path}
              notePath={activeFile.notePath!}
              initialContent={videoNoteContent}
              key={activeFile.path}
              onSave={async (content) => {
                await window.api.writeFile(activeFile.notePath!, htmlToMarkdown(content))
              }}
              onClose={() => setViewMode('text')}
              toggleTopmost={toggleTopmost}
              isTopmost={isTopmost}
            />
          ) : (
            <>
              {/* Professional Toolbar */}
              <div className="min-h-[4rem] border-b border-border/20 flex flex-wrap items-center justify-between px-6 py-2 shrink-0 bg-background sticky top-0 z-20 drag gap-y-2">
                <div className="no-drag min-w-0 max-w-full">
                  {renaming?.path === activeFile.path ? (
                    <input
                      autoFocus
                      className="bg-muted/50 border border-primary/30 rounded-lg px-2 py-1 text-lg font-bold outline-none w-full"
                      value={renaming.newName}
                      onChange={(e) => setRenaming({ ...renaming, newName: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameSubmit()
                        if (e.key === 'Escape') setRenaming(null)
                      }}
                      onBlur={handleRenameSubmit}
                    />
                  ) : (
                    <div
                      className="flex items-center gap-2 group cursor-pointer"
                      onClick={() => startRename(activeFile)}
                      title="Click to rename"
                    >
                      <h2 className="text-lg font-bold tracking-tight text-foreground truncate max-w-sm group-hover:text-primary transition-colors">
                        {activeFile.path
                          .split(/[/\\]/)
                          .pop()
                          ?.replace(/\.[^.]+$/, '')}
                      </h2>
                      <Edit2 className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-all" />
                    </div>
                  )}
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground mt-0.5">
                    {activeFile.type === 'note' ? 'FUSION DOCUMENT' : 'MEDIA INSIGHT'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-2 no-drag min-w-0">
                  <div className="flex bg-muted/50 rounded-2xl p-1.5 border border-border/30 shadow-inner">
                    <button
                      onClick={() => setViewMode('text')}
                      className={cn(
                        'px-4 py-2 rounded-xl flex items-center gap-2 text-xs font-bold transition-all',
                        viewMode === 'text'
                          ? 'bg-card text-primary shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                      title="Standard Text Mode"
                    >
                      <Type className="w-4 h-4" /> Compose
                    </button>
                    <button
                      onClick={() => setViewMode('map')}
                      className={cn(
                        'px-4 py-2 rounded-xl flex items-center gap-2 text-xs font-bold transition-all',
                        viewMode === 'map'
                          ? 'bg-primary text-primary-foreground shadow-md'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                      title="Dynamic Mind-Nexus View"
                    >
                      <Network className="w-4 h-4" /> Mind-Nexus
                    </button>
                  </div>
                  <button
                    onClick={saveNote}
                    className="flex items-center gap-3 text-sm bg-primary text-primary-foreground font-black uppercase tracking-widest px-6 py-3 rounded-2xl hover:scale-105 active:scale-95 transition-all shadow-xl shadow-primary/20"
                    title={
                      saveState === 'error'
                        ? `Save failed: ${saveError} — click to retry`
                        : 'Save Asset to Disk (autosaves while typing)'
                    }
                  >
                    {saveState === 'saving' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : saveState === 'error' ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : saveState === 'saved' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    {saveState === 'error'
                      ? 'Retry Save'
                      : saveState === 'saved'
                        ? 'Saved'
                        : 'Publish'}
                  </button>

                  {/* AI Assist */}
                  <div className="relative inline-block text-left no-drag" ref={aiRef}>
                    <button
                      onClick={() => setAiOpen(!aiOpen)}
                      className="flex items-center gap-2 text-xs font-black uppercase tracking-widest px-4 py-3 rounded-2xl bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-all border border-border/30"
                      title="Ask the configured text model to rewrite, summarize or continue this note"
                    >
                      <Sparkles className="w-4 h-4" /> AI
                    </button>
                    {aiOpen && (
                      <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-card border border-border/50 shadow-2xl p-4 z-50 animate-in fade-in zoom-in-95">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">
                          AI Assist · appends result to note
                        </p>
                        <textarea
                          autoFocus
                          rows={3}
                          className="w-full bg-muted/40 border border-border/50 rounded-xl p-3 text-xs outline-none focus:border-primary/50 resize-none"
                          placeholder="e.g. Summarize this note in 5 bullets / Continue writing / Translate to English"
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runAiAssist()
                            if (e.key === 'Escape') setAiOpen(false)
                          }}
                          disabled={aiBusy}
                        />
                        {aiError && (
                          <p className="text-[10px] text-red-500 mt-2 break-all">{aiError}</p>
                        )}
                        <div className="flex justify-end gap-2 mt-3">
                          <button
                            onClick={() => setAiOpen(false)}
                            className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                            disabled={aiBusy}
                          >
                            Cancel
                          </button>
                          <button
                            onClick={runAiAssist}
                            disabled={aiBusy || !aiPrompt.trim()}
                            className="flex items-center gap-2 px-4 py-1.5 bg-primary text-primary-foreground text-[10px] font-black uppercase tracking-wider rounded-xl disabled:opacity-50"
                          >
                            {aiBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                            {aiBusy ? 'Thinking…' : 'Run'}
                          </button>
                        </div>
                        <p className="text-[9px] text-muted-foreground/60 mt-2">
                          Uses Settings → AI Models → General Intelligence. Configure it in the Flow
                          window.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Export Menu */}
                  <div className="relative inline-block text-left no-drag" ref={exportRef}>
                    <button
                      onClick={() => setExportMenuOpen(!exportMenuOpen)}
                      className="flex items-center gap-2 text-xs font-black uppercase tracking-widest px-4 py-3 rounded-2xl bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-all border border-border/30"
                    >
                      <Presentation className="w-4 h-4" /> Export
                    </button>
                    {exportMenuOpen && (
                      <div className="absolute right-0 mt-2 w-56 origin-top-right rounded-2xl bg-card border border-border/50 shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95">
                        <button
                          disabled={isExporting}
                          onClick={() => handleExport('pptx')}
                          className="w-full text-left px-3 py-2 text-xs font-bold rounded-xl hover:bg-primary/10 hover:text-primary flex items-center gap-2 transition-colors disabled:opacity-50"
                        >
                          <Presentation className="w-4 h-4" /> To PowerPoint
                        </button>
                        <button
                          disabled={isExporting}
                          onClick={() => handleExport('docx')}
                          className="w-full text-left px-3 py-2 text-xs font-bold rounded-xl hover:bg-primary/10 hover:text-primary flex items-center gap-2 transition-colors disabled:opacity-50"
                        >
                          <FileType className="w-4 h-4" /> To Word Doc
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="w-px h-8 bg-border/20 mx-1" />

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => activeFile && window.api.showItemInFolder(activeFile.path)}
                      className="p-2 rounded-xl border border-border/30 text-muted-foreground hover:bg-muted/50 transition-all shadow-sm"
                      title="Show in Explorer"
                    >
                      <FolderOpen className="w-4 h-4" />
                    </button>
                    <button
                      onClick={toggleTopmost}
                      className={cn(
                        'p-2 rounded-xl border border-border/30 transition-all hover:bg-muted/50 shadow-sm',
                        isTopmost
                          ? 'text-primary bg-primary/10 border-primary'
                          : 'text-muted-foreground'
                      )}
                      title={isTopmost ? 'Unpin Editor' : 'Pin to Top'}
                    >
                      {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                    </button>
                    <WindowControls closeTitle="Shutdown Editor" />
                  </div>
                </div>
              </div>

              {viewMode === 'text' ? (
                <div className="flex-1 min-h-0 overflow-auto p-12 custom-scrollbar relative animate-in fade-in duration-500 no-drag">
                  {showFindReplace && (
                    <FindReplace editor={editor} onClose={() => setShowFindReplace(false)} />
                  )}
                  <div className="max-w-4xl mx-auto">
                    <EditorContent editor={editor} />
                  </div>
                </div>
              ) : (
                <div className="flex-1 h-full animate-in zoom-in-95 duration-500 no-drag">
                  <MindMap
                    markdown={editor ? htmlToMarkdown(editor.getHTML()) : ''}
                    onMarkdownChange={async (newMd) => {
                      const newHtml = await markdownToHtml(newMd)
                      editor?.commands.setContent(newHtml as string)
                      forceUpdate((n) => n + 1)
                      if (activeFile?.path) {
                        await window.api.writeFile(activeFile.path, newMd)
                      }
                    }}
                  />
                </div>
              )}
            </>
          )
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-8 animate-in fade-in duration-700 relative">
            {/* Global Window Controls (Idle State) */}
            <div className="absolute top-8 right-8 flex items-center gap-1.5 no-drag">
              <button
                onClick={toggleTopmost}
                className={cn(
                  'p-2 rounded-xl border border-border/30 transition-all hover:bg-muted/50 shadow-sm',
                  isTopmost ? 'text-primary bg-primary/10 border-primary' : 'text-muted-foreground'
                )}
                title={isTopmost ? 'Unpin Editor' : 'Pin to Top'}
              >
                {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              </button>
              <WindowControls closeTitle="Shutdown Editor" />
            </div>
            <div className="w-32 h-32 bg-muted/30 rounded-[3rem] border border-border/50 flex items-center justify-center group shadow-inner no-drag">
              <PenTool className="w-12 h-12 opacity-20 group-hover:opacity-40 transition-opacity" />
            </div>
            <div className="text-center no-drag">
              <h3 className="text-2xl font-light tracking-widest text-foreground/50 uppercase">
                Stage Idle
              </h3>
              <p className="text-xs font-bold mt-2 uppercase tracking-[0.2em] opacity-40">
                Initialize an asset from the navigator
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Web Clip Modal */}
      {clipModal.show && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/60 backdrop-blur-md p-6 animate-in fade-in duration-300">
          <div className="bg-card border border-border/50 rounded-[2.5rem] shadow-2xl p-10 w-full max-w-xl animate-in zoom-in-95 duration-300">
            <div className="flex items-center gap-4 mb-8">
              <div className="w-12 h-12 bg-primary/20 rounded-2xl flex items-center justify-center text-primary">
                <FilePlus className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Create New Asset</h2>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground mt-0.5">
                  Initialize a blank note or capture intelligence
                </p>
              </div>
            </div>

            <div className="space-y-6">
              <button
                onClick={() => {
                  createNote()
                  setClipModal({ show: false, url: '', loading: false })
                }}
                className="w-full flex items-center justify-between p-5 bg-muted/30 border border-border/50 rounded-2xl hover:bg-primary/5 hover:border-primary/30 transition-all group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-background border border-border/50 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-bold">New Blank Note</div>
                    <p className="text-[10px] text-muted-foreground uppercase font-medium">
                      Create an empty markdown file
                    </p>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground group-hover:text-primary transition-colors">
                  <Plus className="w-4 h-4" />
                </div>
              </button>

              <div className="relative py-2 flex items-center">
                <div className="flex-grow border-t border-border/20"></div>
                <span className="flex-shrink mx-4 text-[9px] font-black uppercase text-muted-foreground/50 tracking-widest">
                  or clip from web
                </span>
                <div className="flex-grow border-t border-border/20"></div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground ml-1">
                  Intelligence Source (URL)
                </label>
                <input
                  autoFocus
                  className="w-full bg-muted/30 border border-border/50 rounded-2xl p-4 text-sm outline-none focus:border-primary/50 transition-all font-medium"
                  placeholder="https://example.com/article"
                  value={clipModal.url}
                  onChange={(e) => setClipModal({ ...clipModal, url: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !clipModal.loading) clipUrl()
                  }}
                  disabled={clipModal.loading}
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  onClick={() => setClipModal({ show: false, url: '', loading: false })}
                  className="px-6 py-3 text-xs font-black uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors"
                  disabled={clipModal.loading}
                >
                  Abort
                </button>
                <button
                  onClick={clipUrl}
                  disabled={clipModal.loading || !clipModal.url}
                  className="flex items-center gap-3 px-8 py-3 bg-primary text-primary-foreground rounded-2xl font-black uppercase tracking-widest text-xs hover:scale-105 active:scale-95 transition-all shadow-xl shadow-primary/20 disabled:opacity-50 disabled:scale-100"
                >
                  {clipModal.loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                  {clipModal.loading ? 'Engaging Engine...' : 'Capture Content'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Editor
