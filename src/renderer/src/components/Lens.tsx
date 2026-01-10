import React, { useEffect, useState, useRef } from 'react'
import {
  Camera,
  StopCircle,
  Mic,
  Volume2,
  Layers,
  Crosshair,
  Monitor,
  X,
  Minus,
  Pin,
  PinOff,
  ChevronLeft,
  ChevronRight,
  GalleryThumbnails,
  Scan,
  Crop,
  CheckCircle2,
  Video,
  Edit,
  Sun,
  Moon,
  Trash2,
  List,
  FolderOpen,
  PanelLeft,
  PanelRight
} from 'lucide-react'
import { cn } from '../lib/utils'

type AudioMode = 'mic' | 'system' | 'mixed' | 'none'
type SelectionArea = { x: number; y: number; width: number; height: number } | null

function Lens(): React.JSX.Element {
  const [sources, setSources] = useState<{ id: string; name: string; thumbnail: string }[]>([])
  const format = 'mp4'
  const [recording, setRecording] = useState(false)
  const [audioMode, setAudioMode] = useState<AudioMode>('mic')
  const [selection, setSelection] = useState<SelectionArea>(null)
  const [isSelecting, setIsSelecting] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [isTopmost, setIsTopmost] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [isAreaConfirmed, setIsAreaConfirmed] = useState(false)

  // New UI State
  const [viewMode, setViewMode] = useState<'carousel' | 'list'>('carousel')
  const [captureMode, setCaptureMode] = useState<'fullscreen' | 'area' | 'app' | 'lecture'>('fullscreen')
  const [selectedSource, setSelectedSource] = useState<{ id: string; name: string } | null>(null)
  const [isDarkMode, setIsDarkMode] = useState(true)
  const [captures, setCaptures] = useState<{ name: string; path: string; thumbnail?: string; mtime?: string }[]>([])
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success'>('idle')
  const [showStartFlash, setShowStartFlash] = useState(false)
  const [tagsMap, setTagsMap] = useState<Record<string, string[]>>({})

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode)
  }, [isDarkMode])

  // Ref for the video preview and capturing
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const selectionRef = useRef<SelectionArea>(null)
  const animationFrameId = useRef<number | null>(null)
  const lastSourceId = useRef<string>('')
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null)

  const checkTopmost = async () => {
    const top = await window.api.windowIsTopmost()
    setIsTopmost(top)
  }

  const toggleTopmost = () => {
    window.api.windowToggleTopmost()
    setIsTopmost(!isTopmost)
  }

  const loadSources = async () => {
    const list = await window.api.getScreenSources()
    setSources(list)
  }

  const loadCaptures = async () => {
    try {
      const files = await window.api.getFiles('Inbox')
      const recents = files
        .filter((f) => f.name.match(/\.(mp4|webm|mkv|mov|png|jpg)$/))
        .map(f => ({
          ...f,
          thumbnail: f.path,
          mtime: (f as any).stats?.mtime ? new Date((f as any).stats.mtime).toLocaleString() : 'Recently'
        }))
        .sort((a, b) => {
          const timeA = (a as any).stats?.mtime ? new Date((a as any).stats.mtime).getTime() : 0
          const timeB = (b as any).stats?.mtime ? new Date((b as any).stats.mtime).getTime() : 0
          return timeB - timeA
        })
        .slice(0, 50)
      setCaptures(recents)
    } catch (e) {
      console.error(e)
    }
  }

  const loadTags = async () => {
    const tags = await window.api.tagsGet()
    setTagsMap(tags)
  }

  useEffect(() => {
    loadSources()
    loadCaptures()
    checkTopmost()
    loadTags()

    // Cleanup on unmount
    return () => {
      if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current)
      if (videoRef.current?.srcObject) {
        ; (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop())
      }
      if (cameraVideoRef.current?.srcObject) {
        ; (cameraVideoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop())
      }
    }
  }, [])

  const startCapture = (source: { id: string, name: string }) => {
    setSelectedSource(source)
    lastSourceId.current = source.id
    if (captureMode !== 'area') {
      setCountdown(3)
    }
  }

  const performCapture = async (sourceId: string) => {
    try {
      const audioStreams: MediaStreamTrack[] = []
      if (audioMode === 'mic' || audioMode === 'mixed') {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        audioStreams.push(...micStream.getAudioTracks())
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio:
          audioMode === 'system' || audioMode === 'mixed'
            ? {
              mandatory: {
                chromeMediaSource: 'desktop',
                chromeMediaSourceId: sourceId
              }
            }
            : (false as any),
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId
          }
        } as any
      })

      let finalStream = stream
      if (audioMode === 'mixed' || (audioMode === 'mic' && audioStreams.length > 0)) {
        const audioContext = new AudioContext()
        const destination = audioContext.createMediaStreamDestination()
        if (audioStreams.length > 0) {
          const micSource = audioContext.createMediaStreamSource(new MediaStream(audioStreams))
          micSource.connect(destination)
        }
        if (stream.getAudioTracks().length > 0) {
          const systemSource = audioContext.createMediaStreamSource(
            new MediaStream([stream.getAudioTracks()[0]])
          )
          systemSource.connect(destination)
        }
        finalStream = new MediaStream([
          ...stream.getVideoTracks(),
          ...destination.stream.getAudioTracks()
        ])
      } else if (audioMode === 'mic') {
        finalStream = new MediaStream([...stream.getVideoTracks(), ...audioStreams])
      } else if (audioMode === 'none') {
        finalStream = new MediaStream([...stream.getVideoTracks()])
      }

      let captureStream = finalStream
      if ((captureMode === 'area' || captureMode === 'lecture') && canvasRef.current) {
        const canvas = canvasRef.current
        const ctx = canvas.getContext('2d')
        const { x, y, width, height } = captureMode === 'area' ? (selectionRef.current || { x: 0, y: 0, width: 1920, height: 1080 }) : { x: 0, y: 0, width: 1920, height: 1080 }

        // Stability fix: ensure positive dimensions
        let safeWidth = Math.max(1, width)
        let safeHeight = Math.max(1, height)

        if (captureMode === 'lecture') {
          // Detect screen size from stream
          const settings = stream.getVideoTracks()[0].getSettings()
          safeWidth = settings.width || 1920
          safeHeight = settings.height || 1080
        }

        canvas.width = safeWidth
        canvas.height = safeHeight

        const screenVideo = document.createElement('video')
        screenVideo.srcObject = finalStream
        screenVideo.muted = true
        await screenVideo.play()

        let camVideo: HTMLVideoElement | null = null
        if (captureMode === 'lecture') {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: true })
          camVideo = document.createElement('video')
          camVideo.srcObject = camStream
          camVideo.muted = true
          await camVideo.play()

          if (cameraVideoRef.current) {
            cameraVideoRef.current.srcObject = camStream
            cameraVideoRef.current.play()
          }
        }

        const drawFrame = () => {
          if (ctx) {
            // Draw Screen
            if (captureMode === 'area') {
              ctx.drawImage(screenVideo, x, y, safeWidth, safeHeight, 0, 0, safeWidth, safeHeight)
            } else {
              ctx.drawImage(screenVideo, 0, 0, safeWidth, safeHeight)
            }

            // Draw Camera (PiP)
            if (captureMode === 'lecture' && camVideo) {
              const camW = safeWidth * 0.25
              const camH = (camW * 9) / 16
              const margin = 30
              ctx.save()
              ctx.beginPath()
              ctx.roundRect(safeWidth - camW - margin, safeHeight - camH - margin, camW, camH, 20)
              ctx.clip()
              ctx.drawImage(camVideo, safeWidth - camW - margin, safeHeight - camH - margin, camW, camH)
              ctx.restore()
            }
          }
          animationFrameId.current = requestAnimationFrame(drawFrame)
        }
        drawFrame()
        const canvasStream = canvas.captureStream(60)
        finalStream.getAudioTracks().forEach((track) => canvasStream.addTrack(track))
        captureStream = canvasStream
      }

      if (videoRef.current) {
        videoRef.current.srcObject = captureStream
        videoRef.current.play()
      }

      let mimeType = 'video/webm'
      if (format === 'mp4') {
        mimeType = MediaRecorder.isTypeSupported('video/mp4; codecs=avc1')
          ? 'video/mp4; codecs=avc1'
          : 'video/mp4'
      }

      const mediaRecorder = new MediaRecorder(captureStream, { mimeType })
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current)
        const blob = new Blob(chunksRef.current, { type: mimeType })
        const buffer = await blob.arrayBuffer()
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm'
        const fileName = `Inbox/Capture-${Date.now()}.${ext}`
        try {
          setSaveStatus('saving')
          await window.api.writeBuffer(fileName, buffer)
          setSaveStatus('success')

          // Data Closed-Loop: Refresh and Return
          await loadCaptures()

          setTimeout(() => {
            setSaveStatus('idle')
            setSelectedSource(null)
            setIsAreaConfirmed(false)
            setSelection(null)
            selectionRef.current = null
          }, 1500)
        } catch (err) {
          console.error('Failed to save recording', err)
          setSaveStatus('idle')
        }
      }

      mediaRecorder.start()
      setRecording(true)
    } catch (e) {
      console.error(e)
      setCountdown(null)
    }
  }

  useEffect(() => {
    let timer: any
    if (countdown !== null && countdown > 0) {
      timer = setTimeout(() => setCountdown(countdown - 1), 1000)
    } else if (countdown === 0) {
      setCountdown(null)
      setIsAreaConfirmed(false)
      setShowStartFlash(true)
      setTimeout(() => setShowStartFlash(false), 500)
      performCapture(lastSourceId.current)
    }
    return () => clearTimeout(timer)
  }, [countdown])

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isSelecting) {
        setIsSelecting(false)
        setSelection(null)
        selectionRef.current = null
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [isSelecting])

  const isDragging = useRef(false)
  const selectionStart = useRef<{ x: number; y: number } | null>(null)

  const handleSelectionStart = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return
    isDragging.current = true
    selectionStart.current = { x: e.clientX, y: e.clientY }
    setSelection({ x: e.clientX, y: e.clientY, width: 0, height: 0 })
  }

  const handleSelectionMove = (e: React.MouseEvent) => {
    if (!isDragging.current || !selectionStart.current) return
    const x = Math.min(e.clientX, selectionStart.current.x)
    const y = Math.min(e.clientY, selectionStart.current.y)
    const width = Math.abs(e.clientX - selectionStart.current.x)
    const height = Math.abs(e.clientY - selectionStart.current.y)
    const newSelection = { x, y, width, height }
    setSelection(newSelection)
    selectionRef.current = newSelection
  }

  const handleSelectionEnd = () => {
    isDragging.current = false
    selectionStart.current = null
    if (selection && selection.width > 20 && selection.height > 20) {
      // Stay in selection mode but show confirm button
    } else {
      setSelection(null)
      selectionRef.current = null
      setIsSelecting(false)
    }
  }

  const confirmSelection = () => {
    setIsSelecting(false)
    setIsAreaConfirmed(true)
    setCountdown(3)
  }

  const stopCapture = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
    setRecording(false)
    if (animationFrameId.current) cancelAnimationFrame(animationFrameId.current)

    // Comprehensive stream cleanup
    const stopTracks = (stream: MediaStream | null) => {
      if (stream) stream.getTracks().forEach(track => {
        track.stop()
        track.enabled = false
      })
    }

    if (videoRef.current?.srcObject) {
      stopTracks(videoRef.current.srcObject as MediaStream)
      videoRef.current.srcObject = null
    }
    if (cameraVideoRef.current?.srcObject) {
      stopTracks(cameraVideoRef.current.srcObject as MediaStream)
      cameraVideoRef.current.srcObject = null
    }
  }

  return (
    <div className="h-screen bg-matte-black text-foreground flex p-4 drag overflow-hidden transition-all duration-500 rounded-[2.5rem] border border-border/20 shadow-2xl relative">

      {/* Sidebar Toggle */}
      <button
        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        className={cn(
          "absolute top-1/2 -translate-y-1/2 z-50 p-2 bg-card border border-border rounded-full shadow-xl hover:bg-primary hover:text-white transition-all transform",
          isSidebarCollapsed ? "left-4 translate-x-0" : "left-[320px] -translate-x-1/2"
        )}
      >
        {isSidebarCollapsed ? <PanelRight className="w-4 h-4" /> : <PanelLeft className="w-4 h-4" />}
      </button>

      {/* Sidebar Controls */}
      <div
        className={cn(
          "border-r border-border/30 flex flex-col bg-muted/20 backdrop-blur-md relative drag shrink-0 transition-all duration-300 ease-in-out z-40",
          isSidebarCollapsed ? "w-0 opacity-0 pointer-events-none overflow-hidden" : "w-80"
        )}
      >
        {/* Sidebar Header */}
        <div className="flex border-b border-border/30 px-6 py-8 items-center justify-between no-drag">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/20 rounded-xl flex items-center justify-center text-primary shadow-lg shadow-primary/10">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm font-black uppercase tracking-[0.2em] text-foreground">
                Explorer
              </span>
              <div className="text-[11px] text-primary font-black uppercase tracking-wider">Omini Lens</div>
            </div>
          </div>
          <button
            onClick={() => window.api.showItemInFolder('')}
            className="p-2.5 bg-muted/50 hover:bg-primary hover:text-white text-muted-foreground rounded-xl transition-all active:scale-95"
            title="Open Root Folder"
          >
            <FolderOpen className="w-5 h-5" />
          </button>
        </div>

        {/* Capture Settings in Sidebar */}
        <div className="p-4 space-y-6 no-drag flex-1 overflow-auto custom-scrollbar">
          <div className="space-y-4">
            <div className="text-[11px] font-black uppercase tracking-widest text-primary/80 px-2">
              Precision
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setCaptureMode('fullscreen')}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm',
                  captureMode === 'fullscreen' ? 'bg-primary text-white shadow-primary/20' : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Scan className="w-3.5 h-3.5" /> Full
              </button>
              <button
                onClick={() => { setCaptureMode('area'); setIsSelecting(true); setSelectedSource(null); }}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm',
                  captureMode === 'area' ? 'bg-primary text-white shadow-primary/20' : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Crop className="w-3.5 h-3.5" /> Area
              </button>
              <button
                onClick={() => { setCaptureMode('app'); setSelectedSource(null); }}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm',
                  captureMode === 'app' ? 'bg-primary text-white shadow-primary/20' : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Monitor className="w-3.5 h-3.5" /> App
              </button>
              <button
                onClick={() => {
                  setCaptureMode('lecture');
                  setSelectedSource(null);
                  setIsAreaConfirmed(false);
                  setSelection(null);
                  selectionRef.current = null;
                }}
                className={cn(
                  'flex items-center gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm',
                  captureMode === 'lecture' ? 'bg-primary text-white shadow-primary/20' : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                <Video className="w-3.5 h-3.5" /> Lecture
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="text-[11px] font-black uppercase tracking-widest text-primary/80 px-2">
              Audio Mode
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'none', label: 'Silent', icon: <Monitor className="w-3.5 h-3.5" /> },
                { id: 'system', label: 'System Sound', icon: <Volume2 className="w-3.5 h-3.5" /> },
                { id: 'mic', label: 'Microphone', icon: <Mic className="w-3.5 h-3.5" /> },
                { id: 'mixed', label: 'System + Mic', icon: <Layers className="w-3.5 h-3.5" /> }
              ].map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => setAudioMode(mode.id as AudioMode)}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm',
                    audioMode === mode.id ? 'bg-primary text-white shadow-primary/20' : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                  )}
                >
                  {mode.icon}
                  <span className="truncate">{mode.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="h-px bg-border/20 my-2" />
        </div>

        <div className="p-4 border-t border-border/30 no-drag flex flex-col items-center gap-2">
          <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
          {!isSidebarCollapsed && <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-500/80">Active</span>}
        </div>
      </div>

      {/* Main Broadcast Stage */}
      <div className="flex-1 flex flex-col min-w-0 no-drag overflow-hidden">
        <div className="flex justify-between items-center mb-2 bg-card/60 backdrop-blur-3xl p-1.5 rounded-2xl border border-border/30 shadow-2xl drag no-drag">
          <div className="flex items-center gap-2 pl-4">
            <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Context Engine Status</span>
          </div>

          <div className="flex items-center gap-1 no-drag pr-2">
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="p-2 hover:bg-primary/20 text-muted-foreground hover:text-primary rounded-xl transition-all"
              title="Toggle Theme"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <div className="w-px h-4 bg-border/20 mx-1" />
            <button
              onClick={toggleTopmost}
              className={cn(
                'p-2 rounded-xl border border-border/30 transition-all hover:bg-card shadow-sm',
                isTopmost ? 'text-primary bg-primary/10 border-primary' : 'text-muted-foreground'
              )}
            >
              {isTopmost ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
            </button>
            <button
              onClick={() => window.api.windowMinimize()}
              className="p-2 rounded-xl border border-border/30 text-muted-foreground hover:bg-card transition-all shadow-sm"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={() => window.api.windowClose()}
              className="p-2 rounded-xl border border-border/30 text-muted-foreground hover:bg-red-500/10 hover:text-red-500 transition-all shadow-sm"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 flex flex-col overflow-hidden gap-2">
          <div className="flex-1 flex overflow-hidden">
            <div className="flex-1 rounded-[2rem] border border-border/30 bg-muted/20 relative overflow-hidden backdrop-blur-sm group transition-all duration-700 mx-2">
              {recording || countdown || isSelecting || isAreaConfirmed || selectedSource ? (
                /* Capture / Preview View */
                <div className="h-full flex flex-col items-center justify-center p-6 animate-in fade-in zoom-in-95 duration-700 relative">
                  {!recording && !isSelecting && (
                    <button
                      onClick={() => { setSelectedSource(null); setIsAreaConfirmed(false); }}
                      className="absolute top-6 left-6 p-2 hover:bg-primary/20 text-muted-foreground hover:text-primary rounded-xl transition-all flex items-center gap-2 text-[10px] font-black uppercase tracking-widest no-drag"
                    >
                      <ChevronLeft className="w-4 h-4" /> Back to Archive
                    </button>
                  )}
                  <div className={cn(
                    "relative w-full max-w-4xl rounded-[1.5rem] overflow-hidden border-2 bg-black shadow-2xl transition-all duration-300",
                    recording ? "border-red-500/50 shadow-red-500/20" : "border-primary/20",
                    showStartFlash && "ring-8 ring-white/50 border-white scale-[1.02]"
                  )}>
                    <video ref={videoRef} className="w-full h-auto object-contain" muted />

                    {captureMode === 'lecture' && (recording || countdown || selectedSource) && (
                      <div className="absolute bottom-6 right-6 w-1/4 aspect-video rounded-2xl border-2 border-primary/50 overflow-hidden shadow-2xl bg-black">
                        <video ref={cameraVideoRef} className="w-full h-full object-cover" muted autoPlay />
                        <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/50 backdrop-blur-md rounded-full border border-white/10 text-[8px] font-black uppercase tracking-widest text-white/80">Live Feed</div>
                      </div>
                    )}

                    {countdown && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-matte-black/60 backdrop-blur-md z-40">
                        {isAreaConfirmed && (
                          <div className="mb-4 px-4 py-2 bg-primary/20 rounded-full border border-primary/40 animate-pulse">
                            <span className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Stage Confirmed</span>
                          </div>
                        )}
                        <div className="relative">
                          {/* Pulsing Rings */}
                          <div className="absolute inset-0 scale-150 border-4 border-primary/30 rounded-full animate-ping opacity-20" />
                          <div className="absolute inset-0 scale-125 border-4 border-primary/50 rounded-full animate-pulse opacity-40" />
                          <div className="w-48 h-48 flex items-center justify-center rounded-full bg-primary/10 border-4 border-primary shadow-[0_0_100px_rgba(176,137,104,0.4)] animate-in zoom-in duration-300">
                            <span className="text-9xl font-black text-primary drop-shadow-[0_0_50px_rgba(176,137,104,0.5)]">
                              {countdown}
                            </span>
                          </div>
                        </div>
                        <div className="mt-8 text-xs font-black uppercase tracking-[0.4em] text-primary/60 animate-pulse">Broadcasting Soon</div>
                      </div>
                    )}

                    {saveStatus !== 'idle' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-matte-black/80 backdrop-blur-xl z-50 animate-in fade-in duration-500">
                        {saveStatus === 'saving' ? (
                          <>
                            <div className="w-20 h-20 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-6" />
                            <div className="text-xl font-black uppercase tracking-[0.3em] text-primary animate-pulse">Packaging Context</div>
                            <div className="text-[10px] text-muted-foreground font-black uppercase tracking-widest mt-2">Writing to Secure Archive...</div>
                          </>
                        ) : (
                          <>
                            <div className="w-24 h-24 bg-primary rounded-full flex items-center justify-center mb-6 shadow-2xl shadow-primary/40 animate-in zoom-in duration-500">
                              <CheckCircle2 className="w-12 h-12 text-white" />
                            </div>
                            <div className="text-xl font-black uppercase tracking-[0.3em] text-white">Archived Successfully</div>
                            <div className="text-[10px] text-primary font-black uppercase tracking-widest mt-2">Returning to Explorer</div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  {recording ? (
                    <button
                      onClick={stopCapture}
                      className="mt-6 px-10 py-4 bg-red-600 hover:bg-red-500 text-white font-black uppercase tracking-[0.2em] rounded-[1.5rem] shadow-2xl shadow-red-500/30 transition-all hover:scale-110 active:scale-95 flex items-center gap-2 no-drag"
                    >
                      <StopCircle className="w-5 h-5" /> Stop Capture
                    </button>
                  ) : (selectedSource || isAreaConfirmed) && !countdown ? (
                    <div className="mt-6 flex flex-col items-center gap-2">
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Ready to broadcast: {selectedSource?.name || 'Custom Area'}</p>
                      <button
                        onClick={() => startCapture(selectedSource || { id: lastSourceId.current, name: 'Custom' })}
                        className="px-10 py-4 bg-primary text-primary-foreground font-black uppercase tracking-[0.2em] rounded-[1.5rem] shadow-2xl shadow-primary/30 transition-all hover:scale-110 active:scale-95 flex items-center gap-2 no-drag"
                      >
                        <Video className="w-5 h-5" /> Initialize Capture
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                /* Archive View (Default) */
                <div className="h-full flex flex-col p-4 overflow-hidden no-drag">
                  <div className="flex items-center justify-between mb-4 px-2">
                    <h2 className="text-xs font-black uppercase tracking-[0.2em] text-primary">Archive Library</h2>
                    <div className="flex items-center gap-1 bg-muted/30 p-1 rounded-lg">
                      <button
                        onClick={() => setViewMode('carousel')}
                        className={cn("p-1.5 rounded-md transition-all", viewMode === 'carousel' ? "bg-primary text-white" : "text-muted-foreground hover:bg-muted/50")}
                      >
                        <GalleryThumbnails className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setViewMode('list')}
                        className={cn("p-1.5 rounded-md transition-all", viewMode === 'list' ? "bg-primary text-white" : "text-muted-foreground hover:bg-muted/50")}
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <ArchiveExplorer viewMode={viewMode} captures={captures} load={loadCaptures} tagsMap={tagsMap} setTagsMap={setTagsMap} />
                </div>
              )}
            </div>

            {/* Right Source Panel */}
            <div className="w-72 h-full flex flex-col bg-card/30 backdrop-blur-xl border border-border/30 rounded-[2rem] overflow-hidden">
              <div className="p-6 border-b border-border/30 flex items-center justify-between">
                <div className="text-xs font-black uppercase tracking-[0.2em] text-primary">Live Sources</div>
                <div className="text-[10px] text-muted-foreground font-bold uppercase tracking-widest animate-pulse">Ready</div>
              </div>
              <div className="flex-1 overflow-auto custom-scrollbar p-4 space-y-2 no-drag">
                {sources
                  .filter(s => {
                    if (captureMode === 'fullscreen' || captureMode === 'area') return s.id.startsWith('screen')
                    if (captureMode === 'app') return s.id.startsWith('window')
                    return true
                  })
                  .map((source) => (
                    <div
                      key={source.id}
                      onClick={() => startCapture(source)}
                      className={cn(
                        "flex items-center gap-3 p-3 rounded-2xl border transition-all cursor-pointer group active:scale-[0.99]",
                        selectedSource?.id === source.id ? "bg-primary/20 border-primary/40 shadow-lg" : "bg-muted/10 hover:bg-primary/10 border-border/20 hover:border-primary/40"
                      )}
                    >
                      <div className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center transition-all",
                        selectedSource?.id === source.id ? "bg-primary text-primary-foreground" : "bg-muted/20 text-muted-foreground group-hover:bg-primary group-hover:text-primary-foreground"
                      )}>
                        {source.id.startsWith('screen') ? <Monitor className="w-4 h-4" /> : <Layers className="w-4 h-4" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className={cn(
                          "font-bold text-[11px] truncate transition-colors",
                          selectedSource?.id === source.id ? "text-primary" : "text-foreground group-hover:text-primary"
                        )}>
                          {source.name}
                        </h4>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>

        {/* Selection Overlay - also visible during countdown to show area */}
        {(isSelecting || (countdown !== null && captureMode === 'area')) && (
          <div
            className={cn(
              "fixed inset-0 bg-matte-black/70 z-50 no-drag select-none backdrop-blur-[2px] animate-in fade-in",
              isSelecting ? "cursor-crosshair" : "cursor-default pointer-events-none"
            )}
            onMouseDown={isSelecting ? handleSelectionStart : undefined}
            onMouseMove={isSelecting ? handleSelectionMove : undefined}
            onMouseUp={isSelecting ? handleSelectionEnd : undefined}
          >
            {isSelecting && (
              <div className="absolute top-12 left-1/2 -translate-x-1/2 flex flex-col items-center gap-4 text-white">
                <div className="p-4 bg-primary/20 backdrop-blur-2xl rounded-3xl border border-primary/40 shadow-2xl animate-bounce-slow">
                  <Crosshair className="w-12 h-12 text-primary" />
                </div>
                <div className="text-center">
                  <p className="text-2xl font-black uppercase tracking-[0.2em] drop-shadow-2xl">
                    Define Stage Area
                  </p>
                  <p className="text-xs font-black uppercase tracking-[0.3em] opacity-40 mt-2">
                    Precision Cropping Engaged
                  </p>
                </div>
              </div>
            )}

            {selection && (
              <div
                className="absolute border-[3px] border-primary bg-primary/10 shadow-[0_0_100px_rgba(176,137,104,0.4)] ring-[9999px] ring-black/80 ring-offset-0"
                style={{
                  left: selection.x,
                  top: selection.y,
                  width: selection.width,
                  height: selection.height
                }}
              >
                <div className="absolute -top-10 left-0 bg-primary px-3 py-1.5 rounded-t-xl text-[10px] font-black text-primary-foreground shadow-xl uppercase tracking-widest">
                  {selection.width} × {selection.height}
                </div>

                {!isDragging.current && (
                  <div className="absolute inset-0 flex items-center justify-center bg-primary/20 backdrop-blur-sm animate-in fade-in">
                    <button
                      onClick={confirmSelection}
                      className="px-6 py-3 bg-primary text-white font-black uppercase tracking-[0.2em] rounded-2xl shadow-2xl hover:scale-110 active:scale-95 transition-all flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-5 h-5" /> Confirm Stage
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />
        <style>{`
        .bg-matte-black { background-color: ${isDarkMode ? '#0a0a0a' : '#f5f5f7'}; }
        .text-foreground { color: ${isDarkMode ? '#ffffff' : '#1d1d1f'}; }
        .animate-bounce-slow { animation: bounce 3s infinite; }
        .drag { -webkit-app-region: drag; }
        .no-drag { -webkit-app-region: no-drag; }
        .perspective-1000 { perspective: 1000px; }
        .preserve-3d { transform-style: preserve-3d; }
      `}</style>
      </div>
    </div>
  )
}

function ArchiveExplorer({ viewMode, captures, load, tagsMap, setTagsMap }: { viewMode: 'carousel' | 'list', captures: any[], load: () => void, tagsMap: any, setTagsMap: any }) {
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    load()
  }, [])

  const navigate = (direction: 'next' | 'prev') => {
    if (direction === 'next') {
      setCurrentIndex((prev) => (prev + 1) % captures.length)
    } else {
      setCurrentIndex((prev) => (prev - 1 + captures.length) % captures.length)
    }
  }

  const handleDelete = async (path: string) => {
    if (confirm('Delete archive?')) {
      await window.api.deleteFile(path)
      load()
    }
  }

  const handleRename = async (path: string) => {
    const oldName = path.split('/').pop() || ''
    const newName = prompt('Rename archive:', oldName)
    if (newName && newName !== oldName) {
      try {
        const dir = path.substring(0, path.lastIndexOf('/'))
        const newPath = `${dir}/${newName}`
        await window.api.renameFile(path, newPath)

        // Migrate tags
        if (tagsMap[path]) {
          const newMap = { ...tagsMap }
          newMap[newPath] = tagsMap[path]
          delete newMap[path]
          setTagsMap(newMap)
          await window.api.tagsUpdate(newMap)
        }

        load()
      } catch (e) {
        console.error(e)
      }
    }
  }

  if (viewMode === 'carousel') {
    return (
      <div className="flex-1 flex items-center justify-center relative perspective-1000">
        {captures.length > 0 ? (
          <>
            <button
              onClick={() => navigate('prev')}
              className="absolute left-0 z-20 p-4 rounded-full bg-black/50 hover:bg-primary text-white transition-all shadow-2xl border border-white/10"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
            <button
              onClick={() => navigate('next')}
              className="absolute right-0 z-20 p-4 rounded-full bg-black/50 hover:bg-primary text-white transition-all shadow-2xl border border-white/10"
            >
              <ChevronRight className="w-8 h-8" />
            </button>

            <div className="relative w-full max-w-3xl aspect-video flex items-center justify-center">
              {captures.map((file, idx) => {
                const isActive = idx === currentIndex
                const isPrev = idx === (currentIndex - 1 + captures.length) % captures.length
                const isNext = idx === (currentIndex + 1) % captures.length
                let transformClass = 'scale-75 opacity-0 z-0 translate-x-0'
                if (isActive) transformClass = 'scale-100 opacity-100 z-10 translate-x-0'
                if (isPrev) transformClass = 'scale-75 opacity-40 z-0 -translate-x-[40%] text-transparent rotate-y-12'
                if (isNext) transformClass = 'scale-75 opacity-40 z-0 translate-x-[40%] text-transparent -rotate-y-12'

                return (
                  <div
                    key={file.path}
                    className={cn(
                      'absolute w-full h-full transition-all duration-500 ease-out preserve-3d bg-black rounded-3xl overflow-hidden border-2 border-border/50 shadow-2xl',
                      transformClass,
                      isActive ? 'ring-4 ring-primary/50' : ''
                    )}
                  >
                    <div className="w-full h-full flex items-center justify-center bg-muted/10 relative">
                      {file.path.match(/\.(mp4|webm|mkv|mov)$/) ? (
                        <video
                          src={`atom://${file.path}`}
                          className="w-full h-full object-cover opacity-60"
                          muted
                          playsInline
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={`atom://${file.path}`}
                          className="w-full h-full object-cover opacity-60"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-8">
                        <h3 className="text-xl font-black text-white truncate">{file.name}</h3>
                        <div className="text-[10px] text-primary font-bold uppercase tracking-widest mb-4 opacity-60">{file.mtime}</div>
                        <div className="flex items-center gap-2">
                          <button onClick={() => window.api.showItemInFolder(file.path.substring(0, file.path.lastIndexOf('/')))} className="px-3 py-1.5 bg-muted/50 rounded-lg text-xs font-bold text-white hover:bg-muted transition-all flex items-center gap-2">
                            <FolderOpen className="w-3.5 h-3.5" /> Explorer
                          </button>
                          <button onClick={() => window.api.showItemInFolder(file.path)} className="px-3 py-1.5 bg-primary rounded-lg text-xs font-bold text-white hover:scale-105 transition-transform flex items-center gap-2">
                            <Video className="w-3.5 h-3.5" /> Play
                          </button>
                          <button onClick={() => handleRename(file.path)} className="p-1.5 bg-muted/50 text-white rounded-lg hover:bg-primary transition-all">
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleDelete(file.path)} className="p-1.5 bg-red-500/20 text-red-500 rounded-lg hover:bg-red-500 hover:text-white transition-all">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <div className="text-center">
            <div className="w-20 h-20 bg-muted/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-border/30">
              <Camera className="w-10 h-10 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-black uppercase tracking-widest text-muted-foreground">No Archives Found</h3>
            <p className="text-[10px] text-muted-foreground/60 mt-1">Start a broadcast to populate your library</p>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col gap-2 overflow-auto custom-scrollbar pr-2">
      <div className="p-4 mb-4 bg-primary/5 border border-primary/20 rounded-2xl flex items-center justify-between">
        <div className="text-xs font-black uppercase tracking-widest text-primary">Archive Library</div>
        <div className="text-[10px] text-muted-foreground font-bold">{captures.length} Total Recorders</div>
      </div>
      {captures.map((file) => (
        <div
          key={file.path}
          className="flex items-center justify-between px-6 py-4 bg-muted/10 hover:bg-primary/5 rounded-2xl border border-border/20 group transition-all"
        >
          <div className="flex-1 min-w-0">
            <h4 className="font-bold text-sm text-foreground truncate group-hover:text-primary transition-colors">
              {file.name}
            </h4>
            <p className="text-[9px] text-muted-foreground font-bold uppercase tracking-widest mt-0.5">{file.mtime}</p>
          </div>
          <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => handleRename(file.path)}
              className="p-2 hover:bg-primary/20 hover:text-primary rounded-xl transition-all"
              title="Rename"
            >
              <Edit className="w-4 h-4" />
            </button>
            <button
              onClick={() => window.api.showItemInFolder(file.path)}
              className="p-2 hover:bg-primary/20 hover:text-primary rounded-xl transition-all"
              title="Locate in Folder"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleDelete(file.path)}
              className="p-2 hover:bg-red-500/20 hover:text-red-500 rounded-xl transition-all"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      ))}
      {captures.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center opacity-30 select-none py-20 uppercase font-black tracking-[0.2em] text-[10px]">
          Empty Archive Stage
        </div>
      )}
    </div>
  )
}

export default Lens
