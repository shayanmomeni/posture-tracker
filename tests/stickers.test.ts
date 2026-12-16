import { describe, expect, it } from 'vitest'
import { snapToSticker, trackSticker, type Pixels } from '../src/lib/stickers'

/** Skin-coloured image with round stickers painted on it. */
function image(w: number, h: number, dots: { x: number; y: number; r: number; c: [number, number, number] }[]): Pixels {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c: [number, number, number] = [205 + ((x * 7 + y * 3) % 9), 165 + ((x + y) % 7), 140]
      for (const d of dots) if (Math.hypot(x - d.x, y - d.y) <= d.r) c = d.c
      data.set([...c, 255], (y * w + x) * 4)
    }
  return { data, width: w, height: h }
}
const GREEN: [number, number, number] = [40, 220, 90]
const PINK: [number, number, number] = [250, 40, 160]

describe('sticker finder', () => {
  it('snaps an off-centre tap to the sticker centre', () => {
    const img = image(120, 120, [{ x: 60, y: 50, r: 4, c: GREEN }])
    const r = snapToSticker(img, { x: 62, y: 52 })
    expect(r.snapped).toBe(true)
    expect(r.point.x).toBeCloseTo(60, 0)
    expect(r.point.y).toBeCloseTo(50, 0)
    expect(r.area).toBeGreaterThan(30)
  })
  it('keeps the tap when there is no sticker (plain skin)', () => {
    const img = image(120, 120, [])
    const r = snapToSticker(img, { x: 60, y: 50 })
    expect(r.snapped).toBe(false)
    expect(r.point).toEqual({ x: 60, y: 50 })
  })
  it('tracks the sticker in the next shot after a small move', () => {
    const a = image(200, 200, [{ x: 100, y: 100, r: 4, c: GREEN }])
    const b = image(200, 200, [{ x: 112, y: 93, r: 4, c: GREEN }])
    const first = snapToSticker(a, { x: 101, y: 100 })
    const next = trackSticker(b, first.point, first.color, first.area)!
    expect(next.x).toBeCloseTo(112, 0)
    expect(next.y).toBeCloseTo(93, 0)
  })
  it('does not jump to a sticker of another colour', () => {
    const a = image(200, 200, [{ x: 100, y: 100, r: 4, c: GREEN }])
    const b = image(200, 200, [{ x: 105, y: 100, r: 4, c: PINK }])
    const first = snapToSticker(a, { x: 100, y: 100 })
    expect(trackSticker(b, first.point, first.color, first.area)).toBeNull()
  })
  it('picks the nearest of two same-colour stickers', () => {
    const a = image(200, 200, [{ x: 100, y: 100, r: 4, c: GREEN }])
    const b = image(200, 200, [{ x: 104, y: 101, r: 4, c: GREEN }, { x: 135, y: 100, r: 4, c: GREEN }])
    const first = snapToSticker(a, { x: 100, y: 100 })
    expect(trackSticker(b, first.point, first.color, first.area)!.x).toBeCloseTo(104, 0)
  })
  it('works at the image edge', () => {
    const img = image(60, 60, [{ x: 2, y: 2, r: 3, c: PINK }])
    expect(snapToSticker(img, { x: 2, y: 2 }).snapped).toBe(true)
  })
})
