// Pure math helpers. All points are in image pixels: x goes right, y goes DOWN.
export interface Pt {
  x: number
  y: number
  /** MediaPipe visibility 0..1 (optional) */
  v?: number
}

export const deg = (rad: number) => (rad * 180) / Math.PI

export function median(values: number[]): number {
  const v = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  if (!v.length) return NaN
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

export function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN
}

/** Sample standard deviation. */
export function stdev(values: number[]): number {
  if (values.length < 2) return 0
  const m = mean(values)
  return Math.sqrt(values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1))
}

export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Angle of the line lower -> upper against the vertical, in degrees.
 * Positive when `upper` is in front of `lower`.
 * `fwd` is +1 if the person faces image-right, -1 if image-left.
 */
export function angleFromVertical(lower: Pt, upper: Pt, fwd: number): number {
  return deg(Math.atan2(fwd * (upper.x - lower.x), lower.y - upper.y))
}

/**
 * Angle of the line back -> front against the horizontal, in degrees.
 * Positive when `front` is LOWER than `back` (line dips forward).
 */
export function dipFromHorizontal(back: Pt, front: Pt, fwd: number): number {
  return deg(Math.atan2(front.y - back.y, fwd * (front.x - back.x)))
}

/** Inner angle at point b (a-b-c), 0..180 degrees. */
export function jointAngle(a: Pt, b: Pt, c: Pt): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y }
  const v2 = { x: c.x - b.x, y: c.y - b.y }
  const d = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)
  if (!d) return NaN
  const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / d))
  return deg(Math.acos(cos))
}

/** Least-squares line through (x, y) points. */
export function linearFit(xs: number[], ys: number[]): { slope: number; intercept: number } | null {
  const n = xs.length
  if (n < 2) return null
  const mx = mean(xs)
  const my = mean(ys)
  let num = 0
  let den = 0
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  if (!den) return null
  const slope = num / den
  return { slope, intercept: my - slope * mx }
}

export const round1 = (n: number) => Math.round(n * 10) / 10
