
import { spawn, spawnSync } from 'child_process'
import path from 'path'
import fs from 'fs/promises'
import { existsSync } from 'fs'

// Marp CLI is a plain Node script; run it with the bundled Electron binary in
// Node mode. This avoids both a shell (renderer-supplied paths could inject
// commands) and the .cmd-shim problem of node_modules/.bin on Windows.
function marpCliEntry(): string {
    const entry = path.resolve(process.cwd(), 'node_modules', '@marp-team', 'marp-cli', 'marp-cli.js')
    if (!existsSync(entry)) {
        throw new Error('Marp CLI not found in node_modules. Run "npm install" in the app directory.')
    }
    return entry
}

export class ExportService {
    /**
     * Export Markdown to PPTX using Marp CLI.
     */
    static async exportToPptx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
        // 1. Pre-process Markdown: Ensure absolute paths for images
        // Marp needs absolute paths or paths relative to the source file. 
        // Since we write a temp file, absolute paths are safest.
        const processed = markdown.replace(/!\[(.*?)\]\((.*?)\)/g, (match, alt, imgPath) => {
            if (!path.isAbsolute(imgPath) && !imgPath.startsWith('http')) {
                // Check if it's already a full file:// URL, if not join with root
                if (imgPath.startsWith('file:///')) return match;
                return `![${alt}](${path.join(omniRoot, imgPath)})`
            }
            return match
        })

        // Also handle "---" strict separation if needed, but Marp handles typical markdown "---" well.
        // User requested "---" to be New Slide. Marp does this by default with `---`.

        // 2. Write temp file
        // We write it to omniRoot to maximize chance of relative link resolution if we didn't catch them all,
        // but using OS temp dir is cleaner. Let's start with omniRoot/.temp for now to debug easier? 
        // No, standard usage is fine.
        const tempFile = path.join(path.dirname(outputPath), `temp_export_${Date.now()}.md`)
        await fs.writeFile(tempFile, processed)

        // 3. Spawn Marp without a shell
        const entry = marpCliEntry()
        const args = [entry, tempFile, '-o', outputPath, '--pptx', '--allow-local-files']

        return new Promise((resolve, reject) => {
            console.log(`Spawning Marp (node mode): ${args.join(' ')}`)
            const child = spawn(process.execPath, args, {
                cwd: omniRoot, // Set CWD to help with any stray relative paths
                env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
            })

            child.stdout.on('data', (d) => console.log(`Marp: ${d}`))
            let errOut = ''
            child.stderr.on('data', (d) => {
                errOut += d.toString()
                console.error(`Marp Err: ${d}`)
            })

            child.on('close', async (code) => {
                // Cleanup temp file
                try { await fs.unlink(tempFile) } catch { /* best effort */ }

                if (code === 0) resolve()
                else reject(new Error(`Marp exited with code ${code}${errOut ? `: ${errOut.slice(-400)}` : ''}`))
            })

            child.on('error', async (err) => {
                try { await fs.unlink(tempFile) } catch { /* best effort */ }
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
            throw new Error('Pandoc not found. Install it from https://pandoc.org and make sure it is on PATH.')
        }

        const tempFile = path.join(path.dirname(outputPath), `temp_export_${Date.now()}.md`)
        await fs.writeFile(tempFile, markdown)

        return new Promise((resolve, reject) => {
            // Look for 'pandoc' in system PATH; no shell, args passed as an array
            const child = spawn('pandoc', [tempFile, '-o', outputPath], {
                cwd: omniRoot // Key for resolving relative paths in the markdown
            })

            let errOut = ''
            child.stderr.on('data', (d) => {
                errOut += d.toString()
                console.error(`Pandoc Err: ${d}`)
            })

            child.on('close', async (code) => {
                try { await fs.unlink(tempFile) } catch { /* best effort */ }

                if (code === 0) resolve()
                else reject(new Error(`Pandoc exited with code ${code}${errOut ? `: ${errOut.slice(-400)}` : ''}. Ensure pandoc is installed.`))
            })
            child.on('error', async (err) => {
                try { await fs.unlink(tempFile) } catch { /* best effort */ }
                reject(new Error(`Pandoc failed to start (${(err as Error).message}). Ensure pandoc is installed.`))
            })
        })
    }
}
