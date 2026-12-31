import React, { useEffect, useState, useRef } from 'react'
import {
  X,
  AlertCircle,
  Film,
  Pin,
  PinOff,
  Book,
  FileText,
  Sun,
  Moon,
  Upload,
  FolderOpen,
  Trash2,
  Edit,
  Tag,
  Calendar,
  ArrowUpDown,
  ScanText,
  Search,
  PanelLeft,
  PanelRight,
  Download,
  FilePlus
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { assetKind, assetUrl } from '../../../shared/assets'
import { buildRenamePath, nameWithoutExtension } from '../lib/rename'
import {
  loadWorkspaceAssets,
  openWorkspaceAsset,
  type WorkspaceAsset
} from '../lib/workspaceAssets'
import { ReactReader, ReactReaderStyle, type IReactReaderStyle } from 'react-reader'
import type { Rendition } from 'epubjs'
import { cn } from '../lib/utils'
import { applyThemeClass, readStoredThemeIsDark, subscribeThemeSync } from '../lib/theme'
import WindowControls from './WindowControls'

function Vault(): React.JSX.Element {
  const [items, setItems] = useState<WorkspaceAsset[]>([])
  const [params, setParams] = useSearchParams()
  const opened = params.get('open') || ''
  const kind = assetKind(opened)
  const playingFile = kind === 'video' || kind === 'image' ? opened : null
  const readingBook = /\.epub$/i.test(opened) ? opened : null
  const [playbackRate, setPlaybackRate] = useState(1)
  const [failedFile, setFailedFile] = useState<string | null>(null)
  const [isTopmost, setIsTopmost] = useState(false)
  const [section, setSection] = useState<'bookshelf' | 'notebooks' | 'gallery'>('bookshelf')
  const [viewMode, setViewMode] = useState<'list' | 'cover'>('cover')
  const [clip, setClip] = useState<{ book: string; text: string } | null>(null)
  const selectedText = clip?.book === readingBook ? clip?.text : null
  const [page, setPage] = useState<{ book: string; location: string | number } | null>(null)
  const [tagFilter, setTagFilter] = useState<string>('')
  const [isDarkMode, setIsDarkMode] = useState(readStoredThemeIsDark)
  const [tagsMap, setTagsMap] = useState<Record<string, string[]>>({})
  const [sortMode, setSortMode] = useState<'date-desc' | 'date-asc' | 'name'>('date-desc')
  const [editingItem, setEditingItem] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [showTagInput, setShowTagInput] = useState<string | null>(null)
  const [newTag, setNewTag] = useState('')
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [analyzingPath, setAnalyzingPath] = useState<string | null>(null)
  // The fullscreen player's own <video>; document.querySelector('video') used
  // to hit the first grid thumbnail instead, so speed buttons did nothing.
  const playerVideoRef = useRef<HTMLVideoElement>(null)
  const renditionRef = useRef<Rendition | null>(null)

  const readerStyles: IReactReaderStyle = isDarkMode
    ? {
        ...ReactReaderStyle,
        readerArea: {
          ...ReactReaderStyle.readerArea,
          backgroundColor: '#2c2c2c',
          color: '#ededed'
        },
        titleArea: {
          ...ReactReaderStyle.titleArea,
          color: '#a3a3a3'
        },
        arrow: {
          ...ReactReaderStyle.arrow,
          color: '#a3a3a3'
        },
        arrowHover: {
          ...ReactReaderStyle.arrowHover,
          color: '#b08968'
        },
        tocArea: {
          ...ReactReaderStyle.tocArea,
          background: '#1f1f1f',
          color: '#ededed'
        },
        tocButtonExpanded: {
          ...ReactReaderStyle.tocButtonExpanded,
          background: '#2c2c2c'
        },
        tocButtonBar: {
          ...ReactReaderStyle.tocButtonBar,
          background: '#ededed'
        }
      }
    : ReactReaderStyle

  useEffect(() => {
    const rendition = renditionRef.current
    if (!rendition) return
    if (isDarkMode) {
      rendition.themes.override('color', '#ededed')
      rendition.themes.override('background', '#2c2c2c')
    } else {
      rendition.themes.override('color', '#121212')
      rendition.themes.override('background', '#fafafa')
    }
  }, [isDarkMode])

  const openMedia = (path: string) => {
    setFailedFile(null)
    setParams({ open: path }, { replace: true })
  }

  const openBook = (book: WorkspaceAsset) => {
    if (/\.pdf$/i.test(book.path)) void openWorkspaceAsset(book)
    else setParams({ open: book.path }, { replace: true })
  }

  const closeAsset = () => {
    setSection(readingBook ? 'bookshelf' : 'gallery')
    setFailedFile(null)
    setClip(null)
    setParams({}, { replace: true })
  }

  useEffect(() => {
    applyThemeClass(isDarkMode)
    localStorage.setItem('omni-theme', isDarkMode ? 'dark' : 'light')
  }, [isDarkMode])

  useEffect(() => subscribeThemeSync(setIsDarkMode), [])

  const toggleTopmost = async () => {
    const next = await window.api.windowToggleTopmost()
    setIsTopmost(next)
  }

  const loadLibrary = async () => {
    try {
      const [files, tags] = await Promise.all([loadWorkspaceAssets(), window.api.tagsGet()])
      setItems(files)
      setTagsMap(tags)
    } catch (e) {
      console.error(e)
    }
  }

  useEffect(() => {
    let cancelled = false
    loadWorkspaceAssets()
      .then((items) => {
        if (!cancelled) setItems(items)
      })
      .catch(console.error)
    window.api.tagsGet().then((tags) => {
      if (!cancelled) setTagsMap(tags)
    })
    window.api.windowIsTopmost().then((top) => {
      if (!cancelled) setIsTopmost(top)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Pick up files created/imported in other windows when this one refocuses.
  const loadLibraryRef = useRef(loadLibrary)
  useEffect(() => {
    loadLibraryRef.current = loadLibrary
  })
  useEffect(() => {
    const onFocus = () => {
      void loadLibraryRef.current()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  const handleImport = async () => {
    const target =
      section === 'notebooks' ? 'Notes' : section === 'gallery' ? 'Gallery' : 'Bookshelf'
    const result = await window.api.importFile(target)
    if (result && result.imported) {
      setTagFilter('')
      await loadLibrary()
    }
  }

  const handleDelete = async (path: string) => {
    if (!confirm('Are you sure you want to delete this file?')) return
    try {
      await window.api.deleteFile(path)
      await loadLibrary()
    } catch (error) {
      alert(`Delete failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const handleRename = async (oldPath: string) => {
    if (!renameValue.trim()) {
      setEditingItem(null)
      return
    }
    try {
      const newPath = buildRenamePath(oldPath, renameValue)
      if (newPath !== oldPath) await window.api.renameFile(oldPath, newPath)
      await loadLibrary()
    } catch (error) {
      alert(`Rename failed: ${error instanceof Error ? error.message : String(error)}`)
    }
    setEditingItem(null)
    setRenameValue('')
  }

  const handleAddTag = async (path: string) => {
    if (!newTag.trim()) return
    try {
      setTagsMap(await window.api.addTag(path, newTag.trim()))
      setNewTag('')
      setShowTagInput(null)
    } catch (error) {
      alert(`Could not save tag: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const handleAiAnalysis = async (file: { name: string; path: string }) => {
    if (analyzingPath) return
    setAnalyzingPath(file.path)
    try {
      const text = await window.api.aiVlmOCR(file.path)
      const noteName =
        file.name.replace(/\.[^/.]+$/, '') +
        `_Analysis-${new Date().toISOString().replace(/[:.]/g, '-')}.md`
      const notePath = `Notes/${noteName}`
      const content = `![Image](${assetUrl(file.path)})\n\n# AI Analysis\n\n${text}`

      await window.api.createNote(notePath, content)
      alert(`Analysis complete! Created: ${noteName}`)

      await loadLibrary()
    } catch (e: any) {
      alert(`Analysis failed: ${e.message}`)
    } finally {
      setAnalyzingPath(null)
    }
  }

  const saveHighlight = async (event: React.MouseEvent<HTMLButtonElement>) => {
    const captured = new Date(performance.timeOrigin + event.timeStamp)
    if (!selectedText || !readingBook) return
    try {
      const bookName = readingBook.split(/[/\\]/).pop() || 'Unknown Book'
      const noteName = `Fusion_Clip_${captured.getTime()}.md`
      const notePath = `Notes/${noteName}`
      const content = `> ${selectedText}\n\n-- *${bookName}*\nCaptured: ${captured.toLocaleString()}`

      await window.api.createNote(notePath, content)

      setClip(null)
      if (confirm(`Saved to ${noteName}. Open Editor now?`)) {
        window.api.editorOpenFile({ path: notePath, type: 'note' })
      }
    } catch (e: any) {
      console.error(e)
      alert('Failed to save highlight')
    }
  }

  const filteredItems = items
    .filter((item) => {
      if (section === 'bookshelf' && item.type !== 'book') return false
      if (section === 'notebooks' && item.type !== 'note') return false
      if (section === 'gallery' && item.type !== 'image' && item.type !== 'video') return false

      if (tagFilter) {
        const matchesName = item.name.toLowerCase().includes(tagFilter.toLowerCase())
        const itemTags = tagsMap[item.path] || []
        const matchesTag = itemTags.some((t) => t.toLowerCase().includes(tagFilter.toLowerCase()))
        if (!matchesName && !matchesTag) return false
      }

      return true
    })
    .sort((a, b) => {
      if (sortMode === 'date-desc') return (b.birthtimeMs || 0) - (a.birthtimeMs || 0)
      if (sortMode === 'date-asc') return (a.birthtimeMs || 0) - (b.birthtimeMs || 0)
      return a.name.localeCompare(b.name)
    })

  return (
    <div className="h-screen bg-background text-foreground flex font-sans transition-colors duration-500 overflow-hidden relative">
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

      {/* Sidebar Explorer */}
      <div
        className={cn(
          'border-r border-border/30 flex flex-col bg-muted/20 relative drag shrink-0 transition-all duration-300 ease-in-out',
          isSidebarCollapsed ? 'w-0 opacity-0 pointer-events-none overflow-hidden' : 'w-80'
        )}
      >
        {/* Sidebar Header */}
        <div className="flex border-b border-border/30 px-6 py-8 items-center justify-between no-drag">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/20 rounded-xl flex items-center justify-center text-primary shadow-lg shadow-primary/10">
              <Film className="w-6 h-6" />
            </div>
            <div>
              <span className="text-sm font-black uppercase tracking-[0.2em] text-foreground/80">
                Navigator
              </span>
              <div className="text-[10px] text-muted-foreground font-bold">Omni Vault</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.api.showItemInFolder('')}
              className="p-2.5 bg-muted/50 hover:bg-primary hover:text-white text-muted-foreground rounded-xl transition-all active:scale-95"
              title="Open Root Folder"
            >
              <FolderOpen className="w-5 h-5" />
            </button>
            <button
              onClick={handleImport}
              className="p-2.5 bg-muted/50 hover:bg-muted text-muted-foreground hover:text-primary rounded-xl transition-all active:scale-95"
              title="Import Asset"
            >
              <Upload className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Tabs in Sidebar */}
        <div className="p-4 space-y-2 no-drag">
          <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-4 px-2">
            Archive Sections
          </div>
          <button
            onClick={() => setSection('bookshelf')}
            className={cn(
              'w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all active:scale-[0.98]',
              section === 'bookshelf'
                ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            )}
          >
            <Book className="w-4 h-4" />
            <span className="text-sm font-bold uppercase tracking-wider">Bookshelf</span>
          </button>
          <button
            onClick={() => setSection('notebooks')}
            className={cn(
              'w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all active:scale-[0.98]',
              section === 'notebooks'
                ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            )}
          >
            <FileText className="w-4 h-4" />
            <span className="text-sm font-bold uppercase tracking-wider">Notebooks</span>
          </button>
          <button
            onClick={() => setSection('gallery')}
            className={cn(
              'w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all active:scale-[0.98]',
              section === 'gallery'
                ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            )}
          >
            <Film className="w-4 h-4" />
            <span className="text-sm font-bold uppercase tracking-wider">Gallery</span>
          </button>
        </div>

        {/* Filters and Search in Sidebar */}
        <div className="p-4 mt-auto border-t border-border/30 no-drag space-y-4">
          <div className="relative group">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 group-focus-within:text-primary transition-colors" />
            <input
              placeholder="Filter vault..."
              className="w-full bg-muted/40 border border-transparent focus:border-primary/20 focus:bg-background rounded-xl pl-9 pr-3 py-2.5 text-xs font-medium outline-none transition-all"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
            />
          </div>

          <div className="flex bg-muted/30 rounded-xl p-1 border border-border/30">
            <button
              onClick={() => setSortMode(sortMode === 'date-desc' ? 'date-asc' : 'date-desc')}
              className={cn(
                'flex-1 flex justify-center py-2 rounded-lg transition-all',
                sortMode !== 'name' ? 'bg-card shadow text-primary' : 'text-muted-foreground'
              )}
              title={
                sortMode === 'date-desc'
                  ? 'Newest first (click for oldest)'
                  : 'Oldest first (click for newest)'
              }
            >
              <Calendar className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSortMode('name')}
              className={cn(
                'flex-1 flex justify-center py-2 rounded-lg transition-all',
                sortMode === 'name' ? 'bg-card shadow text-primary' : 'text-muted-foreground'
              )}
              title="Alphabetical"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Archive Stage */}
      <div className="flex-1 flex flex-col min-w-0 bg-background overflow-hidden relative">
        <div className="min-h-[5rem] px-8 flex items-center justify-between border-b border-border/20 z-20 drag">
          <div className="no-drag">
            <h1 className="text-xl font-black uppercase tracking-tight text-foreground">
              {section}
            </h1>
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
              Archive Insight Protocol
            </p>
          </div>

          <div className="flex items-center gap-3 no-drag">
            {section === 'bookshelf' && (
              <>
                <button
                  onClick={() => setViewMode(viewMode === 'list' ? 'cover' : 'list')}
                  className="px-4 py-2 rounded-xl bg-muted/50 hover:bg-primary hover:text-white transition-all text-[10px] font-black uppercase tracking-widest border border-border/30"
                >
                  {viewMode === 'list' ? 'Switch to Grid' : 'Switch to List'}
                </button>

                <div className="w-px h-6 bg-border/20 mx-2" />
              </>
            )}

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="p-2 rounded-xl border border-border/30 text-muted-foreground hover:bg-muted/50 transition-all"
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                onClick={toggleTopmost}
                className={cn(
                  'p-2 rounded-xl border border-border/30 transition-all hover:bg-muted/50 shadow-sm',
                  isTopmost ? 'text-primary bg-primary/10 border-primary' : 'text-muted-foreground'
                )}
              >
                {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              </button>
              <WindowControls closeTitle="Close Vault" />
            </div>
          </div>
        </div>

        {/* Stage / Grid */}
        <div className="flex-1 min-h-0 overflow-auto p-12 custom-scrollbar no-drag">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground animate-in fade-in duration-700">
              <div className="w-24 h-24 bg-muted/30 rounded-[2rem] border border-border/50 flex items-center justify-center mb-6">
                {section === 'bookshelf' ? (
                  <Book className="w-10 h-10 opacity-20" />
                ) : section === 'notebooks' ? (
                  <FileText className="w-10 h-10 opacity-20" />
                ) : (
                  <Film className="w-10 h-10 opacity-20" />
                )}
              </div>
              <div className="text-center">
                <p className="text-xl font-light tracking-widest uppercase opacity-50">
                  {section} is empty
                </p>
                <p className="text-[10px] font-black uppercase tracking-widest mt-2 opacity-30">
                  Import content to your folders
                </p>
              </div>
            </div>
          ) : (
            <div
              className={cn(
                'grid gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500',
                section === 'bookshelf' && viewMode === 'list'
                  ? 'flex flex-col gap-4'
                  : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
              )}
            >
              {section === 'bookshelf' && (
                <div className="contents">
                  {viewMode === 'list'
                    ? filteredItems.map((book) => (
                        <div
                          key={book.path}
                          onClick={() => {
                            if (editingItem !== book.path) openBook(book)
                          }}
                          className="group flex items-center gap-6 p-4 bg-card border border-border/50 rounded-2xl hover:bg-muted/30 cursor-pointer transition-all hover:scale-[1.01] shadow-sm hover:shadow-md"
                        >
                          <div className="w-12 h-16 bg-primary/10 rounded-lg flex items-center justify-center text-primary shrink-0 shadow-inner">
                            <Book className="w-6 h-6" />
                          </div>

                          {editingItem === book.path ? (
                            <input
                              className="flex-1 bg-input border border-primary rounded px-2 py-1 text-sm font-bold"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRename(book.path)
                                if (e.key === 'Escape') setEditingItem(null)
                              }}
                              onBlur={() => setEditingItem(null)}
                              autoFocus
                              onClick={(e) => e.stopPropagation()}
                            />
                          ) : (
                            <div className="flex-1 min-w-0">
                              <h3 className="font-bold text-base truncate">{book.name}</h3>
                              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">
                                {book.birthtimeMs
                                  ? new Date(book.birthtimeMs).toLocaleDateString()
                                  : '—'}
                              </p>
                            </div>
                          )}

                          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            {/* Actions */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                window.api.exportFile(book.path)
                              }}
                              className="p-2 bg-card/80 hover:bg-primary hover:text-white rounded-lg border border-border/20 shadow-sm"
                              title="Export"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingItem(book.path)
                                setRenameValue(book.name.replace(/\.[^/.]+$/, ''))
                              }}
                              className="p-2 bg-card/80 hover:bg-primary hover:text-white rounded-lg border border-border/20 shadow-sm"
                              title="Rename"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleDelete(book.path)
                              }}
                              className="p-2 bg-card/80 hover:bg-red-500 hover:text-white rounded-lg border border-border/20 shadow-sm"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    : filteredItems.map((book) => (
                        <div
                          key={book.path}
                          onClick={() => {
                            if (editingItem !== book.path) openBook(book)
                          }}
                          className="aspect-[2/3] bg-card rounded-xl border border-border/50 flex items-center justify-center shadow-sm hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-1"
                        >
                          {editingItem === book.path ? (
                            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-20 flex items-center justify-center p-4 rounded-xl">
                              <input
                                className="w-full bg-input border border-primary rounded px-2 py-1 text-xs text-center font-bold"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleRename(book.path)
                                  if (e.key === 'Escape') setEditingItem(null)
                                }}
                                onBlur={() => setEditingItem(null)}
                                autoFocus
                                onClick={(e) => e.stopPropagation()}
                              />
                            </div>
                          ) : (
                            <>
                              <Book className="w-12 h-12 text-muted-foreground/30 group-hover:text-primary transition-colors" />
                              <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    window.api.exportFile(book.path)
                                  }}
                                  className="p-1.5 bg-card/80 hover:bg-primary hover:text-white rounded-lg shadow-sm border border-border/20"
                                  title="Export"
                                >
                                  <Download className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setEditingItem(book.path)
                                    setRenameValue(book.name.replace(/\.[^/.]+$/, ''))
                                  }}
                                  className="p-1.5 bg-card/80 hover:bg-primary hover:text-white rounded-lg shadow-sm border border-border/20"
                                  title="Rename"
                                >
                                  <Edit className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDelete(book.path)
                                  }}
                                  className="p-1.5 bg-card/80 hover:bg-red-500 hover:text-white rounded-lg shadow-sm border border-border/20"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/40 to-transparent rounded-b-xl">
                                <div className="text-xs text-center font-bold truncate px-2 text-foreground/90">
                                  {book.name}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                </div>
              )}

              {section === 'notebooks' &&
                filteredItems.map((note) => (
                  <div key={note.path} className="group relative">
                    <div
                      onClick={() => {
                        if (editingItem !== note.path) {
                          // Open THIS note in the Editor, not just the window.
                          window.api.editorOpenFile({ path: note.path, type: 'note' })
                        }
                      }}
                      className="h-full aspect-[3/4] bg-card hover:bg-card/80 border border-border/50 hover:border-primary/50 rounded-2xl p-6 cursor-pointer transition-all hover:-translate-y-1 shadow-sm hover:shadow-xl flex flex-col justify-between"
                    >
                      <div className="space-y-4">
                        <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                          <FileText className="w-5 h-5" />
                        </div>
                        {editingItem === note.path ? (
                          <input
                            className="w-full bg-input border border-primary rounded px-1 py-0.5 text-sm font-bold"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRename(note.path)
                              if (e.key === 'Escape') setEditingItem(null)
                            }}
                            onBlur={() => setEditingItem(null)}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <h3
                            className="font-bold text-lg leading-tight line-clamp-2"
                            title={note.name}
                          >
                            {nameWithoutExtension(note.name)}
                          </h3>
                        )}
                        <div className="flex flex-wrap gap-1">
                          {(tagsMap[note.path] || []).map((t) => (
                            <span
                              key={t}
                              className="text-[9px] px-1.5 py-0.5 bg-muted rounded text-muted-foreground uppercase tracking-wider"
                            >
                              {t}
                            </span>
                          ))}
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              setShowTagInput(note.path)
                            }}
                            className="text-[9px] px-1.5 py-0.5 bg-primary/10 text-primary rounded hover:bg-primary hover:text-white transition-colors"
                          >
                            + Tag
                          </button>
                        </div>
                      </div>
                      <div className="text-[10px] uppercase tracking-widest text-muted-foreground opacity-50">
                        {note.birthtimeMs ? new Date(note.birthtimeMs).toLocaleDateString() : '—'}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => {
                          setEditingItem(note.path)
                          setRenameValue(nameWithoutExtension(note.name))
                        }}
                        className="p-1.5 bg-card/90 hover:bg-primary hover:text-white rounded-lg shadow-sm border border-border/20"
                      >
                        <Edit className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => window.api.showItemInFolder(note.path)}
                        className="p-1.5 bg-card/90 hover:bg-primary hover:text-white rounded-lg shadow-sm border border-border/20"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          window.api.exportFile(note.path)
                        }}
                        className="p-1.5 bg-card/90 hover:bg-primary hover:text-white rounded-lg shadow-sm border border-border/20"
                        title="Export"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(note.path)
                        }}
                        className="p-1.5 bg-card/90 hover:bg-red-500 hover:text-white rounded-lg shadow-sm border border-border/20"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Tag Input Popover */}
                    {showTagInput === note.path && (
                      <div className="absolute bottom-4 left-4 right-4 bg-card border border-border rounded-xl p-2 shadow-xl z-20 animate-in zoom-in-95">
                        <input
                          className="w-full bg-input text-xs p-1 rounded mb-2 border-none outline-none"
                          placeholder="New Tag..."
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddTag(note.path)}
                          autoFocus
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => setShowTagInput(null)}
                            className="text-[10px] px-2 py-1 bg-muted rounded"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleAddTag(note.path)}
                            className="text-[10px] px-2 py-1 bg-primary text-white rounded"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

              {section === 'gallery' &&
                filteredItems.map((media) => (
                  <div
                    key={media.path}
                    className="group relative aspect-[16/10] bg-matte-black rounded-xl overflow-hidden cursor-pointer border border-border/20 hover:border-primary/50 transition-all"
                    onClick={() => {
                      if (editingItem !== media.path) openMedia(media.path)
                    }}
                  >
                    {media.name.match(/\.(mp4|webm|mkv|mov)$/i) ? (
                      <video
                        src={assetUrl(media.path)}
                        preload="metadata"
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                      />
                    ) : (
                      <img
                        src={assetUrl(media.path)}
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 to-transparent">
                      {editingItem === media.path ? (
                        <input
                          className="w-full bg-white/20 text-white border border-primary/50 rounded px-1 py-0.5 text-xs outline-none"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(media.path)
                            if (e.key === 'Escape') setEditingItem(null)
                          }}
                          onBlur={() => setEditingItem(null)}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <>
                          <div className="text-xs font-medium text-white truncate">
                            {media.name}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {(tagsMap[media.path] || []).map((t) => (
                              <span
                                key={t}
                                className="text-[8px] px-1 py-0.5 bg-white/10 text-white/80 rounded uppercase"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          window.api.showItemInFolder(media.path)
                        }}
                        className="p-1.5 bg-black/50 hover:bg-primary text-white rounded-lg backdrop-blur"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          window.api.exportFile(media.path)
                        }}
                        className="p-1.5 bg-black/50 hover:bg-primary text-white rounded-lg backdrop-blur"
                        title="Export"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditingItem(media.path)
                          setRenameValue(media.name.replace(/\.[^/.]+$/, ''))
                        }}
                        className="p-1.5 bg-black/50 hover:bg-primary text-white rounded-lg backdrop-blur"
                      >
                        <Edit className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(media.path)
                        }}
                        className="p-1.5 bg-black/50 hover:bg-red-500 text-white rounded-lg backdrop-blur"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      {media.name.match(/\.(png|jpg|jpeg|webp)$/i) && (
                        <button
                          disabled={!!analyzingPath}
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleAiAnalysis(media)
                          }}
                          className={cn(
                            'p-1.5 bg-black/50 hover:bg-purple-500 text-white rounded-lg backdrop-blur disabled:opacity-50',
                            analyzingPath === media.path && 'animate-pulse bg-purple-500'
                          )}
                          title="AI Analysis"
                        >
                          <ScanText className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          setShowTagInput(media.path)
                        }}
                        className="p-1.5 bg-black/50 hover:bg-primary text-white rounded-lg backdrop-blur"
                      >
                        <Tag className="w-3 h-3" />
                      </button>
                    </div>

                    {showTagInput === media.path && (
                      <div
                        className="absolute inset-x-2 bottom-2 bg-card border border-border rounded-xl p-2 shadow-xl z-20 animate-in zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          className="w-full bg-input text-foreground text-xs p-1.5 rounded mb-2 border border-border/50 outline-none focus:border-primary"
                          placeholder="New Tag..."
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddTag(media.path)
                            if (e.key === 'Escape') {
                              setShowTagInput(null)
                              setNewTag('')
                            }
                          }}
                          autoFocus
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => {
                              setShowTagInput(null)
                              setNewTag('')
                            }}
                            className="text-[10px] px-2 py-1 bg-muted text-muted-foreground rounded hover:text-foreground"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleAddTag(media.path)}
                            className="text-[10px] px-2 py-1 bg-primary text-primary-foreground rounded"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Fusion Player Stage */}
        {playingFile && (
          <div className="fixed inset-0 z-50 bg-matte-black/95 backdrop-blur-2xl flex items-center justify-center p-12 animate-in fade-in duration-500 no-drag">
            <button
              onClick={closeAsset}
              className="absolute top-10 right-10 z-20 w-14 h-14 bg-card/50 backdrop-blur-md border border-border/50 hover:bg-primary hover:text-primary-foreground rounded-full flex items-center justify-center transition-all hover:scale-110 active:scale-90"
              title="Close Player"
            >
              <X className="w-8 h-8" />
            </button>

            <div className="relative w-full max-w-7xl aspect-video bg-black rounded-[2.5rem] shadow-[0_64px_128px_-32px_rgba(0,0,0,0.8)] border border-primary/20 overflow-hidden ring-1 ring-white/5 animate-in zoom-in-95 duration-500">
              {playingFile.match(/\.(mp4|webm|mkv|mov)$/i) && (
                <div className="absolute top-6 left-6 z-10 flex flex-wrap max-w-[calc(100%-7rem)] bg-card/30 backdrop-blur-2xl rounded-2xl p-2 border border-border/30 shadow-2xl">
                  {[1, 1.25, 1.5, 2, 2.5, 3].map((rate) => (
                    <button
                      key={rate}
                      onClick={(e) => {
                        e.stopPropagation()
                        setPlaybackRate(rate)
                        if (playerVideoRef.current) playerVideoRef.current.playbackRate = rate
                      }}
                      className={cn(
                        'px-4 py-2 rounded-xl text-xs font-black transition-all',
                        playbackRate === rate
                          ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/30'
                          : 'text-white/40 hover:text-white'
                      )}
                      title={`Set Playback Frequency to ${rate}x`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              )}

              {failedFile === playingFile ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-card text-muted-foreground gap-6">
                  <AlertCircle className="w-24 h-24 text-red-500/50" />
                  <div className="text-center">
                    <p className="text-2xl font-light tracking-widest uppercase text-foreground">
                      Stage Fault
                    </p>
                    <p className="text-xs font-bold mt-2 opacity-60 max-w-sm px-6 leading-relaxed">
                      Failed to load this file. It may be damaged or in an unsupported format.
                    </p>
                  </div>
                  <button
                    onClick={closeAsset}
                    className="px-10 py-4 bg-primary text-primary-foreground font-black uppercase tracking-widest rounded-2xl transition-all hover:scale-105 active:scale-95 shadow-xl shadow-primary/20"
                    title="Return to Core Vault"
                  >
                    Return to Vault
                  </button>
                </div>
              ) : playingFile.match(/\.(mp4|webm|mkv|mov)$/i) ? (
                <video
                  ref={playerVideoRef}
                  src={assetUrl(playingFile)}
                  className="w-full h-full object-contain"
                  controls
                  autoPlay
                  onLoadedMetadata={(e) => {
                    // Re-apply the chosen speed when a new file loads.
                    e.currentTarget.playbackRate = playbackRate
                  }}
                  onError={() => setFailedFile(playingFile)}
                />
              ) : (
                <img
                  src={assetUrl(playingFile)}
                  onError={() => setFailedFile(playingFile)}
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* EPUB Reader Overlay */}
      {readingBook && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col animate-in slide-in-from-bottom duration-500 no-drag">
          <div className="h-14 border-b border-border/50 flex items-center justify-between px-6 bg-background/50 backdrop-blur-md z-10">
            <div className="flex items-center gap-3">
              <Book className="w-5 h-5 text-primary" />
              <span className="font-bold text-sm truncate max-w-lg">
                {readingBook.split(/[/\\]/).pop()}
              </span>
              {selectedText && (
                <button
                  onClick={saveHighlight}
                  className="flex items-center gap-2 px-3 py-1 bg-primary text-primary-foreground text-xs font-bold rounded-full animate-in slide-in-from-left-4 fade-in duration-300 shadow-lg hover:scale-105 transition-transform"
                >
                  <FilePlus className="w-3 h-3" />
                  <span>Save Clip</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={closeAsset}
                className="p-2.5 hover:bg-muted rounded-full text-muted-foreground hover:text-foreground transition-all active:scale-95 border border-transparent hover:border-border/50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 relative bg-card/20">
            <ReactReader
              key={readingBook}
              url={assetUrl(readingBook)}
              readerStyles={readerStyles}
              getRendition={(rendition) => {
                renditionRef.current = rendition
                if (isDarkMode) {
                  rendition.themes.override('color', '#ededed')
                  rendition.themes.override('background', '#2c2c2c')
                } else {
                  rendition.themes.override('color', '#121212')
                  rendition.themes.override('background', '#fafafa')
                }
                rendition.on('selected', async (cfiRange) => {
                  try {
                    const range = await rendition.book.getRange(cfiRange)
                    if (range) {
                      setClip({ book: readingBook, text: range.toString() })
                    }
                  } catch (e) {
                    console.error('Selection error', e)
                  }
                })
              }}
              location={page?.book === readingBook ? page.location : 0}
              locationChanged={(location) => setPage({ book: readingBook, location })}
              title={readingBook.split(/[/\\]/).pop() || 'Book'}
              epubInitOptions={{ openAs: 'epub' }}
              epubOptions={{
                flow: 'scrolled',
                manager: 'default'
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default Vault
