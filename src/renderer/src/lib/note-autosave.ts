export type SaveState = 'pending' | 'saving' | 'saved' | 'error'

// Only one document is active. Navigation and close both wait for flush().
// Each job captures its own document snapshot and destination at edit time.
export class NoteAutosave {
  private pending?: () => Promise<void>
  private writing?: Promise<boolean>
  private timer?: ReturnType<typeof setTimeout>

  constructor(private readonly report: (state: SaveState, error?: string) => void) {}

  edit(writeSnapshot: () => Promise<void>): void {
    this.pending = writeSnapshot
    clearTimeout(this.timer)
    this.report('pending')
    this.timer = setTimeout(() => void this.flush(), 1200)
  }

  discard(): void {
    clearTimeout(this.timer)
    this.pending = undefined
  }

  flush(): Promise<boolean> {
    clearTimeout(this.timer)
    if (this.writing) return this.writing
    if (!this.pending) return Promise.resolve(true)
    this.writing = Promise.resolve().then(() => this.drain())
    return this.writing
  }

  private async drain(): Promise<boolean> {
    try {
      while (this.pending) {
        const snapshot = this.pending
        this.report('saving')
        await snapshot()
        if (this.pending === snapshot) this.pending = undefined
      }
      this.report('saved')
      return true
    } catch (error) {
      this.report('error', error instanceof Error ? error.message : String(error))
      return false
    } finally {
      this.writing = undefined
    }
  }
}
