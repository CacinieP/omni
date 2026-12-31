import React, { useEffect, useState, useRef, useCallback } from 'react'
import { StopCircle, Pin, PinOff, Scan, Crop, Video, Layers } from 'lucide-react'
import { cn } from '../lib/utils'
import { applyThemeClass, readStoredThemeIsDark, subscribeThemeSync } from '../lib/theme'
import WindowControls from './WindowControls'

type AudioMode = 'mic' | 'system' | 'mixed' | 'none'
// Normalized rectangle in screen DIP coordinates (area-select runs with the
// Lens window stretched over the primary display, so client coords == screen).
type SelectionArea = { x: number; y: number; width: number; height: number } | null
type DisplayInfo = { width: number; height: number; displayId: string } | null
type Source = { id: string; name: string; display_id: string; thumbnail: string }

function Lens(): React.JSX.Element {
  const [sources, setSources] = useState<Source[]>([])
  const [recording, setRecording] = useState(false)
  const [audioMode, setAudioMode] = useState<AudioMode>(
    () => (localStorage.getItem('omni-lens-audio') as AudioMode) || 'mic'
  )
  const [selection, setSelection] = useState<SelectionArea>(null)
  const [isSelecting, setIsSelecting] = useState(false)
  const [isTopmost, setIsTopmost] = useState(false)
  const [captureMode, setCaptureMode] = useState<'fullscreen' | 'area' | 'app'>('fullscreen')
  const [selectedSource, setSelectedSource] = useState<Source | null>(null)
  const [audioNotice, setAudioNotice] = useState<string | null>(null)

  // Countdown & Confirmation State
  const [countdown, setCountdown] = useState<number | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)

  // Floating Toolbar State
  const [position, setPosition] = useState(() => ({
    x: window.innerWidth / 2 - 250,
    y: window.innerHeight - 100
  }))
  const [isDragging, setIsDragging] = useState(false)
  const dragOffset = useRef({ x: 0, y: 0 })
  const hasDragged = useRef(false)
  const toolbarRef = useRef<HTMLDivElement>(null)
  // Narrow Lens windows get an icon-only toolbar so every control (including
  // Close) stays inside the viewport (#54).
  const [compact, setCompact] = useState(() => window.innerWidth < 700)

  const clampToViewport = useCallback((pos: { x: number; y: number }) => {
    const el = toolbarRef.current
    const w = el?.offsetWidth ?? 500
    const h = el?.offsetHeight ?? 60
    const maxX = Math.max(8, window.innerWidth - w - 8)
    // Leave 16px below so shadow-2xl never clips into a hard edge (#60).
    const maxY = Math.max(8, window.innerHeight - h - 16)
    return {
      x: Math.min(Math.max(pos.x, 8), maxX),
      y: Math.min(Math.max(pos.y, 8), maxY)
    }
  }, [])

  // Until the user drags it, the toolbar stays bottom-centered with shadow
  // clearance; afterwards its position is respected (still clamped) (#60).
  const placeToolbar = useCallback(() => {
    const el = toolbarRef.current
    const w = el?.offsetWidth ?? 437
    const h = el?.offsetHeight ?? 60
    setPosition((p) =>
      clampToViewport(
        hasDragged.current ? p : { x: (window.innerWidth - w) / 2, y: window.innerHeight - h - 24 }
      )
    )
  }, [clampToViewport])

  // Keep the toolbar reachable: the ResizeObserver fires on mount and whenever
  // compact mode changes the toolbar width; window resize re-places too.
  useEffect(() => {
    const el = toolbarRef.current
    if (!el) return
    const ro = new ResizeObserver(placeToolbar)
    ro.observe(el)
    const onResize = (): void => {
      setCompact(window.innerWidth < 700)
      placeToolbar()
    }
    window.addEventListener('resize', onResize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [placeToolbar])

  const videoRef = useRef<HTMLVideoElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const selectionRef = useRef<SelectionArea>(null)
  const displayInfoRef = useRef<DisplayInfo>(null)
  const rafRef = useRef<number | null>(null)
  const streamsRef = useRef<MediaStream[]>([])
  const savePromiseRef = useRef<Promise<boolean> | null>(null)
  const resolveSaveRef = useRef<((ok: boolean) => void) | null>(null)

  const refreshSources = useCallback(async (): Promise<Source[]> => {
    try {
      const fresh = await window.api.getScreenSources()
      setSources(fresh)
      return fresh
    } catch (err: any) {
      setAudioNotice(
        `Could not list screen sources: ${err?.message || 'check screen-recording permission.'}`
      )
      return []
    }
  }, [])

  // Keep OS-level click-through in sync whenever an overlay modal/picker/drag is active (#74).
  const overlayInteractive =
    showConfirm || countdown !== null || isSelecting || captureMode === 'app' || isDragging
  useEffect(() => {
    window.api.lensSetIgnoreMouseEvents(!overlayInteractive)
  }, [overlayInteractive])

  useEffect(() => {
    let cancelled = false
    window.api
      .getScreenSources()
      .then((fresh) => {
        if (!cancelled) setSources(fresh)
      })
      .catch((err: any) => {
        if (!cancelled) {
          setAudioNotice(
            `Could not list screen sources: ${err?.message || 'check screen-recording permission.'}`
          )
        }
      })
    window.api.windowIsTopmost().then((top) => {
      if (!cancelled) setIsTopmost(top)
    })

    // Sync Theme across windows
    applyThemeClass(readStoredThemeIsDark())
    const unsubTheme = subscribeThemeSync()

    // Listen for storage changes to sync audio settings
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'omni-lens-audio') {
        setAudioMode((e.newValue as AudioMode) || 'mic')
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => {
      cancelled = true
      unsubTheme()
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  // Draggable Logic
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (isDragging) {
        setPosition(
          clampToViewport({
            x: e.clientX - dragOffset.current.x,
            y: e.clientY - dragOffset.current.y
          })
        )
      }
    }
    const handleUp = () => setIsDragging(false)
    if (isDragging) {
      window.addEventListener('mousemove', handleMove)
      window.addEventListener('mouseup', handleUp)
    }
    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
    }
  }, [isDragging, clampToViewport])

  const startDrag = (e: React.MouseEvent) => {
    // Only drag if clicking the container background, not buttons
    if ((e.target as HTMLElement).closest('button')) return
    hasDragged.current = true
    setIsDragging(true)
    dragOffset.current = { x: e.clientX - position.x, y: e.clientY - position.y }
  }

  const toggleTopmost = async () => {
    const newState = await window.api.windowToggleTopmost()
    setIsTopmost(newState)
  }

  const cleanupStreams = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    for (const s of streamsRef.current) s.getTracks().forEach((t) => t.stop())
    streamsRef.current = []
    if (videoRef.current) videoRef.current.srcObject = null
  }

  // Flush and wait for disk write if main intercepts a close mid-recording (#74).
  useEffect(() => {
    return window.api.onLensFlushRequested(async () => {
      const recorder = mediaRecorderRef.current
      if (recorder && recorder.state === 'recording') {
        recorder.stop()
      }
      if (savePromiseRef.current) {
        return await savePromiseRef.current
      }
      return true
    })
  }, [])

  // Stop streams if the component unmounts unexpectedly.
  useEffect(() => {
    return () => {
      window.api.lensSetRecording(false)
      if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop()
      cleanupStreams()
    }
  }, [])

  // Phase 3: Actual Media Capture.
  // Area mode crops the desktop stream through a canvas driven by the selected
  // screen rectangle; fullscreen/window mode records the stream directly.
  const executeCapture = useCallback(async () => {
    const freshSources = sources.length > 0 ? sources : await refreshSources()
    const screenSource =
      freshSources.find(
        (s) => displayInfoRef.current && s.display_id === displayInfoRef.current.displayId
      ) || freshSources.find((s) => s.id.startsWith('screen'))
    const sourceId = captureMode === 'app' ? selectedSource?.id : screenSource?.id || 'screen:0:0'
    if (!sourceId) {
      setAudioNotice('No screen source available for capture.')
      return
    }

    // Audio: be honest about what each platform can do. macOS/Linux have no
    // system-audio loopback without a virtual device; Windows can try desktop
    // audio. Every failure degrades visibly instead of silently recording mic.
    const platform = window.api.platform
    const videoConstraint = {
      mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId }
    } as any
    const attempts: { audio: any; notice: string | null }[] = []
    if (audioMode === 'none') {
      attempts.push({ audio: false, notice: null })
    } else if (audioMode === 'mic') {
      attempts.push({ audio: true, notice: null })
    } else if (platform === 'win32') {
      attempts.push({
        audio: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: sourceId } },
        notice: null
      })
      attempts.push({
        audio: true,
        notice: 'System audio capture failed — recording microphone only.'
      })
    } else if (audioMode === 'mixed') {
      attempts.push({
        audio: true,
        notice:
          'System audio is unavailable on macOS/Linux — recording microphone only. Install a loopback device (e.g. BlackHole) to capture system sound.'
      })
    } else {
      attempts.push({
        audio: false,
        notice:
          'System audio is unavailable on macOS/Linux — recording without audio. Install a loopback device (e.g. BlackHole) to capture system sound.'
      })
    }
    if (audioMode !== 'none') {
      attempts.push({ audio: false, notice: 'Audio capture failed — recording without audio.' })
    }

    let stream: MediaStream | null = null
    let notice: string | null = null
    for (const a of attempts) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: a.audio,
          video: videoConstraint
        })
        notice = a.notice
        break
      } catch {
        // try the next degradation level
      }
    }
    if (!stream) {
      setAudioNotice('Screen capture failed. Check screen-recording permission for Omni.')
      return
    }
    setAudioNotice(notice)
    streamsRef.current = [stream]

    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    await video.play().catch(() => {})

    let recordStream: MediaStream = stream
    if (captureMode === 'area' && selection && displayInfoRef.current) {
      // Wait until the real stream dimensions are known (bounded timeout + error handling).
      const ready = await new Promise<boolean>((resolve) => {
        if (video.videoWidth > 0) return resolve(true)
        const timer = setTimeout(() => resolve(video.videoWidth > 0), 5000)
        video.onloadedmetadata = () => {
          clearTimeout(timer)
          resolve(true)
        }
        video.onerror = () => {
          clearTimeout(timer)
          resolve(false)
        }
      })
      if (!ready || video.videoWidth <= 0) {
        cleanupStreams()
        setAudioNotice('Screen video stream failed to initialize.')
        return
      }
      const scale = video.videoWidth / displayInfoRef.current.width
      const sx = Math.max(0, Math.min(video.videoWidth - 2, Math.round(selection.x * scale)))
      const sy = Math.max(0, Math.min(video.videoHeight - 2, Math.round(selection.y * scale)))
      const sw = Math.max(2, Math.min(video.videoWidth - sx, Math.round(selection.width * scale)))
      const sh = Math.max(2, Math.min(video.videoHeight - sy, Math.round(selection.height * scale)))
      const canvas = document.createElement('canvas')
      canvas.width = sw
      canvas.height = sh
      const ctx = canvas.getContext('2d')
      if (ctx) {
        const draw = (): void => {
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)
          rafRef.current = requestAnimationFrame(draw)
        }
        draw()
        recordStream = canvas.captureStream(30)
        stream.getAudioTracks().forEach((t) => recordStream.addTrack(t))
        streamsRef.current.push(recordStream)
      }
    }

    try {
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : ''
      const mediaRecorder = mimeType
        ? new MediaRecorder(recordStream, { mimeType })
        : new MediaRecorder(recordStream)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      savePromiseRef.current = new Promise<boolean>((resolve) => {
        resolveSaveRef.current = resolve
      })

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onerror = () => {
        setAudioNotice('Recording encountered an encoder error.')
      }

      mediaRecorder.onstop = async () => {
        cleanupStreams()
        window.api.lensSetRecording(false)
        const blob = new Blob(chunksRef.current, { type: 'video/webm' })
        chunksRef.current = []
        let saved = false
        try {
          const buffer = await blob.arrayBuffer()
          const fileName = `Inbox/Capture-${Date.now()}.webm`
          await window.api.writeBuffer(fileName, buffer)
          saved = true
        } catch (e: any) {
          console.error('Failed to save capture', e)
          setAudioNotice(`Failed to save recording: ${e?.message || String(e)}`)
        } finally {
          setRecording(false)
          setSelection(null)
          setIsSelecting(false)
          resolveSaveRef.current?.(saved)
          resolveSaveRef.current = null
          savePromiseRef.current = null
        }
      }

      mediaRecorder.start(1000)
      window.api.lensSetRecording(true)
      setRecording(true)
    } catch (e) {
      console.error(e)
      window.api.lensSetRecording(false)
      cleanupStreams()
      resolveSaveRef.current?.(false)
      resolveSaveRef.current = null
      savePromiseRef.current = null
      setAudioNotice('Recorder failed to start on this stream.')
    }
  }, [audioMode, captureMode, selection, selectedSource, sources, refreshSources])

  // Phase 1: Show Confirmation
  const requestCapture = () => {
    if (captureMode === 'app' && !selectedSource) return
    if (captureMode === 'area' && !selection) return
    setShowConfirm(true)
  }

  // Phase 2: Start Countdown
  const confirmCapture = () => {
    setShowConfirm(false)
    setCountdown(3)
  }

  // Countdown Logic
  useEffect(() => {
    if (countdown === null) return
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
      return () => clearTimeout(timer)
    }
    // Fire capture from a callback (not synchronously in the effect body).
    const t = setTimeout(() => {
      setCountdown(null)
      void executeCapture()
    }, 0)
    return () => clearTimeout(t)
  }, [countdown, executeCapture])

  const stopCapture = () => {
    mediaRecorderRef.current?.stop()
    setRecording(false)
  }

  // --- Area selection (window covers the primary display while selecting) ---
  const beginAreaSelect = async () => {
    const info = await window.api.lensBeginAreaSelect()
    if (!info) return
    displayInfoRef.current = info
    setCaptureMode('area')
    setSelectedSource(null)
    setSelection(null)
    setIsSelecting(true)
  }

  const endAreaSelect = useCallback(async (keep: SelectionArea) => {
    setIsSelecting(false)
    setSelection(keep)
    await window.api.lensEndAreaSelect()
  }, [])

  useEffect(() => {
    if (!isSelecting) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') void endAreaSelect(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isSelecting, endAreaSelect])

  const switchMode = async (mode: 'fullscreen' | 'app') => {
    if (isSelecting) await window.api.lensEndAreaSelect()
    setIsSelecting(false)
    setSelection(null)
    setCaptureMode(mode)
    setSelectedSource(null)
    if (mode === 'app') void refreshSources()
  }

  const normalizeSelection = (s: SelectionArea): SelectionArea => {
    if (!s) return null
    return {
      x: s.width >= 0 ? s.x : s.x + s.width,
      y: s.height >= 0 ? s.y : s.y + s.height,
      width: Math.abs(s.width),
      height: Math.abs(s.height)
    }
  }

  return (
    <div className="h-screen w-screen bg-transparent overflow-hidden relative font-sans pointer-events-none">
      <style>{`
        @keyframes ping-once {
          0% { transform: scale(1); opacity: 1; }
          100% { transform: scale(2); opacity: 0; }
        }
        .animate-ping-once {
          animation: ping-once 1s cubic-bezier(0, 0, 0.2, 1) infinite;
        }
      `}</style>

      {/* Countdown Overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center pointer-events-auto">
          <div className="w-40 h-40 rounded-full bg-card/90 border border-primary/40 shadow-[0_24px_64px_rgba(0,0,0,0.55)] flex items-center justify-center">
            <div className="text-7xl font-black text-primary animate-ping-once drop-shadow-2xl">
              {countdown > 0 ? countdown : 'GO!'}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Overlay */}
      {showConfirm && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 overflow-y-auto pointer-events-auto">
          <div className="w-full max-w-sm bg-card border border-border/60 rounded-[2rem] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.65)] p-6 animate-in zoom-in-95">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-primary/20 flex items-center justify-center text-primary shadow-lg shadow-primary/10">
                <Video className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-widest mb-1.5">
                  Ready to Record?
                </h3>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  Mode: <span className="text-foreground">{captureMode}</span> | Audio:{' '}
                  <span className="text-foreground">{audioMode}</span>
                </p>
                {captureMode === 'area' && selection && (
                  <p className="text-[10px] text-muted-foreground mt-1 font-mono">
                    {Math.round(selection.width)} × {Math.round(selection.height)} region
                  </p>
                )}
              </div>
              <div className="flex w-full gap-3 pt-2">
                <button
                  onClick={() => setShowConfirm(false)}
                  className="flex-1 py-3 text-xs font-black uppercase tracking-widest text-muted-foreground hover:text-foreground transition-all no-drag"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmCapture}
                  className="flex-1 py-3 bg-primary text-primary-foreground text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-primary/20 hover:scale-105 active:scale-95 transition-all no-drag"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* App Source Selector (Centered) */}
      {captureMode === 'app' && !recording && !showConfirm && countdown === null && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-background/95 backdrop-blur-xl border border-border rounded-xl p-4 shadow-2xl max-h-[calc(100vh-32px)] overflow-y-auto no-drag w-96 max-w-[calc(100vw-32px)] custom-scrollbar z-40 animate-in fade-in zoom-in-95 pointer-events-auto">
          <div className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2 sticky top-0 bg-background/90 p-2 z-10 flex justify-between items-center">
            <span>Select Window</span>
            <button
              onClick={() => switchMode('fullscreen')}
              className="text-primary hover:underline"
            >
              Cancel
            </button>
          </div>
          <div className="space-y-1">
            {sources
              .filter((s) => s.id.startsWith('window'))
              .map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedSource(s)}
                  className={cn(
                    'w-full flex items-center gap-3 p-2 rounded-lg text-left text-xs transition-colors group',
                    selectedSource?.id === s.id
                      ? 'bg-primary text-primary-foreground'
                      : 'hover:bg-muted'
                  )}
                >
                  <img
                    src={s.thumbnail}
                    className="w-10 h-10 rounded object-cover bg-black border border-border/20 group-hover:border-primary/50 transition-colors"
                  />
                  <span className="truncate flex-1 font-medium">{s.name}</span>
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Area Selection Overlay — fullscreen while selecting */}
      {captureMode === 'area' &&
        isSelecting &&
        !recording &&
        !showConfirm &&
        countdown === null && (
          <div
            className="fixed inset-0 bg-black/40 cursor-crosshair z-[100] no-drag pointer-events-auto"
            onMouseDown={(e) => {
              selectionRef.current = { x: e.clientX, y: e.clientY, width: 0, height: 0 }
              setSelection(selectionRef.current)
            }}
            onMouseMove={(e) => {
              if (selectionRef.current && e.buttons === 1) {
                const current = selectionRef.current
                const next = {
                  ...current,
                  width: e.clientX - current.x,
                  height: e.clientY - current.y
                }
                selectionRef.current = next
                setSelection(next)
              }
            }}
            onMouseUp={() => {
              const norm = normalizeSelection(selectionRef.current)
              selectionRef.current = norm
              if (norm && norm.width >= 8 && norm.height >= 8) {
                void endAreaSelect(norm)
              } else {
                // Too small (or a stray click): cancel and restore the toolbar.
                void endAreaSelect(null)
              }
            }}
          >
            {selection && (
              <div
                className="absolute border-2 border-primary bg-primary/10"
                style={{
                  left: normalizeSelection(selection)?.x,
                  top: normalizeSelection(selection)?.y,
                  width: Math.abs(selection.width),
                  height: Math.abs(selection.height)
                }}
              >
                <div className="absolute -top-6 left-0 bg-primary text-white text-[10px] px-2 py-0.5 rounded font-bold shadow-lg">
                  {Math.abs(Math.round(selection.width))} x {Math.abs(Math.round(selection.height))}
                </div>
              </div>
            )}
            <div className="absolute top-10 left-1/2 -translate-x-1/2 bg-black/80 text-white px-4 py-2 rounded-full text-xs font-bold pointer-events-none border border-white/20">
              Drag to select the recording area (release to confirm)
            </div>
          </div>
        )}

      {/* Audio degradation notice */}
      {audioNotice && !isSelecting && (
        <div
          onMouseEnter={() => window.api.lensSetIgnoreMouseEvents(false)}
          onMouseLeave={() => {
            if (!overlayInteractive) window.api.lensSetIgnoreMouseEvents(true)
          }}
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] max-w-md bg-black/80 text-white text-[10px] px-4 py-2 rounded-xl border border-white/20 no-drag pointer-events-auto"
        >
          {audioNotice}
          <button onClick={() => setAudioNotice(null)} className="ml-2 text-primary font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Draggable Toolbar */}
      <div
        ref={toolbarRef}
        onMouseEnter={() => window.api.lensSetIgnoreMouseEvents(false)}
        onMouseLeave={() => {
          if (!overlayInteractive) window.api.lensSetIgnoreMouseEvents(true)
        }}
        className={cn(
          'fixed z-[60] flex items-center p-2 bg-background/90 backdrop-blur-2xl border border-border/50 rounded-2xl shadow-2xl cursor-move ring-1 ring-border/20 pointer-events-auto',
          compact ? 'gap-2' : 'gap-4',
          isDragging
            ? 'shadow-none opacity-90 scale-[1.01]'
            : 'transition-[opacity,box-shadow,transform] hover:shadow-primary/10 hover:ring-primary/30',
          (showConfirm || countdown !== null || isSelecting) && 'opacity-0 pointer-events-none'
        )}
        style={{ left: position.x, top: position.y }}
        onMouseDown={startDrag}
      >
        {/* Capture Modes (Labeled & Clear) */}
        {!recording && (
          <div className="flex bg-muted/60 rounded-xl p-1 border border-border/20 gap-1">
            <button
              onClick={() => switchMode('fullscreen')}
              className={cn(
                'py-2 rounded-lg flex items-center gap-2 transition-all',
                compact ? 'px-2' : 'px-3',
                captureMode === 'fullscreen'
                  ? 'bg-background text-primary shadow-sm ring-1 ring-border/20'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
              title="Record Full Screen"
            >
              <Scan className="w-4 h-4" />
              {!compact && (
                <span className="text-[10px] font-bold uppercase tracking-wide">Screen</span>
              )}
            </button>
            <button
              onClick={beginAreaSelect}
              className={cn(
                'py-2 rounded-lg flex items-center gap-2 transition-all',
                compact ? 'px-2' : 'px-3',
                captureMode === 'area'
                  ? 'bg-background text-primary shadow-sm ring-1 ring-border/20'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
              title={`Record Selected Area${selection ? ` (${Math.round(selection.width)}×${Math.round(selection.height)})` : ''}`}
            >
              <Crop className="w-4 h-4" />
              {!compact && (
                <span className="text-[10px] font-bold uppercase tracking-wide">
                  Area
                  {selection
                    ? ` ${Math.round(selection.width)}×${Math.round(selection.height)}`
                    : ''}
                </span>
              )}
            </button>
            <button
              onClick={() => switchMode('app')}
              className={cn(
                'py-2 rounded-lg flex items-center gap-2 transition-all',
                compact ? 'px-2' : 'px-3',
                captureMode === 'app'
                  ? 'bg-background text-primary shadow-sm ring-1 ring-border/20'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
              title="Record Specific Window"
            >
              <Layers className="w-4 h-4" />
              {!compact && (
                <span className="text-[10px] font-bold uppercase tracking-wide">Window</span>
              )}
            </button>
          </div>
        )}

        <div className="w-px h-8 bg-border/20" />

        {/* Record Action Button (Prominent) */}
        <button
          onClick={recording ? stopCapture : requestCapture}
          disabled={
            ((!selectedSource && captureMode === 'app') ||
              (!selection && captureMode === 'area')) &&
            !recording
          }
          className={cn(
            'h-10 rounded-xl flex items-center gap-2 font-black uppercase text-xs tracking-wider shadow-lg transition-all active:scale-95',
            compact ? 'pl-2 pr-3' : 'pl-3 pr-4',
            recording
              ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
              : 'bg-primary hover:bg-primary/90 text-primary-foreground',
            ((!selectedSource && captureMode === 'app') ||
              (!selection && captureMode === 'area')) &&
              !recording &&
              'opacity-50 grayscale cursor-not-allowed'
          )}
        >
          {recording ? <StopCircle className="w-5 h-5" /> : <Video className="w-5 h-5 ml-1" />}
          <span>{recording ? 'Stop Rec' : 'Start Rec'}</span>
        </button>

        <div className="w-px h-8 bg-border/20" />

        {/* Window Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={toggleTopmost}
            className={cn(
              'p-2 rounded-lg transition-all',
              isTopmost
                ? 'text-primary bg-primary/10'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          <WindowControls
            buttonClassName="p-2 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-all"
            closeTitle="Close Lens"
          />
        </div>
      </div>

      {/* Hidden Video for stream processing */}
      <video ref={videoRef} className="hidden" muted playsInline />
    </div>
  )
}

export default Lens
