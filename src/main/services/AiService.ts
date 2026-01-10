
export class AiService {
    /**
     * Convert a long text into a bulleted list using heuristics.
     * In the future, this will be replaced by an LLM call.
     */
    static summarizeToBulletPoints(text: string): string {
        if (!text) return ''

        // 1. Remove existing Markdown markers to treat as raw text
        const cleanText = text.replace(/^#+\s+/gm, '').replace(/^[*-]\s+/gm, '')

        // 2. Split by sentences (simple heuristic)
        const sentences = cleanText.split(/(?<=[.!?])\s+/)

        return sentences
            .map(s => s.trim())
            .filter(s => s.length > 5) // Filter out very short fragments
            .map(s => `- ${s}`)
            .join('\n')
    }
}
