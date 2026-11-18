import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NoteAutosave } from './note-autosave'

describe('editing a note', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('flushes the latest edit before a switch, without a late duplicate write', async () => {
    const write = vi.fn(async () => {})
    const superseded = vi.fn(async () => {})
    const queue = new NoteAutosave(vi.fn())
    queue.edit(superseded)
    queue.edit(write)
    expect(await queue.flush()).toBe(true)
    await vi.advanceTimersByTimeAsync(1500)
    expect(superseded).not.toHaveBeenCalled()
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('waits for the latest snapshot when close races an in-flight autosave', async () => {
    let finish!: () => void
    const first = new Promise<void>((resolve) => {
      finish = resolve
    })
    const queue = new NoteAutosave(vi.fn())
    queue.edit(() => first)
    await vi.advanceTimersByTimeAsync(1200)
    const latest = vi.fn(async () => {})
    queue.edit(latest)
    const closed = queue.flush()
    expect(latest).not.toHaveBeenCalled()
    finish()
    expect(await closed).toBe(true)
    expect(latest).toHaveBeenCalledTimes(1)
  })

  it('keeps a failed snapshot for retry and lets close report failure', async () => {
    const report = vi.fn()
    const write = vi.fn().mockRejectedValueOnce(new Error('Disk full')).mockResolvedValue(undefined)
    const queue = new NoteAutosave(report)
    queue.edit(write)
    expect(await queue.flush()).toBe(false)
    expect(report).toHaveBeenLastCalledWith('error', 'Disk full')
    expect(await queue.flush()).toBe(true)
    expect(write).toHaveBeenCalledTimes(2)
    expect(report).toHaveBeenLastCalledWith('saved')
  })
})
