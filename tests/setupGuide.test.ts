import { describe, expect, it } from 'vitest'
import { LM } from '../src/lib/metrics'
import { measure, roughDistanceM, setupHints } from '../src/lib/setupGuide'
import { blank } from './helpers'

/** Normalized side-view person. scale = ear-to-ankle share of picture height. */
function person(o: { scale?: number; hipY?: number; x?: number; shoulderSpan?: number } = {}) {
  const scale = o.scale ?? 0.5
  const hipY = o.hipY ?? 0.5
  const x = o.x ?? 0.5
  const ear = hipY - scale * 0.52
  const ankle = ear + scale
  const lm = blank().map(() => ({ x, y: hipY }))
  for (const i of [LM.rEar, LM.lEar]) lm[i] = { x, y: ear }
  const half = (o.shoulderSpan ?? 0) / 2
  lm[LM.rShoulder] = { x: x - half, y: ear + scale * 0.13 }
  lm[LM.lShoulder] = { x: x + half, y: ear + scale * 0.13 }
  for (const i of [LM.rHip, LM.lHip]) lm[i] = { x, y: hipY }
  for (const i of [LM.rAnkle, LM.lAnkle]) lm[i] = { x, y: ankle }
  for (const i of [LM.rHeel, LM.lHeel, LM.rToe, LM.lToe]) lm[i] = { x, y: ankle + 0.02 }
  return lm
}
const codes = (lm: ReturnType<typeof person>, extra: object = {}) => setupHints({ lm, view: 'right', aspect: 9 / 16, ...extra }).map((h) => h.code)

describe('live setup guide', () => {
  it('good setup gives no hints', () => {
    expect(codes(person())).toEqual([])
  })
  it('nobody in the picture', () => {
    expect(setupHints({ lm: [], view: 'right', aspect: 9 / 16 })[0].code).toBe('no-person')
  })
  it('too close / too far without a baseline', () => {
    expect(codes(person({ scale: 0.7 }))).toContain('too-close')
    expect(codes(person({ scale: 0.3 }))).toContain('too-far')
  })
  it('head or feet cut off wins over everything else', () => {
    expect(codes(person({ scale: 0.95 }))).toEqual(['cut-off'])
  })
  it('with a baseline: must match the baseline size within 6%', () => {
    const target = { scale: 0.5, ankleX: 0.5 }
    expect(codes(person({ scale: 0.52 }), { target })).toEqual([])
    expect(codes(person({ scale: 0.56 }), { target })).toContain('too-close')
    expect(codes(person({ scale: 0.45 }), { target })).toContain('too-far')
  })
  it('camera height from where the hip is in the picture', () => {
    expect(codes(person({ hipY: 0.36 }))).toContain('cam-low')
    expect(codes(person({ hipY: 0.64 }))).toContain('cam-high')
    expect(codes(person({ hipY: 0.53 }))).toEqual([])
  })
  it('camera height is not judged while the phone is tilted', () => {
    const c = codes(person({ hipY: 0.36 }), { tilt: { roll: 0, pitch: 8 } })
    expect(c).toContain('phone-tilt')
    expect(c).not.toContain('cam-low')
    expect(c[0]).toBe('phone-tilt')
  })
  it('a straight phone is fine', () => {
    expect(codes(person(), { tilt: { roll: 1, pitch: -2 } })).toEqual([])
  })
  it('sideways: tells me which way to step, for the view I stand in', () => {
    const hint = (view: 'right' | 'left' | 'front' | 'back', x: number) =>
      setupHints({ lm: person({ x, shoulderSpan: view === 'front' || view === 'back' ? 0.25 : 0 }), view, aspect: 9 / 16 }).find((h) => h.code === 'off-centre')!.say
    expect(hint('right', 0.3)).toMatch(/forward/)   // facing picture-right, must move right
    expect(hint('right', 0.7)).toMatch(/backward/)
    expect(hint('left', 0.3)).toMatch(/backward/)
    expect(hint('front', 0.3)).toMatch(/your left/)
    expect(hint('back', 0.3)).toMatch(/your right/)
  })
  it('side view: asks me to turn if both shoulders show', () => {
    expect(codes(person({ shoulderSpan: 0.2 }))).toContain('turn')
    expect(codes(person({ shoulderSpan: 0.05 }))).toEqual([])
  })
  it('front view: asks me to face the camera if I stand sideways', () => {
    expect(setupHints({ lm: person({ shoulderSpan: 0.02 }), view: 'front', aspect: 9 / 16 }).map((h) => h.code)).toContain('turn')
    expect(setupHints({ lm: person({ shoulderSpan: 0.25 }), view: 'front', aspect: 9 / 16 })).toEqual([])
  })
  it('measure returns size and position', () => {
    const m = measure(person({ scale: 0.5, x: 0.4 }), 'right')!
    expect(m.scale).toBeCloseTo(0.5)
    expect(m.ankleX).toBeCloseTo(0.4)
    expect(measure([], 'right')).toBeNull()
  })
  it('rough distance: bigger in the picture = closer', () => {
    const near = roughDistanceM(0.6, 178)
    const far = roughDistanceM(0.42, 178)
    expect(near).toBeLessThan(far)
    expect(far).toBeGreaterThan(2.5)
    expect(far).toBeLessThan(3.1)
  })
})
