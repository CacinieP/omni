import { describe, it, expect } from 'vitest'
import { mergeAiSettings } from './aiSettings'

// Regression coverage for the AI-config update merge: a partial update must
// never wipe a section's other fields, and secrets/derived fields must never
// land in the persisted vault file.
const base = {
  vlm: { url: 'https://vlm.example/v1', modelName: 'vlm-model', ocrPrompt: 'prompt' },
  text: { url: 'https://text.example/v1', modelName: 'text-model' },
  asr: { enginePath: '/engine', modelPath: '/model', language: 'zh' }
}

describe('mergeAiSettings', () => {
  it('preserves sibling fields when only the API key is sent', () => {
    const r = mergeAiSettings(base, { vlm: { apiKey: 'secret' } })
    expect(r.vlm.url).toBe(base.vlm.url)
    expect(r.vlm.modelName).toBe(base.vlm.modelName)
    expect(r.vlm.ocrPrompt).toBe(base.vlm.ocrPrompt)
    expect(r.text).toEqual(base.text)
  })

  it('preserves the model when only the URL is sent (no shallow wipe)', () => {
    const r = mergeAiSettings(base, { vlm: { url: 'https://new.example/v1' } })
    expect(r.vlm.url).toBe('https://new.example/v1')
    expect(r.vlm.modelName).toBe(base.vlm.modelName)
  })

  it('never persists apiKey / hasKey / keyHint', () => {
    const r = mergeAiSettings(base, {
      vlm: { url: 'x', apiKey: 'k', hasKey: true, keyHint: '····k' },
      text: { apiKey: 'k2', hasKey: true, keyHint: '····k2' }
    })
    expect(r.vlm).toEqual({ url: 'x', modelName: 'vlm-model', ocrPrompt: 'prompt' })
    expect(r.text).toEqual({ url: base.text.url, modelName: 'text-model' })
  })

  it('drops the legacy asr.localModelPath but keeps other asr fields', () => {
    const r = mergeAiSettings(base, { asr: { localModelPath: '/old', modelPath: '/new' } })
    expect(r.asr.localModelPath).toBeUndefined()
    expect(r.asr.modelPath).toBe('/new')
    expect(r.asr.enginePath).toBe('/engine')
    expect(r.asr.language).toBe('zh')
  })

  it('leaves settings unchanged for an empty update', () => {
    expect(mergeAiSettings(base, {})).toEqual(base)
    expect(mergeAiSettings(base, null)).toEqual(base)
  })

  it('does not mutate the current settings object', () => {
    const snapshot = JSON.parse(JSON.stringify(base))
    mergeAiSettings(base, { vlm: { url: 'changed', apiKey: 'k' } })
    expect(base).toEqual(snapshot)
  })
})
