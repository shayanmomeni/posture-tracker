import { describe, expect, it } from 'vitest'
import { LM, bodyScale, computeMetrics, fixLeftRight, frontMetrics, kneeHyperextension, medianMetrics, sideMetrics } from '../src/lib/metrics'
import { frontFigure, sideFigure } from './helpers'

const H = 178
const atan = (opp: number, adj: number) => (Math.atan2(opp, adj) * 180) / Math.PI

describe('side view', () => {
  it('perfect posture gives zeros', () => {
    const m = sideMetrics(sideFigure(), 'right', H)
    expect(m.forwardHead).toBeCloseTo(0)
    expect(m.plumbEar).toBeCloseTo(0)
    expect(m.plumbShoulder).toBeCloseTo(0)
    expect(m.plumbHip).toBeCloseTo(0)
    expect(m.plumbKnee).toBeCloseTo(0)
    expect(m.shoulderFwd).toBeCloseTo(0)
    expect(Math.abs(m.kneeHyper)).toBeCloseTo(0)
    expect(m.cva).toBeUndefined()
    expect(m.pelvicTilt).toBeUndefined()
  })

  it('forward head: ear 5.4 cm in front of the shoulder, 20 cm above = 15.1°', () => {
    const m = sideMetrics(sideFigure({ ear: 5.4 }), 'right', H)
    expect(m.forwardHead).toBeCloseTo(atan(5.4, 20), 4)
    expect(m.forwardHead).toBeGreaterThan(15)
    expect(m.plumbEar).toBeCloseTo(5.4, 4)
  })

  it('gives the same numbers when facing the other way', () => {
    const a = sideMetrics(sideFigure({ ear: 8, shoulder: 3, hip: 2, knee: -1, fwd: 1 }), 'right', H)
    const b = sideMetrics(sideFigure({ ear: 8, shoulder: 3, hip: 2, knee: -1, fwd: -1 }), 'right', H)
    for (const k of Object.keys(a)) expect(b[k]).toBeCloseTo(a[k], 6)
  })

  it('left view uses the left landmarks', () => {
    const m = sideMetrics(sideFigure({ side: 'left', fwd: -1, ear: 6, shoulder: 2 }), 'left', H)
    expect(m.plumbEar).toBeCloseTo(6, 4)
    expect(m.plumbShoulder).toBeCloseTo(2, 4)
    expect(m.forwardHead).toBeCloseTo(atan(4, 20), 4)
  })

  it('distances are in cm and do not depend on camera distance', () => {
    const near = sideFigure({ ear: 7, shoulder: 4, hip: 3 })
    const far = near.map((p) => ({ x: p.x * 0.5 + 123, y: p.y * 0.5 + 40 }))
    const a = sideMetrics(near, 'right', H)
    const b = sideMetrics(far, 'right', H)
    for (const k of Object.keys(a)) expect(b[k]).toBeCloseTo(a[k], 6)
    expect(a.plumbHip).toBeCloseTo(3, 4)
    expect(a.shoulderFwd).toBeCloseTo(1, 4)
  })

  it('knee: pushed back = hyperextension (+), in front = bent (−)', () => {
    const back = sideMetrics(sideFigure({ knee: -3 }), 'right', H)
    const bent = sideMetrics(sideFigure({ knee: 3 }), 'right', H)
    expect(back.kneeHyper).toBeGreaterThan(0)
    expect(bent.kneeHyper).toBeLessThan(0)
    expect(back.kneeHyper).toBeCloseTo(2 * atan(3, 45), 4)
    expect(bent.kneeHyper).toBeCloseTo(-back.kneeHyper, 6)
  })

  it('knee helper is 0 for a straight leg', () => {
    expect(Math.abs(kneeHyperextension({ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 0, y: 100 }, 1))).toBeCloseTo(0)
  })

  it('pelvic tilt from ASIS/PSIS stickers', () => {
    const lm = sideFigure()
    const hip = lm[LM.rHip]
    const dy = Math.tan((13 * Math.PI) / 180) * 80
    const stickers = { psis: { x: hip.x - 40, y: hip.y - 60 }, asis: { x: hip.x + 40, y: hip.y - 60 + dy } }
    expect(sideMetrics(lm, 'right', H, stickers).pelvicTilt).toBeCloseTo(13, 5)
    // posterior tilt: ASIS higher than PSIS
    const post = { psis: stickers.psis, asis: { x: hip.x + 40, y: hip.y - 60 - dy } }
    expect(sideMetrics(lm, 'right', H, post).pelvicTilt).toBeCloseTo(-13, 5)
  })

  it('pelvic tilt is the same when facing left', () => {
    const lm = sideFigure({ fwd: -1 })
    const hip = lm[LM.rHip]
    const dy = Math.tan((9 * Math.PI) / 180) * 80
    const stickers = { psis: { x: hip.x + 40, y: hip.y - 60 }, asis: { x: hip.x - 40, y: hip.y - 60 + dy } }
    expect(sideMetrics(lm, 'right', H, stickers).pelvicTilt).toBeCloseTo(9, 5)
  })

  it('CVA from the C7 sticker: 50° case', () => {
    const lm = sideFigure({ ear: 6 })
    const ear = lm[LM.rEar]
    const dx = 50
    const c7 = { x: ear.x - dx, y: ear.y + Math.tan((50 * Math.PI) / 180) * dx }
    expect(sideMetrics(lm, 'right', H, { c7 }).cva).toBeCloseTo(50, 5)
  })

  it('more forward head = smaller CVA', () => {
    const c7 = { x: 480, y: 250 }
    const a = sideMetrics(sideFigure({ ear: 4 }), 'right', H, { c7 }).cva
    const b = sideMetrics(sideFigure({ ear: 10 }), 'right', H, { c7 }).cva
    expect(b).toBeLessThan(a)
  })

  it('pelvic tilt and CVA do not depend on the detected facing direction', () => {
    const lm = sideFigure({ fwd: 1 })
    // wrong foot direction on purpose: toe behind the heel
    lm[LM.rToe] = { x: lm[LM.rHeel].x - 50, y: lm[LM.rHeel].y }
    const hip = lm[LM.rHip]
    const dy = Math.tan((13 * Math.PI) / 180) * 80
    const ear = lm[LM.rEar]
    const stickers = {
      psis: { x: hip.x - 40, y: hip.y - 60 }, asis: { x: hip.x + 40, y: hip.y - 60 + dy },
      c7: { x: ear.x - 50, y: ear.y + Math.tan((50 * Math.PI) / 180) * 50 },
    }
    const m = sideMetrics(lm, 'right', H, stickers)
    expect(m.pelvicTilt).toBeCloseTo(13, 5)
    expect(m.cva).toBeCloseTo(50, 5)
  })

  it('stickers replace the matching landmark', () => {
    const lm = sideFigure()
    const sh = lm[LM.rShoulder]
    const m = sideMetrics(lm, 'right', H, { acromion: { x: sh.x + 25, y: sh.y } })
    expect(m.plumbShoulder).toBeCloseTo(5, 4)
  })
})

