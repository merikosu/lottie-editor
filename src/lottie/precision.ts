/**
 * Number precision reduction for smaller files.
 *
 * Numbers with |v| <= 1 (colors, gradient offsets) and every easing handle value keep at least
 * `minSmallDecimals` decimals so colors and curves stay visually identical. Handles are told by
 * their key, not their size: overshoot (back, elastic) puts them past 1, where coarse rounding
 * (1.35 → 1.4) would visibly change the motion.
 */
export interface PrecisionOptions {
  /** Decimals for regular numbers (coordinates, times, sizes). */
  decimals: number
  /** Minimum decimals for numbers in [-1, 1]. Default 3. */
  minSmallDecimals?: number
}

function roundNumber(v: number, decimals: number, smallDecimals: number, fine = false): number {
  if (!Number.isFinite(v) || Number.isInteger(v)) return v
  const d = fine || Math.abs(v) <= 1 ? Math.max(decimals, smallDecimals) : decimals
  const f = 10 ** d
  const r = Math.round(v * f) / f
  return Object.is(r, -0) ? 0 : r
}

/**
 * A keyframe's `i` / `o` easing handle: `{ x, y }`. Path tangents share the keys but are arrays
 * of points, which are coordinates.
 */
function isEasingHandle(key: string, value: unknown): boolean {
  return (
    (key === 'i' || key === 'o') &&
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    ('x' in value || 'y' in value)
  )
}

/** Returns a deep copy of `value` with all numbers rounded. */
export function roundNumbers<T>(value: T, opts: PrecisionOptions): T {
  const small = opts.minSmallDecimals ?? 3
  const walk = (v: unknown, fine = false): unknown => {
    if (typeof v === 'number') return roundNumber(v, opts.decimals, small, fine)
    if (Array.isArray(v)) return v.map((item) => walk(item, fine))
    if (v !== null && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, child] of Object.entries(v)) {
        // Data URIs and strings are left untouched; only numbers change.
        out[k] = walk(child, fine || isEasingHandle(k, child))
      }
      return out
    }
    return v
  }
  return walk(value) as T
}
