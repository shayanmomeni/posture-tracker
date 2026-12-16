// Real landmarks from MediaPipe on a real photo (tests/fixtures/person-front.jpg):
// a man standing upright, facing the camera. Checks that the whole chain gives sane numbers.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LM, bodyScale, fixLeftRight, photoMetrics, sessionMetrics } from '../src/lib/metrics'

const fx = JSON.parse(readFileSync(new URL('./fixtures/person-front.landmarks.json', import.meta.url), 'utf8')) as {
  width: number; height: number; auto: { x: number; y: number; v: number }[]
}
const photo = { view: 'front', width: fx.width, height: fx.height, points: fx.auto, stickers: {} }

describe('sample photo (front view)', () => {
  it('has 33 landmarks inside the picture', () => {
    expect(fx.auto).toHaveLength(33)
    for (const i of [LM.lEar, LM.rEar, LM.lShoulder, LM.rShoulder, LM.lHip, LM.rHip, LM.lAnkle, LM.rAnkle]) {
      expect(fx.auto[i].x).toBeGreaterThan(0)
      expect(fx.auto[i].x).toBeLessThan(1)
      expect(fx.auto[i].y).toBeGreaterThan(0)
      expect(fx.auto[i].y).toBeLessThan(1)
    }
  })
  it('body order is right: ears above shoulders above hips above ankles', () => {
    const y = (i: number) => fx.auto[i].y
    expect(y(LM.lEar)).toBeLessThan(y(LM.lShoulder))
    expect(y(LM.lShoulder)).toBeLessThan(y(LM.lHip))
    expect(y(LM.lHip)).toBeLessThan(y(LM.lAnkle))
  })
  it('front photo: my right side is on the image left (no swap needed)', () => {
    expect(fx.auto[LM.rShoulder].x).toBeLessThan(fx.auto[LM.lShoulder].x)
    expect(fixLeftRight(fx.auto, 'front')).toBe(fx.auto)
  })
  it('an upright person gives small, sane values', () => {
    const m = photoMetrics(photo, 178)
    expect(Math.abs(m.shoulderDiff)).toBeLessThan(2.5)
    expect(Math.abs(m.hipDiff)).toBeLessThan(2.5)
    expect(Math.abs(m.headTilt)).toBeLessThan(8)
    expect(Math.abs(m.bodyShift)).toBeLessThan(10)
  })
  it('cm values do not change with my height setting in a wrong way', () => {
    const a = photoMetrics(photo, 178)
    const b = photoMetrics(photo, 89)
    expect(b.hipDiff).toBeCloseTo(a.hipDiff / 2, 6)
    expect(b.headTilt).toBeCloseTo(a.headTilt, 6)
  })
  it('the body fills a sensible part of the picture', () => {
    const s = bodyScale(fx.auto.map((p) => ({ x: p.x * fx.width, y: p.y * fx.height })), 'front', fx.height)
    expect(s).toBeGreaterThan(0.45)
    expect(s).toBeLessThan(0.9)
  })
  it('session metrics use the "front." prefix', () => {
    const m = sessionMetrics([photo, photo, photo], 178)
    expect(Object.keys(m).sort()).toEqual(['front.bodyShift', 'front.headTilt', 'front.hipDiff', 'front.shoulderDiff'])
  })
})
