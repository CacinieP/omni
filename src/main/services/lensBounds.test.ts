import { describe, it, expect } from 'vitest'
import { clampLensBounds, lensInitialBounds, LENS_MIN_WIDTH, LENS_MIN_HEIGHT } from './lensBounds'

// Regression coverage for the Lens overlay window constraints (#60).
const wa = { x: 0, y: 25, width: 1512, height: 957 } // macOS work area (menu bar excluded)

describe('clampLensBounds', () => {
  it('keeps fully inside bounds unchanged', () => {
    const b = { x: 100, y: 100, width: 600, height: 400 }
    expect(clampLensBounds(b, wa)).toEqual(b)
  })

  it('clamps a window dragged past the right/bottom edges', () => {
    const r = clampLensBounds({ x: 1400, y: 900, width: 600, height: 400 }, wa)
    expect(r.x + r.width).toBeLessThanOrEqual(wa.x + wa.width)
    expect(r.y + r.height).toBeLessThanOrEqual(wa.y + wa.height)
  })

  it('clamps a window dragged past the left/top edges (menu bar)', () => {
    const r = clampLensBounds({ x: -300, y: -100, width: 600, height: 400 }, wa)
    expect(r.x).toBe(wa.x)
    expect(r.y).toBe(wa.y)
  })

  it('enforces the minimum toolbar size', () => {
    const r = clampLensBounds({ x: 10, y: 30, width: 200, height: 100 }, wa)
    expect(r.width).toBe(LENS_MIN_WIDTH)
    expect(r.height).toBe(LENS_MIN_HEIGHT)
  })

  it('never exceeds a tiny work area', () => {
    const tiny = { x: 0, y: 0, width: 400, height: 250 }
    const r = clampLensBounds({ x: -50, y: -50, width: 900, height: 700 }, tiny)
    expect(r).toEqual({ x: 0, y: 0, width: 400, height: 250 })
  })

  it('respects a non-zero work-area origin (secondary display)', () => {
    const second = { x: 1512, y: 100, width: 1280, height: 800 }
    const r = clampLensBounds({ x: 100, y: 50, width: 600, height: 400 }, second)
    expect(r.x).toBe(second.x)
    expect(r.y).toBe(second.y)
    const inside = clampLensBounds({ x: 2000, y: 300, width: 600, height: 400 }, second)
    expect(inside.x + inside.width).toBeLessThanOrEqual(second.x + second.width)
    expect(inside.y + inside.height).toBeLessThanOrEqual(second.y + second.height)
  })
})

describe('lensInitialBounds', () => {
  it('places the window bottom-center with a 48px Dock margin', () => {
    const r = lensInitialBounds(wa)
    expect(r.width).toBe(600)
    expect(r.height).toBe(400)
    expect(r.x).toBe(Math.round((wa.width - 600) / 2))
    expect(r.y + r.height).toBe(wa.y + wa.height - 48)
  })

  it('stays inside a small work area', () => {
    const small = { x: 0, y: 25, width: 500, height: 350 }
    const r = lensInitialBounds(small)
    expect(r.x).toBeGreaterThanOrEqual(small.x)
    expect(r.y).toBeGreaterThanOrEqual(small.y)
    expect(r.x + r.width).toBeLessThanOrEqual(small.x + small.width)
    expect(r.y + r.height).toBeLessThanOrEqual(small.y + small.height)
  })
})
