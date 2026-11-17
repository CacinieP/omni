// Pure geometry for constraining the Lens overlay window to a display's work
// area (#60). Kept free of Electron imports so it is unit-testable.
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

// The compact toolbar needs ~437px; keep every control reachable (#54).
export const LENS_MIN_WIDTH = 460
export const LENS_MIN_HEIGHT = 280

/** Clamp bounds into the work area: never over the menu bar / Dock, never
 *  partly off-screen, never smaller than the toolbar needs, never larger
 *  than the work area itself. */
export function clampLensBounds(bounds: Rect, workArea: Rect): Rect {
  const width = Math.min(Math.max(bounds.width, LENS_MIN_WIDTH), workArea.width)
  const height = Math.min(Math.max(bounds.height, LENS_MIN_HEIGHT), workArea.height)
  const maxX = Math.max(workArea.x, workArea.x + workArea.width - width)
  const maxY = Math.max(workArea.y, workArea.y + workArea.height - height)
  const x = Math.min(Math.max(bounds.x, workArea.x), maxX)
  const y = Math.min(Math.max(bounds.y, workArea.y), maxY)
  return { x, y, width, height }
}

/** Default placement: bottom-center of the work area with a 48px margin so
 *  the floating toolbar overlay sits clear of the Dock. */
export function lensInitialBounds(workArea: Rect): Rect {
  const width = Math.min(600, workArea.width)
  const height = Math.min(400, workArea.height)
  return clampLensBounds(
    {
      x: Math.round(workArea.x + (workArea.width - width) / 2),
      y: Math.round(workArea.y + workArea.height - height - 48),
      width,
      height
    },
    workArea
  )
}
