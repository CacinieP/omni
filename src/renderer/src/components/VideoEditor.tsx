import { useRef, useState, useEffect, useMemo } from 'react'
import { useEditor, EditorContent, type Editor as TipTapEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import {
  ImageIcon,
  Clock,
  Save,
  Play,
  X,
  Crop,
  Maximize,
  Zap,
  Loader2,
  AlertCircle,
  Sparkles,
  History,
  Pin,
  PinOff
} from 'lucide-react'
import { cn } from '../lib/utils'
import WindowControls from './WindowControls'
import type { SaveState } from '../lib/note-autosave'
import { markdownToHtml } from '../lib/markdown'
import { markdownPasteHandler } from '../lib/markdown'

import type { VideoNoteContext } from '../../../preload'
import { assetUrl } from '../../../shared/assets'
import {
  VIDEO_TIMESTAMP_RE,
  formatVideoTime,
  parseStandaloneTimestamp,
  parseVideoTimestampMatch
} from '../lib/videoTime'

interface VideoEditorProps {
  context: VideoNoteContext
  videoPath: string
  notePath: string
  initialContent: string
  onEdit: (editor: TipTapEditor) => void
  onSave: (editor: TipTapEditor) => Promise<boolean>
  saveState: SaveState
  onClose?: () => void
  toggleTopmost?: () => void
  isTopmost?: boolean
}

export function VideoEditor({
  context,
  videoPath,
  initialContent,
  onEdit,
  onSave,
  saveState,
  onClose,
  toggleTopmost,
  isTopmost
}: VideoEditorProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [snapshots, setSnapshots] = useState<string[]>([])
  const [snapshotTimes, setSnapshotTimes] = useState<Record<string, number>>({})
  const [historyOpen, setHistoryOpen] = useState(false)
  const historyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!historyOpen) return
    const onDown = (e: MouseEvent): void => {
      if (historyRef.current && !historyRef.current.contains(e.target as Node)) {
        setHistoryOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setHistoryOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [historyOpen])
  const [playbackRate, setPlaybackRate] = useState(1)
  const [snapshotMode, setSnapshotMode] = useState<'full' | 'area'>('full')
  const [isSelecting, setIsSelecting] = useState(false)
  const [selection, setSelection] = useState<{
    startX: number
    startY: number
    currentX: number
    currentY: number
  } | null>(null)
  const [ocrLoading, setOcrLoading] = useState<string | null>(null)
  const [asrLoading, setAsrLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const [duration, setDuration] = useState(0)

  const videoName =
    videoPath
      .split('/')
      .pop()
      ?.replace(/\.[^/.]+$/, '') || 'Unknown'
  const { assetFolder, legacyAssetFolder } = context

  const editor = useEditor({
    // Image extension: snapshots inserted as <img> must survive the schema,
    // otherwise saving silently drops every captured frame.
    extensions: [StarterKit, Image.configure({ allowBase64: false })],
    content: initialContent,
    onUpdate: ({ editor }) => onEdit(editor),
    editorProps: {
      ...markdownPasteHandler(),
      attributes: {
        class:
          'prose prose-zinc dark:prose-invert max-w-none focus:outline-none min-h-[300px] p-6 text-lg font-light leading-relaxed'
      }
    }
  })

  const togglePlay = () => {
    if (!videoRef.current) return
    if (videoRef.current.paused) {
      videoRef.current.play()
      setIsPlaying(true)
    } else {
      videoRef.current.pause()
      setIsPlaying(false)
    }
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null
      if (activeEl) {
        const tag = activeEl.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        if (activeEl.closest('.ProseMirror') && !e.altKey) return
        if (activeEl.isContentEditable && !activeEl.closest('.ProseMirror')) return
      }

      if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      }
      if (e.key === 'ArrowLeft') {
        if (videoRef.current) {
          e.preventDefault()
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5)
        }
      }
      if (e.key === 'ArrowRight') {
        if (videoRef.current) {
          e.preventDefault()
          videoRef.current.currentTime += 5
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isPlaying])

  useEffect(() => {
    const loadSnapshots = async () => {
      try {
        const folders = legacyAssetFolder ? [assetFolder, legacyAssetFolder] : [assetFolder]
        const files = (
          await Promise.all(folders.map((folder) => window.api.getFiles(folder)))
        ).flat()
        setSnapshots(
          files.filter((f) => !f.isDirectory && f.name.endsWith('.png')).map((f) => f.path)
        )
      } catch {
        setSnapshots([])
      }
    }
    loadSnapshots()
  }, [assetFolder, legacyAssetFolder])

  const seekTo = (seconds: number) => {
    if (videoRef.current && Number.isFinite(seconds) && seconds >= 0) {
      videoRef.current.currentTime = seconds
      void videoRef.current.play().catch(() => {})
      setIsPlaying(true)
    }
  }

  useEffect(() => {
    if (!editor) return

    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      const anchor = target.closest('a')
      if (anchor) {
        const href = anchor.getAttribute('href')
        if (href && href.startsWith('#t=')) {
          e.preventDefault()
          seekTo(parseFloat(href.split('=')[1]))
          return
        }
      }

      // Only jump on standalone timestamp badges, never when clicking prose or
      // empty whitespace inside the ProseMirror container (#74).
      if (target.classList.contains('ProseMirror')) return
      const standalone = parseStandaloneTimestamp(target.textContent || '')
      if (standalone !== null) {
        seekTo(standalone)
      }
    }
    const editorDom = editor.view.dom
    editorDom.addEventListener('click', handleLinkClick)
    return () => {
      editorDom.removeEventListener('click', handleLinkClick)
    }
  }, [editor])

  // Timestamped records (transcripts / OCR / snapshots) in the note, for the jump panel
  const historyEntries = useMemo(() => {
    if (!editor) return []
    const found: { time: number; label: string }[] = []
    const seen = new Set<number>()
    editor.state.doc.descendants((node) => {
      const text = node.isText ? node.text : node.textContent
      if (!text) return
      const re = new RegExp(VIDEO_TIMESTAMP_RE.source, 'g')
      let m: RegExpExecArray | null
      while ((m = re.exec(text)) !== null) {
        const t = parseVideoTimestampMatch(m)
        if (seen.has(t)) continue
        seen.add(t)
        const before = text.slice(0, m.index).trim()
        const label = (before || text).replace(/\s+/g, ' ').slice(0, 60)
        found.push({ time: t, label })
      }
    })
    return found.sort((a, b) => a.time - b.time)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- editor identity is stable; doc identity changes per transaction and is the actual recompute trigger
  }, [editor, editor?.state.doc])

  const formatTime = formatVideoTime

  const insertTimestamp = () => {
    if (!editor || !videoRef.current) return
    const t = videoRef.current.currentTime
    const label = formatTime(t)
    const link = `<a href="#t=${t.toFixed(2)}" class="text-primary font-mono font-black decoration-primary/30 underline-offset-4 hover:underline">[${label}]</a> `
    editor.commands.insertContent(link)
  }

  const handleMouseDown = (e: React.MouseEvent) => {
    if (snapshotMode !== 'area') return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setSelection({ startX: x, startY: y, currentX: x, currentY: y })
    setIsSelecting(true)
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isSelecting || !selection) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setSelection((prev) => (prev ? { ...prev, currentX: x, currentY: y } : null))
  }

  const handleMouseUp = () => {
    setIsSelecting(false)
  }

  const runOCR = async (snapPath: string, videoTime?: number) => {
    setOcrLoading(snapPath)
    try {
      const result = await window.api.aiVlmOCR(snapPath)
      if (result && editor) {
        const stamp = videoTime != null ? ` @ [${formatTime(videoTime)}]` : ''
        const md = `> **OCR EXTRACTION${stamp}**\n>\n${result
          .split('\n')
          .map((l) => '> ' + l)
          .join('\n')}\n`
        editor.commands.insertContent(await markdownToHtml(md))
      }
    } catch (e: any) {
      setAiNotice(`OCR failed: ${e.message}`)
    } finally {
      setOcrLoading(null)
    }
  }

  const takeScreenshot = async () => {
    if (!videoRef.current) return
    const video = videoRef.current
    if (!video.videoWidth || !video.videoHeight) {
      setAiNotice('Video frame is not ready yet.')
      return
    }
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    if (snapshotMode === 'area' && selection) {
      const x = Math.min(selection.startX, selection.currentX)
      const y = Math.min(selection.startY, selection.currentY)
      const width = Math.abs(selection.currentX - selection.startX)
      const height = Math.abs(selection.currentY - selection.startY)

      if (width < 10 || height < 10) return

      const videoWidth = video.videoWidth
      const videoHeight = video.videoHeight
      const clientWidth = video.clientWidth
      const clientHeight = video.clientHeight

      const videoRatio = videoWidth / videoHeight
      const clientRatio = clientWidth / clientHeight

      let displayWidth: number, displayHeight: number, xOffset: number, yOffset: number
      if (clientRatio > videoRatio) {
        displayHeight = clientHeight
        displayWidth = displayHeight * videoRatio
        xOffset = (clientWidth - displayWidth) / 2
        yOffset = 0
      } else {
        displayWidth = clientWidth
        displayHeight = displayWidth / videoRatio
        xOffset = 0
        yOffset = (clientHeight - displayHeight) / 2
      }

      const scaleX = videoWidth / displayWidth
      const scaleY = videoHeight / displayHeight

      // Clamp selection rectangle into actual video bounds (exclude letterbox bars)
      const rawLeft = (x - xOffset) * scaleX
      const rawTop = (y - yOffset) * scaleY
      const rawRight = rawLeft + width * scaleX
      const rawBottom = rawTop + height * scaleY
      const cropX = Math.max(0, Math.min(videoWidth, rawLeft))
      const cropY = Math.max(0, Math.min(videoHeight, rawTop))
      const cropW = Math.max(0, Math.min(videoWidth, rawRight) - cropX)
      const cropH = Math.max(0, Math.min(videoHeight, rawBottom) - cropY)
      if (cropW < 2 || cropH < 2) return

      canvas.width = Math.round(cropW)
      canvas.height = Math.round(cropH)
      ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height)
    } else {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
    }

    canvas.toBlob(async (blob) => {
      if (!blob) return
      try {
        const buffer = await blob.arrayBuffer()
        const fileName = `${assetFolder}/Snap-${Date.now()}.png`
        await window.api.writeBuffer(fileName, buffer)
        setSnapshots((prev) => [fileName, ...prev])
        setSnapshotTimes((prev) => ({ ...prev, [fileName]: video.currentTime }))
        if (editor && !editor.isDestroyed) {
          editor.commands.insertContent(
            `\n<div class="my-6 rounded-[2rem] overflow-hidden border-2 border-primary/20 shadow-2xl"><img src="${assetUrl(fileName)}" alt="Snapshot" class="w-full" /><p class="text-[10px] font-mono text-muted-foreground mt-2">SNAPSHOT [${formatTime(video.currentTime)}]</p></div>\n`
          )
        }
        setSelection(null)
      } catch (err: any) {
        setAiNotice(`Snapshot save failed: ${err?.message || String(err)}`)
      }
    }, 'image/png')
  }
  const updatePlaybackRate = (rate: number) => {
    setPlaybackRate(rate)
    if (videoRef.current) videoRef.current.playbackRate = rate
  }

  const handleTranscribe = async () => {
    setAsrLoading(true)
    try {
      const text = await window.api.aiAsrTranscribe(videoPath)
      if (editor && !editor.isDestroyed) {
        const timestamp = formatTime(videoRef.current?.currentTime ?? 0)
        const lines = text.split(/\r?\n/).filter((line) => line.length > 0)
        const quoteParagraphs =
          lines.length > 0
            ? lines.map((line) => ({
                type: 'paragraph',
                content: [{ type: 'text', text: line }]
              }))
            : [{ type: 'paragraph', content: [{ type: 'text', text: 'No speech detected.' }] }]
        editor.commands.focus('end')
        editor.commands.insertContent([
          {
            type: 'heading',
            attrs: { level: 3 },
            content: [{ type: 'text', text: `🎙️ Transcript [${timestamp}]` }]
          },
          { type: 'blockquote', content: quoteParagraphs },
          { type: 'horizontalRule' }
        ])
        await onSave(editor)
      }
    } catch (e: any) {
      setAiNotice(`Transcription failed: ${e.message}`)
    } finally {
      setAsrLoading(false)
    }
  }

  return (
    <div className="flex h-full bg-background text-foreground overflow-hidden relative">
      {/* Video Stage */}
      <div className="flex-1 flex flex-col bg-matte-black relative group min-w-0">
        <div className="flex-1 relative flex items-center justify-center transition-all duration-700">
          {error ? (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-card text-muted-foreground gap-6 p-12 text-center animate-in fade-in">
              <AlertCircle className="w-16 h-16 text-red-500/30" />
              <div>
                <p className="text-xl font-light tracking-widest uppercase text-foreground">
                  Media Fault
                </p>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] mt-2 opacity-50">
                  Link Broken: {videoPath}
                </p>
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              className="w-full h-full object-contain"
              src={assetUrl(videoPath)}
              crossOrigin="anonymous"
              onError={() => setError('Failed to load video source.')}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration
                setDuration(Number.isFinite(d) && d > 0 ? d : 0)
              }}
              onDurationChange={(e) => {
                const d = e.currentTarget.duration
                if (Number.isFinite(d) && d > 0) setDuration(d)
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            />
          )}

          {snapshotMode === 'area' && (
            <div
              className="absolute inset-0 z-20 cursor-crosshair"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              title="Drag to select cropping area"
            >
              {selection && (
                <div
                  className="absolute border-2 border-primary bg-primary/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)] backdrop-blur-[2px]"
                  style={{
                    left: Math.min(selection.startX, selection.currentX),
                    top: Math.min(selection.startY, selection.currentY),
                    width: Math.abs(selection.currentX - selection.startX),
                    height: Math.abs(selection.currentY - selection.startY)
                  }}
                >
                  <div className="absolute -top-8 left-0 px-2 py-1 bg-primary text-primary-foreground text-[10px] font-black uppercase rounded-t-lg">
                    Precision Crop
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {!isPlaying && !isSelecting && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[2px] pointer-events-none group-hover:bg-black/10 transition-all duration-500">
            <button
              onClick={togglePlay}
              className="w-24 h-24 bg-primary/90 text-primary-foreground rounded-full flex items-center justify-center backdrop-blur-md pointer-events-auto hover:bg-primary hover:scale-110 active:scale-95 transition-all shadow-[0_0_50px_rgba(176,137,104,0.4)]"
              title="Start Playback"
            >
              <Play className="w-10 h-10 fill-current ml-1" />
            </button>
          </div>
        )}

        {/* Video Controls Overlay */}
        <div className="absolute bottom-0 inset-x-0 h-24 bg-gradient-to-t from-black/90 via-black/40 to-transparent flex items-end px-3 pb-6 gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-30 pointer-events-none">
          <button
            onClick={togglePlay}
            className="w-10 h-10 shrink-0 flex items-center justify-center hover:bg-white/20 rounded-full text-white transition-all pointer-events-auto backdrop-blur-sm"
          >
            {isPlaying ? (
              <span className="w-3 h-3 block border-l-2 border-r-2 border-white" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <div className="flex-1 min-w-0 flex items-center gap-2 pb-2 pointer-events-auto">
            <span className="text-[10px] font-mono font-medium text-white/90 w-10 text-right drop-shadow-md shrink-0">
              {formatTime(currentTime)}
            </span>
            <div className="flex-1 h-1.5 relative flex items-center group/slider bg-white/20 rounded-full cursor-pointer hover:h-2.5 transition-all backdrop-blur-sm">
              {/* Track Background */}
              <div className="absolute inset-0 rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary origin-left shadow-[0_0_10px_hsl(var(--primary)/0.5)]"
                  style={{
                    transform: `scaleX(${Number.isFinite(duration) && duration > 0 ? Math.min(1, currentTime / duration) : 0})`
                  }}
                />
              </div>

              {/* Interactive Slider Input */}
              <input
                type="range"
                min={0}
                max={Number.isFinite(duration) && duration > 0 ? duration : 100}
                step={0.1}
                disabled={!Number.isFinite(duration) || duration <= 0}
                value={
                  Number.isFinite(duration) && duration > 0 ? Math.min(currentTime, duration) : 0
                }
                onChange={(e) => {
                  const time = parseFloat(e.target.value)
                  setCurrentTime(time)
                  if (videoRef.current) {
                    videoRef.current.currentTime = time
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />

              {/* Scrubber Thumb */}
              <div
                className="w-4 h-4 bg-white rounded-full shadow-lg absolute pointer-events-none opacity-0 group-hover/slider:opacity-100 transition-opacity scale-0 group-hover/slider:scale-100"
                style={{
                  left: `${Number.isFinite(duration) && duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
                  transform: 'translateX(-50%)'
                }}
              />
            </div>
            <span className="text-[10px] font-mono font-medium text-white/90 w-10 drop-shadow-md shrink-0">
              {Number.isFinite(duration) && duration > 0 ? formatTime(duration) : '--:--'}
            </span>
          </div>
        </div>
      </div>

      {/* Note Panel */}
      <div className="w-[380px] xl:w-[500px] flex flex-col bg-card border-l border-border/30 shrink-0 shadow-2xl relative z-10">
        {/* Panel Header/Controls */}
        <div className="h-24 border-b border-border/30 flex items-center justify-between px-4 bg-card shrink-0 drag">
          <div className="flex flex-col gap-2 flex-1 min-w-0 no-drag">
            <div className="flex items-center gap-3">
              {onClose && (
                <button
                  onClick={onClose}
                  className="p-2 hover:bg-muted rounded-xl transition-all"
                  title="Close Broadcast Editor"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
              <h3 className="font-black uppercase tracking-widest text-xs truncate opacity-80">
                {videoName}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">
                Speed
              </span>
              <select
                value={playbackRate}
                onChange={(e) => updatePlaybackRate(parseFloat(e.target.value))}
                className="bg-muted/50 border border-border/30 rounded-lg px-2 py-1 text-[10px] font-black outline-none focus:border-primary/50 cursor-pointer"
                title="Playback speed"
              >
                {[1, 1.5, 2, 3].map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}x
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 no-drag">
            <button
              onClick={() => editor && void onSave(editor)}
              className="p-3 rounded-2xl bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-all active:scale-90 shadow-lg shadow-primary/5"
              title="Save Media Insight"
            >
              {saveState === 'saving' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Save className="w-5 h-5" />
              )}
              <span className="sr-only" role="status">
                {saveState}
              </span>
            </button>

            <div className="w-px h-8 bg-border/20 mx-2" />

            {/* Window Controls */}
            <div className="flex items-center gap-1.5 align-middle no-drag">
              {toggleTopmost && (
                <button
                  onClick={toggleTopmost}
                  className={cn(
                    'p-2 rounded-xl border border-border/30 transition-all hover:bg-muted/50 shadow-sm',
                    isTopmost
                      ? 'text-primary bg-primary/10 border-primary'
                      : 'text-muted-foreground'
                  )}
                  title={isTopmost ? 'Unpin Window' : 'Pin to Top'}
                >
                  {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
              )}
              <WindowControls closeTitle="Close Video Note" />
            </div>
          </div>
        </div>

        {(context.ambiguousNotePath || context.ambiguousAssetFolder) && (
          <div className="px-6 py-2 text-xs text-muted-foreground" role="note">
            Multiple videos share this name. Earlier files are available separately.
            {[
              [context.ambiguousNotePath, 'Show earlier note'],
              [context.ambiguousAssetFolder, 'Show earlier snapshots']
            ].map(
              ([path, label]) =>
                path && (
                  <button
                    key={path}
                    className="ml-2 underline"
                    onClick={() => window.api.showItemInFolder(path)}
                  >
                    {label}
                  </button>
                )
            )}
          </div>
        )}

        {aiNotice && (
          <div className="px-6 pt-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-red-500">
              ⚠ {aiNotice}
            </span>
          </div>
        )}

        {/* Intelligent Tools Ribbon */}
        <div className="px-4 py-3 border-b border-border/20 flex flex-wrap gap-2 items-center">
          <button
            onClick={insertTimestamp}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-card border border-border/50 hover:border-primary/50 text-[10px] font-black uppercase tracking-wider text-primary transition-all shadow-sm shrink-0"
            title="Insert Media Benchmark"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{formatTime(currentTime)}</span>
          </button>

          <div className="relative shrink-0" ref={historyRef}>
            <button
              onClick={() => setHistoryOpen((o) => !o)}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-border/50 text-[10px] font-black uppercase tracking-wider transition-all shadow-sm bg-card',
                historyOpen
                  ? 'border-primary/50 text-primary'
                  : 'text-muted-foreground hover:border-primary/50 hover:text-foreground'
              )}
              title="Jump to transcript / OCR / snapshot entries"
            >
              <History className="w-3.5 h-3.5" />
              <span>History</span>
            </button>
            {historyOpen && (
              <div className="absolute top-full left-0 mt-2 w-72 max-w-[calc(100vw-2rem)] max-h-72 overflow-y-auto custom-scrollbar bg-popover border border-border rounded-2xl shadow-2xl z-50 p-2 space-y-1 animate-in fade-in zoom-in-95">
                {historyEntries.length === 0 && (
                  <p className="text-[10px] text-muted-foreground px-2 py-1">
                    No timestamped records in this note yet.
                  </p>
                )}
                {historyEntries.map((e) => (
                  <button
                    key={e.time}
                    onClick={() => {
                      seekTo(e.time)
                      setHistoryOpen(false)
                    }}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-muted transition-colors"
                    title={`Jump to ${formatTime(e.time)}`}
                  >
                    <span className="font-mono text-[10px] font-black text-primary">
                      [{formatTime(e.time)}]
                    </span>
                    <span className="ml-2 text-[10px] text-muted-foreground">{e.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            onClick={handleTranscribe}
            disabled={asrLoading}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-border/50 text-[10px] font-black uppercase tracking-wider transition-all shadow-sm shrink-0',
              asrLoading
                ? 'bg-muted cursor-wait opacity-50'
                : 'bg-card hover:border-primary/50 text-primary hover:bg-primary/10'
            )}
            title="Generate AI Captions"
          >
            {asrLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{asrLoading ? 'Processing...' : 'Transcribe'}</span>
          </button>

          <div className="flex bg-muted/80 rounded-xl p-0.5 border border-border/30 shadow-inner shrink-0">
            <button
              onClick={() => {
                setSnapshotMode('full')
                setSelection(null)
              }}
              className={cn(
                'p-1.5 rounded-lg transition-all',
                snapshotMode === 'full'
                  ? 'bg-card shadow-sm text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Full Frame Snapshot"
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setSnapshotMode('area')}
              className={cn(
                'p-1.5 rounded-lg transition-all',
                snapshotMode === 'area'
                  ? 'bg-card shadow-sm text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Precision Area Capture"
            >
              <Crop className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={takeScreenshot}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-primary text-primary-foreground text-[10px] font-black uppercase tracking-wider transition-all shadow-lg shadow-primary/20 hover:scale-105 active:scale-95 shrink-0"
            title="Capture Evidence"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>{snapshotMode === 'area' ? 'Precision' : 'Snapshot'}</span>
          </button>
        </div>

        {/* Prose Content */}
        <div className="flex-1 overflow-auto bg-card custom-scrollbar">
          <EditorContent editor={editor} />
        </div>

        {/* Evidence Drawer */}
        {snapshots.length > 0 && (
          <div className="border-t border-border/30 bg-muted/30 p-4 shrink-0 h-36 overflow-hidden transition-all">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground flex items-center gap-2">
                <Sparkles className="w-3 h-3 text-primary" /> Visual Assets
              </span>
              <span className="text-[10px] font-mono text-muted-foreground opacity-50">
                {snapshots.length} items
              </span>
            </div>
            <div className="flex gap-3 overflow-x-auto h-full pb-4 no-scrollbar items-start">
              {snapshots.map((snap) => (
                <div
                  key={snap}
                  className="h-16 aspect-video bg-card rounded-lg border border-border/50 overflow-hidden relative group shrink-0 shadow-sm hover:shadow-md hover:border-primary/50 transition-all"
                >
                  <img src={assetUrl(snap)} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity backdrop-blur-[1px]">
                    <button
                      onClick={() =>
                        editor?.commands.insertContent(
                          `\n<div class="my-6 rounded-[2rem] overflow-hidden border-2 border-primary/20 shadow-2xl"><img src="${assetUrl(snap)}" alt="Snapshot" class="w-full" /></div>\n`
                        )
                      }
                      className="bg-white/10 hover:bg-white/20 text-white p-1.5 rounded-lg transition-all"
                      title="Insert Asset to Editor"
                    >
                      <ImageIcon className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => runOCR(snap, snapshotTimes[snap])}
                      className={cn(
                        'bg-white/10 hover:bg-white/20 text-white p-1.5 rounded-lg transition-all',
                        ocrLoading === snap && 'animate-pulse'
                      )}
                      title="Analyze Evidence with AI"
                      disabled={!!ocrLoading}
                    >
                      {ocrLoading === snap ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Zap className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
