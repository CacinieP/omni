import { execFile, spawn } from 'child_process'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import path from 'path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { app } from 'electron'
import { assertNotInternalVaultFile, validatePath } from './paths'

const execFileAsync = promisify(execFile)

/**
 * Resolve the Marp CLI entry script.
 * - dev: <project>/node_modules/@marp-team/marp-cli/marp-cli.js
 * - packaged: resources/app.asar.unpacked/node_modules/... (plain Node cannot
 *   read asar, and marp is spawned with ELECTRON_RUN_AS_NODE, so the whole
 *   node_modules tree is asarUnpack'ed in electron-builder.yml).
 * process.cwd() is NOT reliable in a packaged app — never use it here.
 */
export function resolveMarpEntry(opts: {
  isPackaged: boolean
  resourcesPath: string
  appPath: string
}): string {
  const candidates = opts.isPackaged
    ? [
        path.join(
          opts.resourcesPath,
          'app.asar.unpacked',
          'node_modules',
          '@marp-team',
          'marp-cli',
          'marp-cli.js'
        )
      ]
    : [
        path.join(opts.appPath, 'node_modules', '@marp-team', 'marp-cli', 'marp-cli.js'),
        path.join(process.cwd(), 'node_modules', '@marp-team', 'marp-cli', 'marp-cli.js')
      ]
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  throw new Error(
    'Marp CLI not found. In development run "npm install"; in a packaged build this is a bug (missing asarUnpack).'
  )
}

/**
 * Marp's PPTX pipeline renders slides through Chrome/Chromium/Edge
 * (puppeteer-core + chrome-launcher). Preflight like the pandoc check so the
 * user gets an actionable message BEFORE choosing a save location, and pass
 * CHROME_PATH explicitly for deterministic launches.
 */
export function findChromeExecutable(
  platform: string,
  env: Record<string, string | undefined>,
  home: string,
  // Injectable existence check so tests are hermetic (CI runners ship Chrome).
  exists: (p: string) => boolean = existsSync
): string | null {
  if (env.CHROME_PATH && exists(env.CHROME_PATH)) return env.CHROME_PATH
  const candidates: string[] =
    platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          `${home}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
          '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
        ]
      : platform === 'win32'
        ? [
            `${env.PROGRAMFILES ?? 'C:\\Program Files'}\\Google\\Chrome\\Application\\chrome.exe`,
            `${env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)'}\\Google\\Chrome\\Application\\chrome.exe`,
            `${env.LOCALAPPDATA ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
            `${env.PROGRAMFILES ?? 'C:\\Program Files'}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)'}\\Microsoft\\Edge\\Application\\msedge.exe`
          ]
        : [
            '/usr/bin/google-chrome',
            '/usr/bin/google-chrome-stable',
            '/usr/bin/chromium',
            '/usr/bin/chromium-browser',
            '/snap/bin/chromium',
            '/usr/bin/microsoft-edge'
          ]
  for (const c of candidates) {
    if (c && exists(c)) return c
  }
  return null
}