describe('front and back view', () => {
  it('symmetric body gives zeros', () => {
    const m = frontMetrics(frontFigure(), H)
    for (const v of Object.values(m)) expect(Math.abs(v)).toBeCloseTo(0)
  })
  it('right shoulder 2 cm higher = +2', () => {
    expect(frontMetrics(frontFigure({ rShoulderUpCm: 2 }), H).shoulderDiff).toBeCloseTo(2, 4)
    expect(frontMetrics(frontFigure({ rShoulderUpCm: -1.5 }), H).shoulderDiff).toBeCloseTo(-1.5, 4)
  })
  it('right hip 1 cm higher = +1', () => {
    expect(frontMetrics(frontFigure({ rHipUpCm: 1 }), H).hipDiff).toBeCloseTo(1, 4)
  })
  it('head tilt to the right = +', () => {
    expect(frontMetrics(frontFigure({ headTiltRightDeg: 4 }), H).headTilt).toBeCloseTo(4, 4)
    expect(frontMetrics(frontFigure({ headTiltRightDeg: -4 }), H).headTilt).toBeCloseTo(-4, 4)
  })
  it('body shift to my right = +, in front and back photos', () => {
    expect(frontMetrics(frontFigure({ shiftRightCm: 2 }), H).bodyShift).toBeCloseTo(2, 4)
    expect(frontMetrics(frontFigure({ shiftRightCm: 2, back: true }), H).bodyShift).toBeCloseTo(2, 4)
    expect(frontMetrics(frontFigure({ shiftRightCm: -3, back: true }), H).bodyShift).toBeCloseTo(-3, 4)
  })
  it('back photo gives the same signs as the front photo', () => {
    const o = { rShoulderUpCm: 2, rHipUpCm: 1, headTiltRightDeg: 3, shiftRightCm: 1 }
    const f = frontMetrics(frontFigure(o), H)
    const b = frontMetrics(frontFigure({ ...o, back: true }), H)
    for (const k of Object.keys(f)) expect(b[k]).toBeCloseTo(f[k], 5)
  })
})

describe('left/right fix', () => {
  it('swaps labels when MediaPipe mixes them up in a back photo', () => {
    const good = frontFigure({ rShoulderUpCm: 2, back: true })
    // simulate the mix-up: every left/right pair is swapped
    const mixed = fixLeftRight(good, 'front') // 'front' rule sees it as wrong and swaps
    expect(mixed[LM.rShoulder]).toEqual(good[LM.lShoulder])
    const repaired = fixLeftRight(mixed, 'back')
    expect(repaired[LM.rShoulder]).toEqual(good[LM.rShoulder])
    expect(computeMetrics(mixed, 'back', H).shoulderDiff).toBeCloseTo(2, 4)
  })
  it('leaves a correct front photo alone', () => {
    const f = frontFigure()
    expect(fixLeftRight(f, 'front')).toBe(f)
  })
  it('swaps eyes correctly (1-3 with 4-6)', () => {
    const f = frontFigure({ back: true })
    f[1] = { x: 1, y: 1 }
    f[4] = { x: 4, y: 4 }
    const s = fixLeftRight(f, 'front')
    expect(s[1]).toEqual({ x: 4, y: 4 })
    expect(s[4]).toEqual({ x: 1, y: 1 })
  })
})

describe('helpers', () => {
  it('median of 3 shots removes one bad detection', () => {
    const m = medianMetrics([{ forwardHead: 14 }, { forwardHead: 14.4 }, { forwardHead: 31 }])
    expect(m.forwardHead).toBe(14.4)
  })
  it('median keeps a metric that only some shots have', () => {
    expect(medianMetrics([{ a: 1 }, { a: 3, pelvicTilt: 12 }]).pelvicTilt).toBe(12)
  })
  it('computeMetrics returns nothing without a person', () => {
    expect(computeMetrics([], 'right', H)).toEqual({})
  })
  it('body scale', () => {
    expect(bodyScale(sideFigure(), 'right', 1000)).toBeCloseTo(0.7921, 3)
  })
})
