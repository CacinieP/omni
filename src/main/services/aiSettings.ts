/**
 * Pure merge logic for AI settings updates (extracted for unit tests).
 *
 * The vault file must never hold secrets (apiKey) or derived display fields
 * (hasKey / keyHint) — those live in the encrypted SecretStore. And an update
 * may be partial (e.g. the renderer saving only an API key), so each section
 * is deep-merged over the current one rather than replaced, which would wipe
 * the section's other fields.
 */

type Section = Record<string, any>

function stripSecrets(data: Section | undefined): Section {
  const out = { ...(data ?? {}) }
  delete out.apiKey
  delete out.hasKey
  delete out.keyHint
  return out
}

export function mergeAiSettings(current: any, incoming: any): any {
  const inc = incoming ?? {}
  const asr = { ...(inc.asr ?? {}) }
  // Legacy single-field ASR setting held the engine executable path.
  delete asr.localModelPath
  return {
    vlm: { ...current.vlm, ...stripSecrets(inc.vlm) },
    text: { ...current.text, ...stripSecrets(inc.text) },
    asr: { ...current.asr, ...asr }
  }
}