function splitMarkdownTarget(raw: string): { target: string; title: string } {
  const trimmed = raw.trim()
  if (trimmed.startsWith('<')) {
    const end = trimmed.indexOf('>')
    if (end > 0) {
      return { target: trimmed.slice(1, end).trim(), title: trimmed.slice(end + 1) }
    }
  }
  const titleMatch = /^(\S+)(\s+["'(][\s\S]*)$/.exec(trimmed)
  if (titleMatch) {
    return { target: titleMatch[1], title: titleMatch[2] }
  }
  return { target: trimmed, title: '' }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * Rewrite vault image references (`atom://` and relative vault paths) into safe
 * local paths for Marp (PPTX) or Pandoc (DOCX), while preserving `http(s):` and
 * `data:` URIs and rejecting references outside the vault (#72).
 */
export function preprocessExportMarkdown(
  markdown: string,
  omniRoot: string,
  format: 'pptx' | 'docx'
): string {
  // Block raw HTML/CSS local file references before handing Markdown to Marp --allow-local-files.
  if (
    /(?:src|href)\s*=\s*["']?\s*file:/i.test(markdown) ||
    /url\(\s*["']?\s*file:/i.test(markdown)
  ) {
    throw new Error('Access Denied: Local file:// references are not allowed in exports')
  }

  return markdown.replace(/!\[([^\]]*)\]\(([^)\n]+)\)/g, (match, alt: string, rawInner: string) => {
    const { target, title } = splitMarkdownTarget(rawInner)
    if (!target) return match
    if (/^(?:https?:|data:)/i.test(target)) return match
    if (/^file:/i.test(target) || path.isAbsolute(target)) {
      throw new Error('Access Denied: Local paths outside the vault cannot be exported')
    }

    const relRaw = target.startsWith('atom://')
      ? target.slice('atom://'.length).split(/[?#]/)[0]
      : target.split(/[?#]/)[0]
    const decodedRel = safeDecode(relRaw)
    const resolved = validatePath(omniRoot, decodedRel)
    assertNotInternalVaultFile(omniRoot, resolved)

    const formatted =
      format === 'pptx' ? pathToFileURL(resolved).href : `<${resolved.replace(/\\/g, '/')}>`
    return `![${alt}](${formatted}${title})`
  })
}

function runChildWithTimeout(
  cmd: string,
  args: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv },
  timeoutMs: number,
  label: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, options)
    let errOut = ''
    let settled = false

    const finish = (err?: Error): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else resolve()
    }

    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 2000).unref()
      finish(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`))
    }, timeoutMs)

    child.stdout?.on('data', (d) => console.log(`${label}: ${d}`))
    child.stderr?.on('data', (d) => {
      errOut = (errOut + d.toString()).slice(-4000)
      console.error(`${label} Err: ${d}`)
    })

    child.on('close', (code) => {
      if (code === 0) finish()
      else
        finish(
          new Error(`${label} exited with code ${code}${errOut ? `: ${errOut.slice(-400)}` : ''}`)
        )
    })
    child.on('error', (err) => {
      finish(new Error(`${label} failed to start (${err.message}).`))
    })
  })
}

export class ExportService {
  static preflightPptx(): { chrome: string; marpEntry: string } {
    const chrome = findChromeExecutable(process.platform, process.env, app.getPath('home'))
    if (!chrome) {
      throw new Error(
        'PPTX export needs Google Chrome, Chromium or Microsoft Edge installed (it renders the slides). Install one, or set CHROME_PATH to its executable.'
      )
    }
    const marpEntry = resolveMarpEntry({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath()
    })
    return { chrome, marpEntry }
  }

  static async preflightDocx(): Promise<void> {
    try {
      await execFileAsync('pandoc', ['--version'], { timeout: 10000 })
    } catch {
      throw new Error(
        'Pandoc not found. Install it from https://pandoc.org and make sure it is on PATH.'
      )
    }
  }

  /**
   * Export Markdown to PPTX using Marp CLI.
   */
  static async exportToPptx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
    const { chrome, marpEntry } = ExportService.preflightPptx()
    const processed = preprocessExportMarkdown(markdown, omniRoot, 'pptx')
    const tempFile = path.join(os.tmpdir(), `omni-export-${randomUUID()}.md`)

    try {
      await fs.writeFile(tempFile, processed, 'utf8')
      const args = [marpEntry, tempFile, '-o', outputPath, '--pptx', '--allow-local-files']
      await runChildWithTimeout(
        process.execPath,
        args,
        {
          cwd: omniRoot,
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CHROME_PATH: chrome }
        },
        120_000,
        'Marp'
      )
    } finally {
      await fs.rm(tempFile, { force: true }).catch(() => {})
    }
  }

  /**
   * Export Markdown to DOCX using Pandoc.
   */
  static async exportToDocx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
    await ExportService.preflightDocx()
    const processed = preprocessExportMarkdown(markdown, omniRoot, 'docx')
    const tempFile = path.join(os.tmpdir(), `omni-export-${randomUUID()}.md`)

    try {
      await fs.writeFile(tempFile, processed, 'utf8')
      await runChildWithTimeout(
        'pandoc',
        [tempFile, '-o', outputPath],
        { cwd: omniRoot },
        60_000,
        'Pandoc'
      )
    } finally {
      await fs.rm(tempFile, { force: true }).catch(() => {})
    }
  }
}
