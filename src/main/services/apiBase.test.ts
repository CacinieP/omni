import { describe, it, expect } from 'vitest'
import { normalizeApiBase } from './apiBase'

describe('normalizeApiBase', () => {
  it('strips trailing slashes', () => {
    expect(normalizeApiBase('https://api.example.com/v1/')).toBe('https://api.example.com/v1')
    expect(normalizeApiBase('https://api.example.com/v1///')).toBe('https://api.example.com/v1')
  })
  it('strips a pasted /chat/completions suffix (case-insensitive)', () => {
    expect(normalizeApiBase('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1'
    )
    expect(normalizeApiBase('https://api.example.com/v1/Chat/Completions')).toBe(
      'https://api.example.com/v1'
    )
  })
  it('trims whitespace', () => {
    expect(normalizeApiBase('  https://api.example.com/v1  ')).toBe('https://api.example.com/v1')
  })
  it('leaves a clean base untouched', () => {
    expect(normalizeApiBase('https://api.example.com/v1')).toBe('https://api.example.com/v1')
  })
})
