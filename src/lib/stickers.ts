// Find small coloured stickers in a photo. Pure functions on raw pixels, unit tested.
import type { Pt } from './geometry'

export interface Pixels {
  data: Uint8ClampedArray | Uint8Array
  width: number
  height: number
}
type RGB = [number, number, number]

const at = (img: Pixels, x: number, y: number): RGB => {
  const i = (y * img.width + x) * 4
  return [img.data[i], img.data[i + 1], img.data[i + 2]]
}
const colorDist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Average colour in a small square around a point. */
export function sampleColor(img: Pixels, p: Pt, r = 1): RGB {
  let n = 0
  const sum = [0, 0, 0]
  for (let y = Math.round(p.y) - r; y <= Math.round(p.y) + r; y++)
    for (let x = Math.round(p.x) - r; x <= Math.round(p.x) + r; x++) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue
      const c = at(img, x, y)
      sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]
      n++
    }
  return n ? [sum[0] / n, sum[1] / n, sum[2] / n] : [0, 0, 0]
}

interface Blob2D { cx: number; cy: number; area: number }

/** All connected groups of pixels close to `color` inside a square window. */
function blobsInWindow(img: Pixels, center: Pt, radius: number, color: RGB, tol: number): Blob2D[] {
  const x0 = Math.max(0, Math.round(center.x - radius))
  const y0 = Math.max(0, Math.round(center.y - radius))
  const x1 = Math.min(img.width - 1, Math.round(center.x + radius))
  const y1 = Math.min(img.height - 1, Math.round(center.y + radius))
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  if (w <= 0 || h <= 0) return []
  const seen = new Uint8Array(w * h)
  const match = (x: number, y: number) => colorDist(at(img, x, y), color) <= tol
  const blobs: Blob2D[] = []
  for (let sy = y0; sy <= y1; sy++)
    for (let sx = x0; sx <= x1; sx++) {
      if (seen[(sy - y0) * w + (sx - x0)] || !match(sx, sy)) continue
      let area = 0, sumX = 0, sumY = 0
      const stack = [[sx, sy]]
      seen[(sy - y0) * w + (sx - x0)] = 1
      while (stack.length) {
        const [x, y] = stack.pop()!
        area++; sumX += x; sumY += y
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue
          const k = (ny - y0) * w + (nx - x0)
          if (seen[k] || !match(nx, ny)) continue
          seen[k] = 1
          stack.push([nx, ny])
        }
      }
      blobs.push({ cx: sumX / area, cy: sumY / area, area })
    }
  return blobs
}

/**
 * Snap a tapped point to the centre of the sticker under it.
 * Returns the tap itself if no clear small blob is found.
 */
export function snapToSticker(img: Pixels, tap: Pt, radius = 16, tol = 55): { point: Pt; color: RGB; area: number; snapped: boolean } {
  const color = sampleColor(img, tap, 1)
  const blobs = blobsInWindow(img, tap, radius, color, tol)
  const window = (2 * radius + 1) ** 2
  // the blob that contains (or is nearest to) the tap
  const best = blobs.sort((a, b) => Math.hypot(a.cx - tap.x, a.cy - tap.y) - Math.hypot(b.cx - tap.x, b.cy - tap.y))[0]
  if (!best || best.area < 4 || best.area > window * 0.5) return { point: tap, color, area: 0, snapped: false }
  return { point: { x: best.cx, y: best.cy }, color, area: best.area, snapped: true }
}

/**
 * Find the same sticker in another shot of the same burst.
 * Looks near the old position for a blob with the same colour and a similar size.
 */
export function trackSticker(img: Pixels, last: Pt, color: RGB, area: number, radius = 45, tol = 55): Pt | null {
  const blobs = blobsInWindow(img, last, radius, color, tol).filter((b) => b.area >= Math.max(4, area * 0.3) && b.area <= Math.max(12, area * 3))
  if (!blobs.length) return null
  blobs.sort((a, b) => Math.hypot(a.cx - last.x, a.cy - last.y) - Math.hypot(b.cx - last.x, b.cy - last.y))
  return { x: blobs[0].cx, y: blobs[0].cy }
}
