import { spawn, spawnSync } from 'child_process'
import path from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'
import { app } from 'electron'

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

export class ExportService {
  /**
   * Export Markdown to PPTX using Marp CLI.
   */
  static async exportToPptx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
    // 0. Preflight: Chrome is required for the PPTX render pipeline.
    const chrome = findChromeExecutable(process.platform, process.env, app.getPath('home'))
    if (!chrome) {
      throw new Error(
        'PPTX export needs Google Chrome, Chromium or Microsoft Edge installed (it renders the slides). Install one, or set CHROME_PATH to its executable.'
      )
    }

    // 1. Pre-process Markdown: Ensure absolute paths for images
    const processed = markdown.replace(/!\[(.*?)\]\((.*?)\)/g, (match, alt, imgPath) => {
      if (!path.isAbsolute(imgPath) && !imgPath.startsWith('http')) {
        if (imgPath.startsWith('file:///')) return match
        if (imgPath.startsWith('atom://')) {
          // Vault-relative media protocol used by snapshots / analyses.
          return `![${alt}](${path.join(omniRoot, imgPath.slice('atom://'.length))})`
        }
        return `![${alt}](${path.join(omniRoot, imgPath)})`
      }
      return match
    })

    // 2. Write temp file next to the output (same volume, user-writable)
    const tempFile = path.join(path.dirname(outputPath), `temp_export_${Date.now()}.md`)
    await fs.writeFile(tempFile, processed)

    // 3. Spawn Marp with the bundled Electron binary in Node mode — no shell,
    // so renderer-supplied paths cannot inject commands.
    const entry = resolveMarpEntry({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath()
    })
    const args = [entry, tempFile, '-o', outputPath, '--pptx', '--allow-local-files']

    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd: omniRoot,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', CHROME_PATH: chrome }
      })

      child.stdout.on('data', (d) => console.log(`Marp: ${d}`))
      let errOut = ''
      child.stderr.on('data', (d) => {
        errOut += d.toString()
        console.error(`Marp Err: ${d}`)
      })

      const cleanup = async () => {
        try {
          await fs.unlink(tempFile)
        } catch {
          /* best effort */
        }
      }

      child.on('close', async (code) => {
        await cleanup()
        if (code === 0) resolve()
        else
          reject(
            new Error(`Marp exited with code ${code}${errOut ? `: ${errOut.slice(-400)}` : ''}`)
          )
      })

      child.on('error', async (err) => {
        await cleanup()
        reject(err)
      })
    })
  }

  /**
   * Export Markdown to DOCX using Pandoc.
   */
  static async exportToDocx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
    // Pre-flight: fail with an actionable message before writing anything
    const check = spawnSync('pandoc', ['--version'], { encoding: 'utf-8' })
    if (check.error || check.status !== 0) {
      throw new Error(
        'Pandoc not found. Install it from https://pandoc.org and make sure it is on PATH.'
      )
    }

    const tempFile = path.join(path.dirname(outputPath), `temp_export_${Date.now()}.md`)
    await fs.writeFile(tempFile, markdown)

    return new Promise((resolve, reject) => {
      const child = spawn('pandoc', [tempFile, '-o', outputPath], {
        cwd: omniRoot
      })

      let errOut = ''
      child.stderr.on('data', (d) => {
        errOut += d.toString()
        console.error(`Pandoc Err: ${d}`)
      })

      const cleanup = async () => {
        try {
          await fs.unlink(tempFile)
        } catch {
          /* best effort */
        }
      }

      child.on('close', async (code) => {
        await cleanup()
        if (code === 0) resolve()
        else
          reject(
            new Error(
              `Pandoc exited with code ${code}${errOut ? `: ${errOut.slice(-400)}` : ''}. Ensure pandoc is installed.`
            )
          )
      })
      child.on('error', async (err) => {
        await cleanup()
        reject(
          new Error(
            `Pandoc failed to start (${(err as Error).message}). Ensure pandoc is installed.`
          )
        )
      })
    })
  }
}
