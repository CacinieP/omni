import { describe, it, expect } from 'vitest'
import { clampTimerMinutes } from './timer'

describe('clampTimerMinutes', () => {
  it('falls back to 25 for NaN / empty / non-positive input', () => {
    expect(clampTimerMinutes(NaN)).toBe(25)
    expect(clampTimerMinutes(0)).toBe(25)
    expect(clampTimerMinutes(-5)).toBe(25)
    expect(clampTimerMinutes(Infinity)).toBe(25)
  })
  it('rounds and clamps to 1..600', () => {
    expect(clampTimerMinutes(25.4)).toBe(25)
    expect(clampTimerMinutes(1)).toBe(1)
    expect(clampTimerMinutes(600)).toBe(600)
    expect(clampTimerMinutes(601)).toBe(600)
    expect(clampTimerMinutes(99999)).toBe(600)
  })
})
