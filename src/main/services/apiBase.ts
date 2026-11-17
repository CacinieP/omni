/**
 * OpenAI-compatible base URL normalization (extracted for unit tests).
 * Users paste hosts with or without the version segment and sometimes the
 * full /chat/completions path; normalize so {base}/chat/completions and
 * {base}/models are always well-formed.
 */
export function normalizeApiBase(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/i, '')
}
