
import { spawn } from 'child_process'
import path from 'path'
import fs from 'fs/promises'


export class ExportService {
    /**
     * Export Markdown to PPTX using Marp CLI.
     */
    static async exportToPptx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
        // 1. Pre-process Markdown: Ensure absolute paths for images
        // Marp needs absolute paths or paths relative to the source file. 
        // Since we write a temp file, absolute paths are safest.
        let processed = markdown.replace(/!\[(.*?)\]\((.*?)\)/g, (match, alt, imgPath) => {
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

        // 3. Resolve Marp CLI
        // In development: node_modules/.bin/marp
        // In production: we might need to bundle it or assume it's there. 
        // For this context, we check local node_modules.
        // We use a simple strategy: try 'npx' or rely on local path.
        const isWin = process.platform === 'win32'
        const marpCmd = isWin ? 'marp.cmd' : 'marp'
        const marpPath = path.resolve(process.cwd(), 'node_modules', '.bin', marpCmd)

        // Fallback to just 'npx marp' if direct path fails logic (though direct is better).
        const command = marpPath
        const args = [tempFile, '-o', outputPath, '--pptx', '--allow-local-files']

        return new Promise((resolve, reject) => {
            console.log(`Spawning Marp: ${command} ${args.join(' ')}`)
            const child = spawn(command, args, {
                shell: true,
                cwd: omniRoot // Set CWD to help with any stray relative paths
            })

            child.stdout.on('data', (d) => console.log(`Marp: ${d}`))
            child.stderr.on('data', (d) => console.error(`Marp Err: ${d}`))

            child.on('close', async (code) => {
                // Cleanup temp file
                try { await fs.unlink(tempFile) } catch { }

                if (code === 0) resolve()
                else reject(new Error(`Marp exited with code ${code}`))
            })

            child.on('error', (err) => reject(err))
        })
    }

    /**
     * Export Markdown to DOCX using Pandoc.
     */
    static async exportToDocx(markdown: string, outputPath: string, omniRoot: string): Promise<void> {
        const tempFile = path.join(path.dirname(outputPath), `temp_export_${Date.now()}.md`)
        await fs.writeFile(tempFile, markdown)

        return new Promise((resolve, reject) => {
            // Look for 'pandoc' in system PATH
            const child = spawn('pandoc', [tempFile, '-o', outputPath], {
                cwd: omniRoot, // Key for resolving relative paths in the markdown
                shell: true
            })

            child.stderr.on('data', (d) => console.error(`Pandoc Err: ${d}`))

            child.on('close', async (code) => {
                try { await fs.unlink(tempFile) } catch { }

                if (code === 0) resolve()
                else reject(new Error(`Pandoc exited with code ${code}. Ensure pandoc is installed.`))
            })
            child.on('error', (err) => reject(err))
        })
    }
}
