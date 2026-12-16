import { describe, expect, it } from 'vitest'
import { LM } from '../src/lib/metrics'
import { BendTracker, SquatFrontTracker, SquatSideTracker, depthOf, leanLight, nearSide, squatFrontFrame, squatSideFrame } from '../src/lib/movement'
import { blank, frontFigure, sideFigure } from './helpers'

/** Side-view squat pose. depth 0 = standing, 1 = deep. */
function squatPose(depth: number, o: { heelLiftPx?: number; leanDeg?: number } = {}) {
  const lm = blank()
  const ankle = { x: 500, y: 900 }
  const shin = 200, thigh = 220, torso = 260
  const shinAngle = (depth * 35 * Math.PI) / 180 // knee moves forward
  const knee = { x: ankle.x + Math.sin(shinAngle) * shin, y: ankle.y - Math.cos(shinAngle) * shin }
  const thighAngle = (depth * 110 * Math.PI) / 180 // 0 = vertical, 90 = parallel
  const hip = { x: knee.x - Math.sin(thighAngle) * thigh, y: knee.y - Math.cos(thighAngle) * thigh }
  const lean = ((o.leanDeg ?? depth * 40) * Math.PI) / 180
  const shoulder = { x: hip.x + Math.sin(lean) * torso, y: hip.y - Math.cos(lean) * torso }
  lm[LM.rAnkle] = ankle; lm[LM.rKnee] = knee; lm[LM.rHip] = hip; lm[LM.rShoulder] = shoulder
  lm[LM.rEar] = { x: shoulder.x, y: shoulder.y - 100 }
  lm[LM.rToe] = { x: ankle.x + 80, y: ankle.y + 30 }
  lm[LM.rHeel] = { x: ankle.x - 25, y: ankle.y + 28 - (o.heelLiftPx ?? 0) }
  return lm
}

describe('squat, side view', () => {
  it('standing frame', () => {
    const f = squatSideFrame(squatPose(0), 'right')
    expect(f.kneeAngle).toBeCloseTo(180, 0)
    expect(f.torsoLean).toBeCloseTo(0, 0)
  })
  it('torso lean angle is measured', () => {
    expect(squatSideFrame(squatPose(1, { leanDeg: 50 }), 'right').torsoLean).toBeCloseTo(50, 4)
  })
  it('depth labels', () => {
    expect(depthOf(0.3)).toBe('below parallel')
    expect(depthOf(0)).toBe('parallel')
    expect(depthOf(-0.4)).toBe('above parallel')
    expect(depthOf(squatSideFrame(squatPose(1), 'right').hipBelowKnee)).toBe('below parallel')
    expect(depthOf(squatSideFrame(squatPose(0.5), 'right').hipBelowKnee)).toBe('above parallel')
  })
  it('lean colours', () => {
    expect(leanLight(30)).toBe('good')
    expect(leanLight(50)).toBe('warn')
    expect(leanLight(70)).toBe('bad')
  })
  const runSquats = (reps: number, o: { heelLiftPx?: number } = {}) => {
    const t = new SquatSideTracker()
    for (let i = 0; i < 10; i++) t.push(squatSideFrame(squatPose(0), 'right'))
    for (let r = 0; r < reps; r++) {
      for (let d = 0; d <= 1.0001; d += 0.1) t.push(squatSideFrame(squatPose(d, { heelLiftPx: d > 0.5 ? o.heelLiftPx : 0 }), 'right'))
      for (let d = 1; d >= -0.0001; d -= 0.1) t.push(squatSideFrame(squatPose(Math.max(0, d)), 'right'))
    }
    return t
  }
  it('counts reps and reads the deepest frame', () => {
    const r = runSquats(3).result()!
    expect(r.reps).toBe(3)
    expect(r.depth).toBe('below parallel')
    expect(r.torsoLean).toBe(40)
    expect(r.heelsLift).toBe(false)
  })
  it('detects heel lift', () => {
    expect(runSquats(2, { heelLiftPx: 30 }).result()!.heelsLift).toBe(true)
  })
  it('a tiny heel wobble is not a heel lift', () => {
    expect(runSquats(2, { heelLiftPx: 5 }).result()!.heelsLift).toBe(false)
  })
  it('no squat = no result', () => {
    const t = new SquatSideTracker()
    for (let i = 0; i < 20; i++) t.push(squatSideFrame(squatPose(0), 'right'))
    expect(t.result()).toBeNull()
  })
  it('picks the visible side', () => {
    const lm = blank().map((p) => ({ ...p, v: 0.2 }))
    for (const i of [LM.lHip, LM.lKnee, LM.lAnkle, LM.lShoulder]) lm[i].v = 0.9
    expect(nearSide(lm)).toBe('left')
  })
})

describe('squat, front view', () => {
  const pose = (drop: number, kneeHalf: number) => {
    const lm = frontFigure()
    const ankleY = lm[LM.lAnkle].y
    const leg = ankleY - lm[LM.lHip].y
    for (const i of [LM.lHip, LM.rHip]) lm[i] = { ...lm[i], y: ankleY - leg * (1 - drop) }
    lm[LM.lKnee] = { x: 500 + kneeHalf, y: ankleY - 200 }
    lm[LM.rKnee] = { x: 500 - kneeHalf, y: ankleY - 200 }
    return lm
  }
  it('knee/ankle ratio', () => {
    expect(squatFrontFrame(pose(0, 60)).kneeToAnkle).toBeCloseTo(1, 5)
  })
  it('knees out = fine', () => {
    const t = new SquatFrontTracker()
    for (let i = 0; i < 5; i++) t.push(pose(0, 60))
    for (let d = 0; d <= 0.5; d += 0.05) t.push(pose(d, 60 + d * 80))
    expect(t.result()!.kneesIn).toBe(false)
  })
  it('knees falling in is detected', () => {
    const t = new SquatFrontTracker()
    for (let i = 0; i < 5; i++) t.push(pose(0, 60))
    for (let d = 0; d <= 0.5; d += 0.05) t.push(pose(d, 60 - d * 50))
    const r = t.result()!
    expect(r.kneesIn).toBe(true)
    expect(r.minRatio).toBeLessThan(0.85)
  })
  it('no squat = no result', () => {
    const t = new SquatFrontTracker()
    for (let i = 0; i < 5; i++) t.push(pose(0.02, 40))
    expect(t.result()).toBeNull()
  })
})

describe('forward bend', () => {
  it('measures the fingertip-to-floor gap in cm', () => {
    const t = new BendTracker(178)
    const stand = sideFigure()
    stand[20] = { x: 500, y: 500 }
    expect(t.push(stand, 'right')).toBeNull()
    // bent: shoulder far in front of the hip, fingers 12 cm (60 px) above the floor (floor = heel/toe y = 920)
    const bent = sideFigure()
    bent[LM.rShoulder] = { x: bent[LM.rHip].x + 300, y: bent[LM.rHip].y + 20 }
    bent[20] = { x: 700, y: 920 - 60 }
    expect(t.push(bent, 'right')).toBeCloseTo(12, 4)
    const lower = bent.map((p) => ({ ...p }))
    lower[20] = { x: 700, y: 925 }
    expect(t.push(lower, 'right')).toBe(0)
    expect(t.result()!.gap).toBe(0)
  })
  it('no standing frame first = no number', () => {
    const t = new BendTracker(178)
    const bent = sideFigure()
    bent[LM.rShoulder] = { x: bent[LM.rHip].x + 300, y: bent[LM.rHip].y + 20 }
    expect(t.push(bent, 'right')).toBeNull()
    expect(t.result()).toBeNull()
  })
})
