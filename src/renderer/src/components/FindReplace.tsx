import { useState, useMemo, useEffect } from 'react'
import { Editor } from '@tiptap/react'
import {
  ArrowDown,
  ArrowUp,
  X,
  Search,
  CaseSensitive,
  WholeWord,
  Regex,
  Replace,
  ReplaceAll
} from 'lucide-react'
import { cn } from '../lib/utils'

interface FindReplaceProps {
  editor: Editor | null
  source?: {
    text: string
    select: (from: number, to: number) => void
    change: (value: string) => void
  }
  onClose: () => void
}

interface SearchResult {
  from: number
  to: number
}

export function FindReplace({ editor, source, onClose }: FindReplaceProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [replaceTerm, setReplaceTerm] = useState('')

  // Options
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [isRegex, setIsRegex] = useState(false)

  // State
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [debouncedTerm, setDebouncedTerm] = useState('')

  useEffect(() => {
    if (!isRegex) return
    const timer = setTimeout(() => setDebouncedTerm(searchTerm), 150)
    return () => clearTimeout(timer)
  }, [searchTerm, isRegex])

  const activeSearchTerm = isRegex ? debouncedTerm : searchTerm

  // Detect obvious nested-quantifier ReDoS patterns before compiling user regex (#71).
  const regexWarning = useMemo<string>(() => {
    if (!isRegex || !activeSearchTerm) return ''
    if (activeSearchTerm.length > 200) return 'Regex too long (max 200 chars)'
    if (/\([^)]*[+*][^)]*\)[+*{]/.test(activeSearchTerm)) {
      return 'Unsafe nested quantifier regex blocked'
    }
    try {
      new RegExp(activeSearchTerm)
      return ''
    } catch {
      return 'Invalid regular expression'
    }
  }, [isRegex, activeSearchTerm])

  // Results are derived from the document + query, not synced via an effect
  // (avoids cascading renders and the set-state-in-effect pitfall).
  const results = useMemo<SearchResult[]>(() => {
    if ((!editor && !source) || !activeSearchTerm || regexWarning) return []
    try {
      const matches: SearchResult[] = []

      const flags = caseSensitive ? 'g' : 'gi'
      let pattern = activeSearchTerm
      if (!isRegex) {
        pattern = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      }
      if (wholeWord) pattern = `\\b(?:${pattern})\\b`
      const regex = new RegExp(pattern, flags)

      const scan = (text: string, pos: number) => {
        let match
        while ((match = regex.exec(text)) !== null) {
          if (matches.length >= 10000) break
          // Zero-length matches (e.g. "a*") must advance manually or the
          // loop never terminates.
          if (match[0].length === 0) {
            regex.lastIndex++
            continue
          }
          matches.push({
            from: pos + match.index,
            to: pos + match.index + match[0].length
          })
        }
      }
      if (source) scan(source.text, 0)
      else
        editor?.state.doc.descendants((node, pos) => {
          if (node.isText) scan(node.text || '', pos)
        })

      return matches
    } catch (e) {
      console.warn('Search Error', e)
      return []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- doc.content identity tracks edits
  }, [
    editor,
    activeSearchTerm,
    regexWarning,
    caseSensitive,
    wholeWord,
    isRegex,
    editor?.state.doc.content,
    source?.text
  ])

  // Clamp at render instead of resetting via effect: after a query/doc change
  // the stored index may be out of range.
  const safeIndex =
    results.length === 0 ? -1 : Math.min(Math.max(currentIndex, 0), results.length - 1)

  const jumpTo = (index: number) => {
    if ((!editor && !source) || results.length === 0) return
    const safeIndex = (index + results.length) % results.length
    setCurrentIndex(safeIndex)
    const match = results[safeIndex]

    if (source) source.select(match.from, match.to)
    else {
      editor?.commands.setTextSelection({ from: match.from, to: match.to })
      editor?.commands.scrollIntoView()
    }
  }

  const next = () => jumpTo(safeIndex + 1)
  const prev = () => jumpTo(safeIndex - 1)

  const replace = () => {
    if (safeIndex === -1) return
    const match = results[safeIndex]
    if (source)
      source.change(source.text.slice(0, match.from) + replaceTerm + source.text.slice(match.to))
    else
      editor?.commands.command(({ tr, dispatch }) => {
        if (dispatch) tr.insertText(replaceTerm, match.from, match.to)
        return true
      })
    // Selection will update automatically, causing re-search
  }

  const replaceAll = () => {
    if ((!editor && !source) || results.length === 0) return

    // Process in reverse order to preserve indices
    const reverseResults = [...results].reverse()

    if (source) {
      let text = source.text
      for (const match of reverseResults)
        text = text.slice(0, match.from) + replaceTerm + text.slice(match.to)
      source.change(text)
      return
    }
    editor?.commands.command(({ tr, dispatch }) => {
      if (dispatch) {
        reverseResults.forEach((match) => {
          tr.insertText(replaceTerm, match.from, match.to)
        })
      }
      return true
    })
  }

  return (
    <div className="absolute top-4 right-4 bg-popover text-popover-foreground border border-border shadow-2xl rounded-2xl p-3 w-[340px] max-w-[calc(100%-2rem)] z-50 animate-in fade-in slide-in-from-top-2">
      {/* Find Row */}
      <div className="flex items-center gap-2 mb-2 relative">
        <Search className="w-4 h-4 text-muted-foreground absolute left-2.5 top-2 pointer-events-none" />
        <input
          className="w-full bg-input text-foreground border border-border rounded-lg h-8 pl-8 pr-24 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary transition-colors"
          placeholder="Find"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              onClose()
            } else if (e.key === 'Enter') {
              e.preventDefault()
              if (e.shiftKey) prev()
              else next()
            }
          }}
          autoFocus
        />

        {/* Toggles inside input */}
        <div className="absolute right-1 top-1 flex gap-0.5">
          <button
            onClick={() => setCaseSensitive(!caseSensitive)}
            className={cn(
              'p-1 rounded hover:bg-muted transition-colors',
              caseSensitive ? 'text-primary bg-primary/15' : 'text-muted-foreground'
            )}
            title="Match Case"
          >
            <CaseSensitive className="w-4 h-4" />
          </button>
          <button
            onClick={() => setWholeWord(!wholeWord)}
            className={cn(
              'p-1 rounded hover:bg-muted transition-colors',
              wholeWord ? 'text-primary bg-primary/15' : 'text-muted-foreground'
            )}
            title="Match Whole Word"
          >
            <WholeWord className="w-4 h-4" />
          </button>
          <button
            onClick={() => setIsRegex(!isRegex)}
            className={cn(
              'p-1 rounded hover:bg-muted transition-colors',
              isRegex ? 'text-primary bg-primary/15' : 'text-muted-foreground'
            )}
            title="Use Regular Expression"
          >
            <Regex className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Replace Row */}
      <div className="flex items-center gap-2 mb-3">
        <div className="relative w-full">
          <Replace className="w-4 h-4 text-muted-foreground absolute left-2.5 top-2 pointer-events-none" />
          <input
            className="w-full bg-input text-foreground border border-border rounded-lg h-8 pl-8 pr-20 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary transition-colors"
            placeholder="Replace"
            value={replaceTerm}
            onChange={(e) => setReplaceTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              } else if (e.key === 'Enter') {
                replace()
              }
            }}
          />
          <div className="absolute right-1 top-1 flex gap-1">
            <button
              onClick={replace}
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title="Replace"
            >
              <Replace className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={replaceAll}
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title="Replace All"
            >
              <ReplaceAll className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Footer / Status */}
      <div className="flex justify-between items-center text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span
            className={
              regexWarning ? 'text-destructive' : results.length > 0 ? 'text-foreground' : ''
            }
          >
            {regexWarning
              ? regexWarning
              : results.length === 0
                ? 'No results'
                : `${safeIndex + 1} of ${results.length}`}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={prev}
            className="p-1 hover:bg-muted hover:text-foreground rounded disabled:opacity-40 transition-colors"
            disabled={results.length === 0}
            title="Previous Match"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onClick={next}
            className="p-1 hover:bg-muted hover:text-foreground rounded disabled:opacity-40 transition-colors"
            disabled={results.length === 0}
            title="Next Match"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-border mx-1" />
          <button
            onClick={onClose}
            className="p-1 hover:bg-muted hover:text-foreground rounded transition-colors"
            title="Close Find & Replace"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
