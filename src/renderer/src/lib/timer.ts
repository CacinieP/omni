/**
 * Focus timer duration guard: clearing the number input yields NaN/0, which
 * used to start a NaN timer. Empty/invalid falls back to 25 minutes; valid
 * values are rounded and clamped to 1..600.
 */
export function clampTimerMinutes(raw: number): number {
  const rounded = Math.round(raw)
  if (!Number.isFinite(rounded) || rounded <= 0) return 25
  return Math.min(rounded, 600)
}
