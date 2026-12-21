import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Search,
  Clock,
  FileText,
  Film,
  CheckCircle2,
  Settings,
  ChevronLeft,
  Loader2,
  Pin,
  PinOff,
  Sun,
  Moon,
  FolderOpen,
  Trash2,
  Upload,
  Video,
  ImageIcon,
  Book,
  Edit,
  PanelLeft,
  PanelRight,
  Camera,
  Box
} from 'lucide-react'
import { cn } from '../lib/utils'
import { buildRenamePath, nameWithoutExtension } from '../lib/rename'
import { clampTimerMinutes } from '../lib/timer'
import {
  loadWorkspaceAssets,
  openWorkspaceAsset,
  type WorkspaceAsset
} from '../lib/workspaceAssets'
import {
  escapeMarkdownCell,
  formatLocalDate,
  formatLocalTime,
  splitMarkdownTableRow,
  unescapeMarkdownCell
} from '../../../shared/pomodoro'
import { applyThemeClass, readStoredThemeIsDark, subscribeThemeSync } from '../lib/theme'
import WindowControls from './WindowControls'

function Flow(): React.JSX.Element {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [query, setQuery] = useState('')
  const [timer, setTimer] = useState(25 * 60)
  const [isTimerRunning, setIsTimerRunning] = useState(false)
  const [timerSetup, setTimerSetup] = useState({
    show: false,
    task: 'Focus Task',
    tags: '',
    duration: 25
  })
  const [startTime, setStartTime] = useState<number | null>(null)
  const [reviewMode, setReviewMode] = useState<{
    show: boolean
    task: string
    tags: string
    duration: number
  }>({
    show: false,
    task: '',
    tags: '',
    duration: 0
  })
  const [habitNotes, setHabitNotes] = useState('')

  // Settings & History State
  const [showSettings, setShowSettings] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [history, setHistory] = useState<{ day: string; sessions: any[] }[]>([])
  const [pomodoroSettings, setPomodoroSettings] = useState({
    dailyTime: '22:00',
    weeklyTime: '20:00',
    weeklyDay: 0,
    focusGoal: 120
  })
  const [aiSettings, setAiSettings] = useState<{
    vlm: { url: string; modelName: string; ocrPrompt: string; hasKey: boolean; keyHint: string }
    text: { url: string; modelName: string; hasKey: boolean; keyHint: string }
    asr: { enginePath: string; modelPath: string; language: string }
  }>({
    vlm: { url: '', modelName: '', ocrPrompt: '', hasKey: false, keyHint: '' },
    text: { url: '', modelName: '', hasKey: false, keyHint: '' },
    asr: { enginePath: '', modelPath: '', language: '' }
  })
  // Key inputs are write-only drafts: the plaintext key never round-trips
  // through the renderer, so drafts start empty and only non-empty values save.
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({})
  const [activeTab, setActiveTab] = useState<'pomodoro' | 'ai' | 'storage' | 'lens'>('pomodoro')
  const [modelDetect, setModelDetect] = useState<
    Record<'vlm' | 'text', { loading?: boolean; models?: string[]; error?: string }>
  >({ vlm: {}, text: {} })
  const [lensAudioSource, setLensAudioSource] = useState<'mic' | 'system' | 'mixed' | 'none'>(
    () => (localStorage.getItem('omni-lens-audio') as any) || 'mic'
  )
  const [appRoot, setAppRoot] = useState('')
  const [isDarkMode, setIsDarkMode] = useState(readStoredThemeIsDark)
  const [isTopmost, setIsTopmost] = useState(false)
  const [tagsMap, setTagsMap] = useState<Record<string, string[]>>({})
  // Inline rename (window.prompt is unsupported in Electron renderers).
  const [renaming, setRenaming] = useState<{ path: string; newName: string } | null>(null)
  const renameSubmittingRef = useRef(false)

  const aiSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingAiPayloadRef = useRef<Record<string, any> | null>(null)

  const loadSettings = useCallback(async () => {
    const pSettings = await window.api.pomodoroGetSettings()
    if (pSettings) setPomodoroSettings({ ...pSettings, focusGoal: pSettings.focusGoal ?? 120 })
    const aSettings = await window.api.aiGetSettings()
    if (aSettings) setAiSettings(aSettings)
    const top = await window.api.windowIsTopmost()
    setIsTopmost(top)
    const root = await window.api.appGetRoot()
    setAppRoot(root)
  }, [])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  useEffect(() => {
    return () => {
      if (aiSaveTimerRef.current) {
        clearTimeout(aiSaveTimerRef.current)
        if (pendingAiPayloadRef.current) {
          void window.api.aiUpdateSettings(pendingAiPayloadRef.current)
          pendingAiPayloadRef.current = null
        }
      }
    }
  }, [])

  useEffect(() => {
    applyThemeClass(isDarkMode)
    localStorage.setItem('omni-theme', isDarkMode ? 'dark' : 'light')
  }, [isDarkMode])

  useEffect(() => subscribeThemeSync(setIsDarkMode), [])

  const [allFiles, setAllFiles] = useState<WorkspaceAsset[]>([])

  const fetchAllFiles = useCallback(async () => {
    try {
      const [files, tags] = await Promise.all([loadWorkspaceAssets(), window.api.tagsGet()])
      setAllFiles(files)
      setTagsMap(tags)
    } catch (e) {
      console.error('Failed to load files', e)
    }
  }, [])

  useEffect(() => {
    fetchAllFiles()
  }, [fetchAllFiles])

  // Notes created/renamed in OTHER windows (Editor/Vault) must show up here:
  // refresh the file list whenever the Flow window regains focus.
  useEffect(() => {
    const onFocus = () => {
      void fetchAllFiles()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [fetchAllFiles])

  const search = query.trim().toLowerCase()
  const searchResults = search
    ? allFiles
        .filter(
          (file) =>
            file.name.toLowerCase().includes(search) ||
            tagsMap[file.path]?.some((tag) => tag.toLowerCase().includes(search))
        )
        .slice(0, 10)
    : []

  const saveSettings = async (updates: Partial<typeof pomodoroSettings>) => {
    const newSettings = { ...pomodoroSettings, ...updates }
    setPomodoroSettings(newSettings)
    await window.api.pomodoroUpdateSettings(newSettings)
  }

  const flushAiSettingsSave = useCallback(async () => {
    if (aiSaveTimerRef.current) {
      clearTimeout(aiSaveTimerRef.current)
      aiSaveTimerRef.current = null
    }
    const payload = pendingAiPayloadRef.current
    if (!payload) return
    pendingAiPayloadRef.current = null
    await window.api.aiUpdateSettings(payload)
    // Refresh key status in case changing endpoint URL changed the bound origin
    const fresh = await window.api.aiGetSettings()
    if (fresh) {
      setAiSettings((st) => ({
        ...st,
        vlm: { ...st.vlm, hasKey: fresh.vlm.hasKey, keyHint: fresh.vlm.keyHint },
        text: { ...st.text, hasKey: fresh.text.hasKey, keyHint: fresh.text.keyHint }
      }))
    }
  }, [])

  const saveAiSettings = async (
    section: keyof typeof aiSettings,
    updates: any,
    immediate = false
  ) => {
    const newSettings = {
      ...aiSettings,
      [section]: { ...(aiSettings[section] as any), ...updates }
    }
    setAiSettings(newSettings)
    // Secrets and derived display fields are write-only / main-owned; never
    // echo them back. A stale apiKey lingering in state once resurrected a
    // key the user had just cleared.
    const payload = JSON.parse(JSON.stringify(newSettings))
    for (const s of ['vlm', 'text'] as const) {
      if (payload[s]) {
        delete payload[s].apiKey
        delete payload[s].hasKey
        delete payload[s].keyHint
      }
    }
    pendingAiPayloadRef.current = payload
    if (immediate) {
      await flushAiSettingsSave()
      return
    }
    if (aiSaveTimerRef.current) clearTimeout(aiSaveTimerRef.current)
    aiSaveTimerRef.current = setTimeout(() => {
      void flushAiSettingsSave()
    }, 300)
  }

  // Persist the write-only API key on blur (not per keystroke), then refresh
  // just the saved-state flags so the "Saved ****" hint + Clear button appear
  // immediately without clobbering other in-progress edits.
  const saveApiKey = async (section: 'vlm' | 'text') => {
    const key = keyDrafts[section]
    if (!key) return
    await flushAiSettingsSave()
    await window.api.aiUpdateSettings({ [section]: { apiKey: key } })
    const fresh = await window.api.aiGetSettings()
    if (fresh) {
      setAiSettings(
        (st) =>
          ({
            ...st,
            [section]: {
              ...st[section],
              hasKey: fresh[section].hasKey,
              keyHint: fresh[section].keyHint
            }
          }) as typeof st
      )
    }
    setKeyDrafts((d) => ({ ...d, [section]: '' }))
  }

  const detectModels = async (section: 'vlm' | 'text') => {
    setModelDetect((s) => ({ ...s, [section]: { loading: true } }))
    try {
      await flushAiSettingsSave()
      const models = await window.api.aiListModels(section)
      setModelDetect((s) => ({ ...s, [section]: { models } }))
    } catch (e: any) {
      setModelDetect((s) => ({ ...s, [section]: { error: e.message } }))
    }
  }

  const renderModelDetect = (section: 'vlm' | 'text') => {
    const state = modelDetect[section]
    const currentModel = (aiSettings[section] as { modelName?: string })?.modelName
    return (
      <div className="space-y-2">
        <button
          onClick={() => detectModels(section)}
          disabled={state.loading}
          className="w-full py-1.5 text-[10px] font-bold uppercase tracking-wider rounded border border-border/40 text-muted-foreground hover:text-foreground hover:border-primary/50 transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
          title="List models from this OpenAI-compatible endpoint"
        >
          {state.loading && <Loader2 className="w-3 h-3 animate-spin" />}
          {state.loading ? 'Detecting…' : 'Detect Models'}
        </button>
        {state.error && (
          <p className="text-[10px] text-red-500 break-all leading-relaxed">{state.error}</p>
        )}
        {state.models && state.models.length > 0 && (
          <div className="max-h-32 overflow-y-auto custom-scrollbar border border-border/40 rounded-lg divide-y divide-border/30">
            {state.models.map((m) => (
              <button
                key={m}
                onClick={() => void saveAiSettings(section, { modelName: m }, true)}
                className={cn(
                  'w-full text-left px-2 py-1.5 text-[10px] font-mono truncate transition-colors',
                  currentModel === m
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
                title={m}
              >
                {m}
              </button>
            ))}
          </div>
        )}
        {state.models && state.models.length === 0 && (
          <p className="text-[10px] text-muted-foreground">No models returned.</p>
        )}
      </div>
    )
  }

  const finishSession = async () => {
    setIsTimerRunning(false)
    if (startTime) {
      const endTime = Date.now()
      const duration = Math.round((endTime - startTime) / 60000)
      const currentTask = timerSetup.task
      const currentTags = timerSetup.tags
      await logFocusSession(startTime, endTime, currentTask, currentTags)
      await loadHistory()
      setReviewMode({ show: true, task: currentTask, tags: currentTags, duration })
      setStartTime(null)
    }
  }

  const loadHistory = useCallback(async () => {
    try {
      const content = (await window.api.readNote('Logs/Pomodoro.md', true)) ?? ''
      const lines = content.split('\n')
      const parsed: { day: string; sessions: any[] }[] = []
      let currentDay: any = null
      for (const line of lines) {
        if (line.startsWith('## ')) {
          currentDay = { day: line.replace('## ', '').trim(), sessions: [] }
          parsed.push(currentDay)
        } else if (line.startsWith('| ') && !line.includes('| Start |') && !line.includes(':---')) {
          const parts = splitMarkdownTableRow(line)
          if (parts.length >= 7) {
            // New format with Tags
            currentDay?.sessions.push({
              start: parts[1],
              end: parts[2],
              task: unescapeMarkdownCell(parts[3]),
              tags: unescapeMarkdownCell(parts[4]),
              duration: parts[5],
              review: unescapeMarkdownCell(parts[6])
            })
          } else if (parts.length >= 6) {
            // Old format without Tags
            currentDay?.sessions.push({
              start: parts[1],
              end: parts[2],
              task: unescapeMarkdownCell(parts[3]),
              tags: '',
              duration: parts[4],
              review: unescapeMarkdownCell(parts[5])
            })
          }
        }
      }
      setHistory(parsed.reverse())
    } catch (e) {
      console.error('Failed to load Pomodoro history', e)
    }
  }, [])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  const stats = React.useMemo(() => {
    const today = formatLocalDate(new Date())
    const todayHistory = history.find((h) => h.day === today)
    const minutes = todayHistory
      ? todayHistory.sessions.reduce((acc, s) => {
          const n = parseInt(String(s.duration).replace('m', ''), 10)
          return acc + (Number.isFinite(n) ? n : 0)
        }, 0)
      : 0
    const goal = pomodoroSettings.focusGoal > 0 ? pomodoroSettings.focusGoal : 120
    const efficiency = Math.min(Math.round((minutes / goal) * 100), 100)
    return { minutes, efficiency }
  }, [history, pomodoroSettings.focusGoal])

  useEffect(() => {
    let interval: NodeJS.Timeout
    if (isTimerRunning && timer > 0) {
      interval = setInterval(() => setTimer((t) => t - 1), 1000)
    } else if (isTimerRunning && timer === 0) {
      finishSession()
    }
    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- timer ticks re-run this effect every second, so finishSession's closure is always fresh; adding it would only churn the interval
  }, [isTimerRunning, timer])

  // No redundant effect needed if submitReview/finishSession handle it

  const logFocusSession = async (
    start: number,
    end: number,
    task: string,
    tags: string,
    review?: string
  ) => {
    const startDate = new Date(start)
    const endDate = new Date(end)
    const day = formatLocalDate(startDate)
    const startTimeStr = formatLocalTime(startDate)
    const endTimeStr = formatLocalTime(endDate)
    const duration = Math.round((end - start) / 60000)
    const logPath = 'Logs/Pomodoro.md'
    // readNote(_, true) returns null ONLY on ENOENT and throws on real I/O errors
    // so a transient read error can never overwrite the existing history (#73).
    const existing = await window.api.readNote(logPath, true)
    let content = existing ?? '# Pomodoro Logs\n'
    const safeTask = escapeMarkdownCell(task || 'Focus Task')
    const safeTags = escapeMarkdownCell(tags || '')
    const safeReview = escapeMarkdownCell(review || '-')
    const newEntry = `| ${startTimeStr} | ${endTimeStr} | ${safeTask} | ${safeTags} | ${duration}m | ${safeReview} |`
    const dayHeader = `## ${day}`
    if (!content.includes(dayHeader)) {
      content += `\n${dayHeader}\n| Start | End | Event | Tags | Duration | Habit Review |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n${newEntry}\n`
    } else {
      const lines = content.split('\n')
      const dayLineIndex = lines.findIndex((l) => l.startsWith(dayHeader))
      let insertIndex = lines.length
      for (let i = dayLineIndex + 1; i < lines.length; i++) {
        if (lines[i].startsWith('## ')) {
          insertIndex = i
          break
        }
      }
      lines.splice(insertIndex, 0, newEntry)
      content = lines.join('\n')
    }
    await window.api.writeFile(logPath, content)
  }

  const submitReview = async () => {
    const logPath = 'Logs/Pomodoro.md'
    try {
      const content = await window.api.readNote(logPath, true)
      if (content !== null) {
        const lines = content.split('\n')
        const expectedTask = escapeMarkdownCell(reviewMode.task || 'Focus Task')
        const safeTags = escapeMarkdownCell(reviewMode.tags || '')
        const safeReview = escapeMarkdownCell(habitNotes || 'Completed')
        for (let i = lines.length - 1; i >= 0; i--) {
          if (
            lines[i].startsWith('| ') &&
            lines[i].includes(`| ${expectedTask} |`) &&
            lines[i].includes(`| ${reviewMode.duration}m |`)
          ) {
            const parts = splitMarkdownTableRow(lines[i])
            if (parts.length >= 7) {
              parts[4] = safeTags
              parts[6] = safeReview
              lines[i] = `| ${parts.slice(1, 7).join(' | ')} |`
              break
            } else if (parts.length >= 6) {
              parts[5] = safeReview
              lines[i] = `| ${parts.slice(1, 6).join(' | ')} |`
              break
            }
          }
        }
        await window.api.writeFile(logPath, lines.join('\n'))
        await loadHistory()
      }
    } catch (e) {
      console.error('Failed to update review', e)
    }
    setReviewMode({ show: false, task: '', tags: '', duration: 0 })
    setHabitNotes('')
  }

  const toggleTimer = () => {
    if (isTimerRunning) finishSession()
    else setTimerSetup({ ...timerSetup, show: true })
  }

  const startCustomTimer = () => {
    // Clearing the input yields NaN/0 — never start a NaN timer; clamp to a
    // sane 1..600 minute range with a 25 minute default.
    const minutes = clampTimerMinutes(timerSetup.duration)
    setTimer(minutes * 60)
    setIsTimerRunning(true)
    setStartTime(Date.now())
    setTimerSetup({ ...timerSetup, duration: minutes, show: false })
  }

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  const toggleTopmost = async () => {
    const newState = await window.api.windowToggleTopmost()
    setIsTopmost(newState)
  }

  const openEditor = () => window.api.openEditor()
  const openVault = () => window.api.openVault()

  const handleRename = (path: string) => {
    const fileName = path.split('/').pop() || ''
    setRenaming({ path, newName: nameWithoutExtension(fileName) })
  }

  const submitRename = async () => {
    if (!renaming || renameSubmittingRef.current) return
    const target = renaming
    renameSubmittingRef.current = true
    setRenaming(null)
    try {
      const trimmed = target.newName.trim()
      const oldName = target.path.split('/').pop() || ''
      if (!trimmed || trimmed === nameWithoutExtension(oldName)) return
      const newPath = buildRenamePath(target.path, trimmed)
      await window.api.renameFile(target.path, newPath)
      await fetchAllFiles()
    } catch (e: any) {
      alert(`Rename failed: ${e?.message || e}`)
    } finally {
      renameSubmittingRef.current = false
    }
  }

  const handleDelete = async (path: string) => {
    if (confirm('Are you sure you want to delete this file?')) {
      try {
        await window.api.deleteFile(path)
        await fetchAllFiles()
      } catch (error) {
        alert(`Delete failed: ${error instanceof Error ? error.message : error}`)
      }
    }
  }

  return (
    <div className="h-screen w-full flex items-center justify-center cursor-default select-none transition-colors duration-500 bg-background text-foreground overflow-hidden relative">
      <div className="w-full h-full bg-card overflow-hidden flex font-sans relative">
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
                <Settings className="w-6 h-6" />
              </div>
              <div>
                <span className="text-sm font-black uppercase tracking-[0.2em] text-foreground/80">
                  Navigator
                </span>
                <div className="text-[10px] text-muted-foreground font-bold">Omni Core</div>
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
            </div>
          </div>

          {/* Quick Access in Sidebar */}
          <div className="p-4 space-y-2 no-drag flex-1 min-h-0 overflow-auto custom-scrollbar">
            <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-4 px-2">
              Core Systems
            </div>
            <button
              onClick={() => {
                setShowHistory(!showHistory)
                setShowSettings(false)
              }}
              className={cn(
                'w-full flex items-center gap-3 px-4 py-3 rounded-2xl transition-all active:scale-[0.98]',
                showHistory
                  ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              )}
            >
              <Clock className="w-4 h-4" />
              <span className="text-sm font-bold uppercase tracking-wider">Focus history</span>
            </button>
            <button
              onClick={openEditor}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-all active:scale-[0.98]"
            >
              <FileText className="w-4 h-4" />
              <span className="text-sm font-bold uppercase tracking-wider">Open Editor</span>
            </button>
            <button
              onClick={openVault}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-all active:scale-[0.98]"
            >
              <Box className="w-4 h-4" />
              <span className="text-sm font-bold uppercase tracking-wider">Open Vault</span>
            </button>
            <button
              onClick={() => window.api.openLens()}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-all active:scale-[0.98]"
            >
              <Camera className="w-4 h-4" />
              <span className="text-sm font-bold uppercase tracking-wider">Open Lens</span>
            </button>

            <div className="h-px bg-border/20 my-4 mx-2" />

            <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2 px-2">
              Recent Activity
            </div>
            {[...allFiles]
              .sort((a, b) => (b.birthtimeMs || 0) - (a.birthtimeMs || 0))
              .slice(0, 5)
              .map((file) => (
                <button
                  key={file.path}
                  onClick={() => openWorkspaceAsset(file)}
                  className="w-full flex items-center gap-2 p-2 hover:bg-muted/30 rounded-xl transition-all group cursor-pointer text-left"
                  title={`Open ${file.name}`}
                >
                  <div className="w-6 h-6 rounded bg-muted flex items-center justify-center text-muted-foreground">
                    {file.type === 'note' ? (
                      <FileText className="w-3 h-3" />
                    ) : file.type === 'video' ? (
                      <Film className="w-3 h-3" />
                    ) : file.type === 'book' ? (
                      <Book className="w-3 h-3" />
                    ) : (
                      <ImageIcon className="w-3 h-3" />
                    )}
                  </div>
                  <span className="text-[10px] font-bold truncate flex-1">{file.name}</span>
                </button>
              ))}
          </div>

          {/* Sidebar Footer */}
          <div className="p-4 border-t border-border/30 no-drag">
            <button
              onClick={() => {
                setShowSettings(!showSettings)
                setShowHistory(false)
              }}
              className={cn(
                'w-full flex items-center justify-between px-4 py-2 rounded-xl transition-all text-[10px] font-bold uppercase tracking-widest mb-2',
                showSettings
                  ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                  : 'bg-muted/30 text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              )}
              title="System Settings"
            >
              <span>System Settings</span>
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="w-full flex items-center justify-between px-4 py-2 bg-muted/30 hover:bg-muted/50 rounded-xl transition-all text-[10px] font-bold uppercase tracking-widest"
            >
              <span>Theme Mode</span>
              {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Main Stage */}
        <div className="flex-1 flex flex-col min-w-0 bg-background overflow-hidden relative">
          {/* Top System Bar */}
          <div className="min-h-[3rem] border-b border-border/10 flex flex-wrap items-center justify-between px-8 py-2 bg-muted/30 drag shrink-0 gap-y-2">
            <div className="flex items-center gap-3">
              <div className="relative">
                <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                <div className="absolute inset-0 w-2 h-2 rounded-full bg-primary animate-ping opacity-20" />
              </div>
              <span className="text-[9px] font-black uppercase tracking-[0.5em] text-muted-foreground/60 select-none">
                Omni Core Hub
              </span>
            </div>

            <div className="flex items-center gap-1 no-drag">
              <button
                onClick={toggleTopmost}
                className={cn(
                  'p-1.5 rounded-lg border border-border/20 transition-all hover:bg-muted shadow-sm',
                  isTopmost ? 'text-primary bg-primary/10 border-primary' : 'text-muted-foreground'
                )}
                title={isTopmost ? 'Unpin Window' : 'Pin to Top'}
              >
                {isTopmost ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              </button>
              <WindowControls compact closeTitle="Close Omni" />
            </div>
          </div>

          {/* Search / Command Bar */}
          <div className="flex items-center px-4 sm:px-8 py-4 sm:py-6 border-b border-border/30 drag shrink-0 bg-card gap-2 sm:gap-4">
            {/* Import Button */}
            <button
              onClick={async () => {
                const res = await window.api.importFile('Library')
                if (res && res.imported > 0) await fetchAllFiles()
              }}
              className="p-2 bg-primary/10 text-primary rounded-xl hover:bg-primary hover:text-white transition-all no-drag active:scale-95 shrink-0"
              title="Import to Vault"
            >
              <Upload className="w-5 h-5" />
            </button>

            <div title="Omni Search Engaged" className="shrink-0">
              <Search className="w-6 h-6 text-primary mr-1 sm:mr-4 opacity-80" />
            </div>
            <input
              autoFocus
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-lg sm:text-2xl font-light tracking-tighter placeholder-muted-foreground/20 transition-all focus:placeholder-transparent no-drag"
              placeholder="Command Omni..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          {/* Search Results */}
          {searchResults.length > 0 && (
            <div className="mx-6 mt-4 p-4 rounded-3xl bg-card border border-border/50 shadow-2xl animate-in fade-in slide-in-from-top-2 max-h-[300px] overflow-auto custom-scrollbar relative z-30 no-drag">
              <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3 px-2 flex justify-between">
                <span>Global Search Protocol</span>
                <span>{searchResults.length} Results</span>
              </div>
              <div className="space-y-2">
                {searchResults.map((result) => (
                  <div
                    key={result.path}
                    className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-muted/50 transition-all text-left group border border-transparent hover:border-border/30 pr-2"
                  >
                    {renaming?.path === result.path ? (
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                          <Edit className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <input
                            autoFocus
                            className="w-full bg-background border border-primary/50 rounded-lg px-2 py-1 text-sm font-bold outline-none"
                            value={renaming.newName}
                            onChange={(e) => setRenaming({ ...renaming, newName: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') submitRename()
                              if (e.key === 'Escape') setRenaming(null)
                            }}
                            onBlur={submitRename}
                          />
                          <div className="text-[10px] text-muted-foreground truncate opacity-50 mt-0.5">
                            {result.path} · Enter to save, Esc to cancel
                          </div>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => openWorkspaceAsset(result)}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                          {result.type === 'note' ? (
                            <FileText className="w-4 h-4" />
                          ) : result.type === 'video' ? (
                            <Video className="w-4 h-4" />
                          ) : result.type === 'book' ? (
                            <Book className="w-4 h-4" />
                          ) : (
                            <ImageIcon className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 text-left">
                          <div className="font-bold text-sm truncate">{result.name}</div>
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {(tagsMap[result.path] || []).map((t) => (
                              <span
                                key={t}
                                className="text-[8px] px-1 py-px bg-primary/10 text-primary rounded uppercase font-bold tracking-wider"
                              >
                                {t}
                              </span>
                            ))}
                            <div className="text-[10px] text-muted-foreground truncate opacity-50">
                              {result.path}
                            </div>
                          </div>
                        </div>
                      </button>
                    )}
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleRename(result.path)}
                        className="p-1.5 hover:bg-background hover:text-foreground rounded-lg text-muted-foreground transition-colors"
                        title="Rename"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => window.api.showItemInFolder(result.path)}
                        className="p-1.5 hover:bg-background hover:text-foreground rounded-lg text-muted-foreground transition-colors"
                        title="Show in Folder"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(result.path)}
                        className="p-1.5 hover:bg-red-500/10 hover:text-red-500 rounded-lg text-muted-foreground transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Panels Container */}
          <div className="flex-1 overflow-hidden flex flex-col no-drag">
            {/* History Panel */}
            {showHistory && (
              <div className="p-6 bg-card/50 border-b border-border animate-in slide-in-from-right-4 duration-300 max-h-[400px] overflow-auto custom-scrollbar">
                <div className="flex items-center gap-2 mb-6 bg-card/50 backdrop-blur sticky top-0 z-10 py-1">
                  <button
                    onClick={() => setShowHistory(false)}
                    className="p-1 hover:bg-muted rounded text-muted-foreground transition-colors"
                    title="Back to Hub"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-primary">
                    Focus History
                  </h3>
                </div>
                {history.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground text-sm italic">
                    No sessions recorded yet.
                  </div>
                ) : (
                  <div className="space-y-8">
                    {history.map((dayBlock) => (
                      <div key={dayBlock.day} className="space-y-3">
                        <div className="text-[10px] font-black text-muted-foreground uppercase tracking-[0.2em] border-b border-border pb-1">
                          {dayBlock.day}
                        </div>
                        <div className="space-y-2">
                          {dayBlock.sessions.map((s, i) => (
                            <div
                              key={i}
                              className="flex items-center justify-between text-xs p-2 rounded bg-muted/30 border border-border/50 group hover:border-primary/30 transition-colors"
                              title={`Task: ${s.task}`}
                            >
                              <div className="flex-1 min-w-0 pr-4">
                                <div className="flex items-center gap-2 mb-0.5">
                                  <span className="font-bold text-foreground truncate">
                                    {s.task}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground shrink-0">
                                    {s.start} - {s.end}
                                  </span>
                                </div>
                                <div className="text-[10px] text-muted-foreground truncate italic">
                                  {s.review !== '-' ? s.review : 'No review notes'}
                                </div>
                              </div>
                              <div className="text-[10px] font-mono text-primary bg-primary/10 px-1.5 py-0.5 rounded shrink-0">
                                {s.duration}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Settings Panel */}
            {showSettings && (
              <div className="p-6 bg-card/50 border-b border-border animate-in slide-in-from-right-4 duration-300 max-h-[450px] overflow-auto custom-scrollbar">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-8 border-b border-border pb-2">
                  <button
                    onClick={() => setShowSettings(false)}
                    className="p-1 hover:bg-muted rounded text-muted-foreground transition-colors"
                    title="Back to Hub"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setActiveTab('pomodoro')}
                    className={cn(
                      'text-xs font-bold uppercase tracking-wider pb-2 transition-all',
                      activeTab === 'pomodoro'
                        ? 'text-primary border-b-2 border-primary'
                        : 'text-muted-foreground'
                    )}
                    title="Focus Timing Settings"
                  >
                    Pomodoro
                  </button>
                  <button
                    onClick={() => setActiveTab('ai')}
                    className={cn(
                      'text-xs font-bold uppercase tracking-wider pb-2 transition-all',
                      activeTab === 'ai'
                        ? 'text-primary border-b-2 border-primary'
                        : 'text-muted-foreground'
                    )}
                    title="Intelligence Engine Settings"
                  >
                    AI Models
                  </button>
                  <button
                    onClick={() => setActiveTab('storage')}
                    className={cn(
                      'text-xs font-bold uppercase tracking-wider pb-2 transition-all',
                      activeTab === 'storage'
                        ? 'text-primary border-b-2 border-primary'
                        : 'text-muted-foreground'
                    )}
                    title="Storage Location Settings"
                  >
                    Storage
                  </button>
                  <button
                    onClick={() => setActiveTab('lens')}
                    className={cn(
                      'text-xs font-bold uppercase tracking-wider pb-2 transition-all',
                      activeTab === 'lens'
                        ? 'text-primary border-b-2 border-primary'
                        : 'text-muted-foreground'
                    )}
                    title="Lens Recording Settings"
                  >
                    Lens
                  </button>
                </div>
                {activeTab === 'pomodoro' ? (
                  <div className="grid grid-cols-2 gap-8 animate-in fade-in">
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Daily Summary Time
                      </label>
                      <input
                        type="time"
                        title="Select time for daily focus report"
                        className="bg-input border border-border rounded px-3 py-2 text-sm w-full outline-none focus:border-primary/50"
                        value={pomodoroSettings.dailyTime}
                        onChange={(e) => saveSettings({ dailyTime: e.target.value })}
                      />
                      <p className="text-[10px] text-muted-foreground leading-relaxed">
                        System will prepare your daily intelligence summary at this time.
                      </p>
                    </div>
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Daily Focus Goal (Minutes)
                      </label>
                      <input
                        type="number"
                        title="Set your daily focus target in minutes"
                        className="bg-input border border-border rounded px-3 py-2 text-sm w-full outline-none focus:border-primary/50"
                        value={pomodoroSettings.focusGoal || 120}
                        onChange={(e) => saveSettings({ focusGoal: parseInt(e.target.value) || 0 })}
                      />
                    </div>
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Weekly Review Time
                      </label>
                      <input
                        type="time"
                        title="Select time for the weekly focus review"
                        className="bg-input border border-border rounded px-3 py-2 text-sm w-full outline-none focus:border-primary/50"
                        value={pomodoroSettings.weeklyTime}
                        onChange={(e) => saveSettings({ weeklyTime: e.target.value })}
                      />
                    </div>
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Weekly Review Day
                      </label>
                      <select
                        title="Day of week for the weekly review notification"
                        className="bg-input border border-border rounded px-3 py-2 text-sm w-full outline-none focus:border-primary/50"
                        value={pomodoroSettings.weeklyDay}
                        onChange={(e) => saveSettings({ weeklyDay: parseInt(e.target.value, 10) })}
                      >
                        {[
                          'Sunday',
                          'Monday',
                          'Tuesday',
                          'Wednesday',
                          'Thursday',
                          'Friday',
                          'Saturday'
                        ].map((d, i) => (
                          <option key={d} value={i}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : activeTab === 'storage' ? (
                  <div className="space-y-6 animate-in fade-in">
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Data Location
                      </label>
                      <div className="bg-input border border-border rounded px-3 py-2 text-sm w-full break-all font-mono text-muted-foreground">
                        {appRoot || 'Loading...'}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        This is where your MyDigitalLife library and notes are stored.
                      </p>
                      <button
                        onClick={async () => {
                          const picked = await window.api.appPickRoot()
                          if (!picked) return
                          try {
                            await flushAiSettingsSave()
                            const applied = await window.api.appSetRoot(picked)
                            setAppRoot(applied)
                            setModelDetect({ vlm: {}, text: {} })
                            setKeyDrafts({})
                            await Promise.all([fetchAllFiles(), loadSettings(), loadHistory()])
                          } catch (e: any) {
                            alert(`Could not switch data directory: ${e?.message || e}`)
                          }
                        }}
                        className="px-3 py-1.5 bg-primary text-primary-foreground text-xs font-bold rounded hover:bg-primary/90 transition-colors"
                      >
                        Change Location
                      </button>
                      <p className="text-[10px] text-muted-foreground">
                        The change is saved to AppConfig.json and applies immediately and after
                        restart. Existing files are not moved automatically — copy them over if you
                        want to keep them.
                      </p>
                    </div>
                  </div>
                ) : activeTab === 'lens' ? (
                  <div className="space-y-6 animate-in fade-in">
                    <div className="space-y-4">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase block mb-1">
                        Screen Recording Audio Source
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {(['mic', 'system', 'mixed', 'none'] as const).map((mode) => {
                          // System-audio loopback only exists on Windows out of
                          // the box; macOS/Linux need a virtual device. Don't
                          // offer options that silently record the mic instead.
                          const systemUnsupported =
                            (mode === 'system' || mode === 'mixed') &&
                            window.api.platform !== 'win32'
                          return (
                            <button
                              key={mode}
                              disabled={systemUnsupported}
                              onClick={() => {
                                setLensAudioSource(mode)
                                localStorage.setItem('omni-lens-audio', mode)
                              }}
                              title={
                                systemUnsupported
                                  ? 'Not supported on this platform without a loopback device (e.g. BlackHole on macOS)'
                                  : `Record ${mode} audio`
                              }
                              className={cn(
                                'px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all',
                                systemUnsupported && 'opacity-30 cursor-not-allowed',
                                lensAudioSource === mode
                                  ? 'bg-primary text-primary-foreground border-primary'
                                  : 'bg-muted/30 border-border/50 hover:border-primary/50 text-muted-foreground'
                              )}
                            >
                              {mode}
                            </button>
                          )
                        })}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        Select which audio source should be captured during Lens screen recordings.
                        {window.api.platform !== 'win32' && (
                          <>
                            {' '}
                            System/mixed are disabled here: macOS/Linux cannot capture system audio
                            without a loopback device (e.g. BlackHole) — install one and pick it as
                            the microphone input.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6 animate-in fade-in">
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">
                          VLM (OCR/Vision)
                        </label>
                        <input
                          placeholder="Endpoint URL (OpenAI-compatible)"
                          title="OpenAI-compatible base URL, e.g. https://api.openai.com/v1"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={aiSettings.vlm.url}
                          onChange={(e) => void saveAiSettings('vlm', { url: e.target.value })}
                          onBlur={() => void flushAiSettingsSave()}
                        />
                        <input
                          placeholder={
                            aiSettings.vlm.hasKey
                              ? `Saved ${aiSettings.vlm.keyHint} — type to replace`
                              : 'API Key'
                          }
                          title="AI Authorization Key (stored encrypted, write-only)"
                          type="password"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={keyDrafts['vlm'] ?? ''}
                          onChange={(e) => setKeyDrafts((d) => ({ ...d, vlm: e.target.value }))}
                          onBlur={() => saveApiKey('vlm')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                          }}
                        />
                        {aiSettings.vlm.hasKey && (
                          <button
                            onClick={async () => {
                              await window.api.aiClearKey('vlm')
                              setAiSettings((st) => ({
                                ...st,
                                vlm: { ...st.vlm, hasKey: false, keyHint: '' }
                              }))
                              setKeyDrafts((d) => ({ ...d, vlm: '' }))
                            }}
                            className="text-[10px] font-bold uppercase tracking-wider text-red-500/70 hover:text-red-500 transition-colors text-left"
                            title="Remove the stored API key"
                          >
                            Clear saved key
                          </button>
                        )}
                        <input
                          placeholder="Model Name (e.g. gpt-4o)"
                          title="Vision Model Identifier"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={aiSettings.vlm.modelName}
                          onChange={(e) => saveAiSettings('vlm', { modelName: e.target.value })}
                        />
                        {renderModelDetect('vlm')}
                        <textarea
                          placeholder="OCR prompt (leave empty for default)"
                          title="Custom OCR prompt sent to the vision model"
                          rows={2}
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50 resize-none"
                          value={aiSettings.vlm.ocrPrompt}
                          onChange={(e) => saveAiSettings('vlm', { ocrPrompt: e.target.value })}
                        />
                      </div>
                      <div className="space-y-3">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase">
                          General Intelligence
                        </label>
                        <input
                          placeholder="Endpoint URL (OpenAI-compatible)"
                          title="OpenAI-compatible base URL, e.g. https://api.openai.com/v1"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={aiSettings.text.url}
                          onChange={(e) => void saveAiSettings('text', { url: e.target.value })}
                          onBlur={() => void flushAiSettingsSave()}
                        />
                        <input
                          placeholder={
                            aiSettings.text.hasKey
                              ? `Saved ${aiSettings.text.keyHint} — type to replace`
                              : 'API Key'
                          }
                          title="General Chat Key (stored encrypted, write-only)"
                          type="password"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={keyDrafts['text'] ?? ''}
                          onChange={(e) => setKeyDrafts((d) => ({ ...d, text: e.target.value }))}
                          onBlur={() => saveApiKey('text')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                          }}
                        />
                        {aiSettings.text.hasKey && (
                          <button
                            onClick={async () => {
                              await window.api.aiClearKey('text')
                              setAiSettings((st) => ({
                                ...st,
                                text: { ...st.text, hasKey: false, keyHint: '' }
                              }))
                              setKeyDrafts((d) => ({ ...d, text: '' }))
                            }}
                            className="text-[10px] font-bold uppercase tracking-wider text-red-500/70 hover:text-red-500 transition-colors text-left"
                            title="Remove the stored API key"
                          >
                            Clear saved key
                          </button>
                        )}
                        <input
                          placeholder="Model Name"
                          title="Text Model Identifier"
                          className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                          value={aiSettings.text.modelName}
                          onChange={(e) => saveAiSettings('text', { modelName: e.target.value })}
                        />
                        {renderModelDetect('text')}
                      </div>
                    </div>
                    <div className="pt-4 border-t border-border">
                      <label className="text-[10px] font-bold text-muted-foreground uppercase">
                        ASR (whisper.cpp)
                      </label>
                      <div className="flex items-center gap-2 mb-2">
                        <input
                          readOnly
                          placeholder="Engine path (pick whisper.cpp executable)"
                          title="Whisper engine executable (stored locally outside the vault)"
                          className="flex-1 min-w-0 bg-input border border-border rounded px-3 py-2 text-xs outline-none text-muted-foreground font-mono"
                          value={aiSettings.asr.enginePath}
                        />
                        <button
                          onClick={async () => {
                            const picked = await window.api.aiPickAsrPath('engine')
                            if (picked) {
                              setAiSettings((st) => ({
                                ...st,
                                asr: { ...st.asr, enginePath: picked }
                              }))
                            }
                          }}
                          className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider rounded border border-border/50 hover:border-primary/50 hover:text-primary transition-colors shrink-0"
                        >
                          Browse
                        </button>
                        {aiSettings.asr.enginePath && (
                          <button
                            onClick={() => void saveAiSettings('asr', { enginePath: '' }, true)}
                            className="px-2 py-2 text-[10px] font-bold uppercase tracking-wider text-red-500/70 hover:text-red-500 transition-colors shrink-0"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mb-2">
                        <input
                          readOnly
                          placeholder="Model path (optional, e.g. ggml-base.bin)"
                          title="Whisper model file, passed via -m (stored locally outside the vault)"
                          className="flex-1 min-w-0 bg-input border border-border rounded px-3 py-2 text-xs outline-none text-muted-foreground font-mono"
                          value={aiSettings.asr.modelPath}
                        />
                        <button
                          onClick={async () => {
                            const picked = await window.api.aiPickAsrPath('model')
                            if (picked) {
                              setAiSettings((st) => ({
                                ...st,
                                asr: { ...st.asr, modelPath: picked }
                              }))
                            }
                          }}
                          className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider rounded border border-border/50 hover:border-primary/50 hover:text-primary transition-colors shrink-0"
                        >
                          Browse
                        </button>
                        {aiSettings.asr.modelPath && (
                          <button
                            onClick={() => void saveAiSettings('asr', { modelPath: '' }, true)}
                            className="px-2 py-2 text-[10px] font-bold uppercase tracking-wider text-red-500/70 hover:text-red-500 transition-colors shrink-0"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <input
                        placeholder="Language (optional, e.g. zh)"
                        title="Language hint passed via -l"
                        className="w-full bg-input border border-border rounded px-3 py-2 text-xs outline-none focus:border-primary/50"
                        value={aiSettings.asr.language}
                        onChange={(e) => saveAiSettings('asr', { language: e.target.value })}
                      />
                      <p className="text-[10px] text-muted-foreground leading-relaxed mt-3">
                        Both engines accept any OpenAI-compatible endpoint (base URL including the
                        version segment, e.g. https://api.openai.com/v1). The Detect Models button
                        queries GET /models and lets you pick from the returned list.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Review Mode Overlay */}
            {reviewMode.show && (
              <div className="p-6 bg-primary/10 border-b border-primary/30 animate-in fade-in slide-in-from-top-4 duration-300">
                <div className="flex items-center gap-3 mb-4">
                  <CheckCircle2 className="w-6 h-6 text-green-400" />
                  <div>
                    <h3 className="text-lg font-bold">Session Complete!</h3>
                    <p className="text-sm text-muted-foreground">
                      Focused on <span className="text-foreground">{reviewMode.task}</span> for{' '}
                      {reviewMode.duration} mins.
                    </p>
                  </div>
                </div>
                <div className="space-y-3">
                  <label className="text-xs font-semibold text-muted-foreground uppercase">
                    Session Reflection
                  </label>
                  <textarea
                    title="Briefly describe what you achieved"
                    className="w-full bg-input border border-border rounded-lg p-3 text-sm text-foreground outline-none h-20 resize-none font-sans leading-relaxed focus:border-primary/50"
                    placeholder="Notes for your future self..."
                    value={habitNotes}
                    onChange={(e) => setHabitNotes(e.target.value)}
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() =>
                        setReviewMode({ show: false, task: '', tags: '', duration: 0 })
                      }
                      className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
                      title="Discard Reflection"
                    >
                      Skip
                    </button>
                    <button
                      onClick={submitReview}
                      className="px-6 py-2 text-sm bg-primary text-primary-foreground rounded-xl shadow-lg shadow-primary/20 hover:scale-105 active:scale-95 transition-all"
                      title="Commit to History"
                    >
                      Save Analysis
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Content Area */}
            <div className="flex-1 min-h-0 overflow-auto custom-scrollbar p-6 space-y-3">
              {/* Focus Card */}
              <div
                className={cn(
                  'group flex items-center gap-3 sm:gap-6 p-4 sm:p-6 rounded-[2.5rem] border border-border/50 hover:border-primary/50 cursor-pointer transition-all duration-300',
                  isTimerRunning
                    ? 'bg-primary text-primary-foreground shadow-2xl shadow-primary/20'
                    : 'bg-muted/30 hover:bg-muted/50'
                )}
                onClick={toggleTimer}
                title={isTimerRunning ? 'Terminate Focus Session' : 'Initialize Focus Mode'}
              >
                <div className="w-14 h-14 sm:w-20 sm:h-20 shrink-0 rounded-[2rem] bg-card flex items-center justify-center text-primary group-hover:scale-110 transition-transform shadow-xl">
                  {isTimerRunning ? (
                    <CheckCircle2 className="w-8 h-8 sm:w-10 sm:h-10" />
                  ) : (
                    <Clock className="w-8 h-8 sm:w-10 sm:h-10" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide leading-tight mb-2">
                    {isTimerRunning ? timerSetup.task : 'System Focus Hub'}
                  </h3>
                  <div className="flex items-center gap-2 sm:gap-4">
                    <span className="text-2xl sm:text-4xl font-light tracking-tighter tabular-nums opacity-90 shrink-0">
                      {formatTime(timer)}
                    </span>
                    <div className="h-4 w-px bg-current opacity-30 shrink-0" />
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] opacity-60 truncate">
                      {isTimerRunning ? 'Session Engaged' : 'Operational Status: Ready'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Stats Overlay */}
              <div className="grid grid-cols-2 gap-4 mt-8">
                <div className="p-6 bg-card border border-border/50 rounded-[2rem] hover:border-primary/30 transition-all">
                  <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
                    Daily Efficiency
                  </div>
                  <div className="text-3xl font-light tracking-tighter">{stats.efficiency}%</div>
                </div>
                <div className="p-6 bg-card border border-border/50 rounded-[2rem] hover:border-primary/30 transition-all">
                  <div className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
                    Focused Today
                  </div>
                  <div className="text-3xl font-light tracking-tighter">
                    {(stats.minutes / 60).toFixed(1)}h
                  </div>
                </div>
              </div>

              {/* Timer Setup Modal Override */}
              {timerSetup.show && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-matte-black/60 backdrop-blur-md p-6">
                  <div className="w-full max-w-md bg-card border border-border/50 rounded-[2.5rem] shadow-2xl p-8 animate-in zoom-in-95">
                    <h3 className="text-xl font-black uppercase tracking-widest mb-6">
                      Initialize Focus
                    </h3>
                    <div className="space-y-6">
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Task Identifier
                        </label>
                        <input
                          className="w-full bg-muted/50 border border-border/50 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary/50 transition-all"
                          placeholder="What are we focusing on?"
                          value={timerSetup.task}
                          onChange={(e) => setTimerSetup({ ...timerSetup, task: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Duration (Minutes)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={600}
                          className="w-full bg-muted/50 border border-border/50 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary/50 transition-all"
                          value={
                            Number.isFinite(timerSetup.duration) && timerSetup.duration > 0
                              ? timerSetup.duration
                              : ''
                          }
                          onChange={(e) => {
                            const n = parseInt(e.target.value, 10)
                            setTimerSetup({ ...timerSetup, duration: Number.isFinite(n) ? n : 0 })
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                          Tags (comma separated)
                        </label>
                        <input
                          className="w-full bg-muted/50 border border-border/50 rounded-xl px-4 py-3 text-sm outline-none focus:border-primary/50 transition-all"
                          placeholder="deep-work, study"
                          value={timerSetup.tags}
                          onChange={(e) => setTimerSetup({ ...timerSetup, tags: e.target.value })}
                        />
                      </div>
                      <div className="flex gap-4 pt-4">
                        <button
                          onClick={() => setTimerSetup({ ...timerSetup, show: false })}
                          className="flex-1 py-4 text-xs font-black uppercase tracking-widest text-muted-foreground hover:text-foreground transition-all"
                        >
                          Abort
                        </button>
                        <button
                          onClick={startCustomTimer}
                          className="flex-1 py-4 bg-primary text-primary-foreground text-xs font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-primary/20 hover:scale-105 active:scale-95 transition-all"
                        >
                          Engage
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Flow
