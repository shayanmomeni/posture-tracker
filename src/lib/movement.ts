// Movement tests from live video (squat, forward bend). Pure functions, unit tested.
// One phone camera only sees 2D, so treat the results as a helper, not as truth.
import { angleFromVertical, jointAngle, mid, type Pt } from './geometry'
import { EAR_TO_ANKLE_RATIO, LM } from './metrics'

export type Side = 'left' | 'right'
export type Light = 'good' | 'warn' | 'bad'
export const LIGHT_COLOR: Record<Light, string> = { good: '#4fd1a5', warn: '#ffd24d', bad: '#ff5d5d' }

const vis = (p: Pt | undefined) => p?.v ?? 1

/** Which side of the body faces the camera (the better visible one). */
export function nearSide(lm: Pt[]): Side {
  const l = vis(lm[LM.lHip]) + vis(lm[LM.lKnee]) + vis(lm[LM.lAnkle]) + vis(lm[LM.lShoulder])
  const r = vis(lm[LM.rHip]) + vis(lm[LM.rKnee]) + vis(lm[LM.rAnkle]) + vis(lm[LM.rShoulder])
  return r >= l ? 'right' : 'left'
}

export function sidePoints(lm: Pt[], side: Side) {
  const r = side === 'right'
  return {
    ear: lm[r ? LM.rEar : LM.lEar], shoulder: lm[r ? LM.rShoulder : LM.lShoulder], hip: lm[r ? LM.rHip : LM.lHip],
    knee: lm[r ? LM.rKnee : LM.lKnee], ankle: lm[r ? LM.rAnkle : LM.lAnkle], heel: lm[r ? LM.rHeel : LM.lHeel],
    toe: lm[r ? LM.rToe : LM.lToe], finger: lm[r ? 20 : 19], wrist: lm[r ? LM.rWrist : LM.lWrist],
  }
}

export interface SquatSideFrame {
  /** hip-knee-ankle angle: 180 = standing */
  kneeAngle: number
  /** torso lean from vertical, degrees (always +) */
  torsoLean: number
  /** how far the hip is below (+) or above (−) the knee, as a share of thigh length */
  hipBelowKnee: number
  /** heel height above the toe, as a share of shin length */
  heelUp: number
}

export function squatSideFrame(lm: Pt[], side: Side): SquatSideFrame {
  const p = sidePoints(lm, side)
  const thigh = Math.hypot(p.hip.x - p.knee.x, p.hip.y - p.knee.y) || 1
  const shin = Math.hypot(p.knee.x - p.ankle.x, p.knee.y - p.ankle.y) || 1
  return {
    kneeAngle: jointAngle(p.hip, p.knee, p.ankle),
    torsoLean: Math.abs(angleFromVertical(p.hip, p.shoulder, 1)),
    hipBelowKnee: (p.hip.y - p.knee.y) / thigh,
    heelUp: (p.toe.y - p.heel.y) / shin,
  }
}

export type Depth = 'above parallel' | 'parallel' | 'below parallel'
export const depthOf = (hipBelowKnee: number): Depth => (hipBelowKnee > 0.12 ? 'below parallel' : hipBelowKnee > -0.12 ? 'parallel' : 'above parallel')
export const leanLight = (deg: number): Light => (deg < 45 ? 'good' : deg < 60 ? 'warn' : 'bad')
export const HEEL_LIFT_LIMIT = 0.07

export interface SquatSideResult {
  reps: number
  depth: Depth
  torsoLean: number
  heelsLift: boolean
  /** index of the deepest frame */
  bottomIndex: number
}

/**
 * Follows a squat over many frames.
 * Standing frames (knee > 160°) set the heel reference. The deepest frame gives the result.
 */
export class SquatSideTracker {
  frames = 0
  reps = 0
  private down = false
  private heelRef: number[] = []
  private best: { f: SquatSideFrame; i: number } | null = null
  private maxHeelRise = 0

  push(f: SquatSideFrame): void {
    const i = this.frames++
    if (!Number.isFinite(f.kneeAngle)) return
    if (f.kneeAngle > 160) {
      if (this.heelRef.length < 30) this.heelRef.push(f.heelUp)
      if (this.down) {
        this.down = false
        this.reps++
      }
    }
    if (f.kneeAngle < 120) this.down = true
    if (f.kneeAngle < 140 && this.heelRef.length) this.maxHeelRise = Math.max(this.maxHeelRise, f.heelUp - this.ref())
    if (!this.best || f.kneeAngle < this.best.f.kneeAngle) this.best = { f, i }
  }

  private ref(): number {
    const s = this.heelRef.slice().sort((a, b) => a - b)
    return s.length ? s[Math.floor(s.length / 2)] : 0
  }

  /** live heel rise against standing, as a share of shin length */
  heelRise(f: SquatSideFrame): number {
    return this.heelRef.length ? f.heelUp - this.ref() : 0
  }

  result(): SquatSideResult | null {
    if (!this.best || this.best.f.kneeAngle > 140) return null
    return {
      reps: this.reps,
      depth: depthOf(this.best.f.hipBelowKnee),
      torsoLean: Math.round(this.best.f.torsoLean),
      heelsLift: this.maxHeelRise > HEEL_LIFT_LIMIT,
      bottomIndex: this.best.i,
    }
  }
}

export interface SquatFrontFrame {
  /** knee distance / ankle distance. Under 1 = knees inside the ankles. */
  kneeToAnkle: number
  /** average knee bend (180 = standing) */
  kneeAngle: number
}

export function squatFrontFrame(lm: Pt[]): SquatFrontFrame {
  const ankle = Math.abs(lm[LM.lAnkle].x - lm[LM.rAnkle].x) || 1e-6
  return {
    kneeToAnkle: Math.abs(lm[LM.lKnee].x - lm[LM.rKnee].x) / ankle,
    kneeAngle: (jointAngle(lm[LM.lHip], lm[LM.lKnee], lm[LM.lAnkle]) + jointAngle(lm[LM.rHip], lm[LM.rKnee], lm[LM.rAnkle])) / 2,
  }
}

/** From the front the knee bend looks smaller (2D), so use hip drop to find the bottom. */
export class SquatFrontTracker {
  private standHipY: number | null = null
  private standRatio: number[] = []
  private minRatio = Infinity
  private maxDrop = 0
  frames = 0
  bottomIndex = 0

  push(lm: Pt[]): void {
    const i = this.frames++
    const hipY = mid(lm[LM.lHip], lm[LM.rHip]).y
    const ankleY = mid(lm[LM.lAnkle], lm[LM.rAnkle]).y
    const leg = ankleY - hipY
    if (this.standHipY == null) this.standHipY = leg
    this.standHipY = Math.max(this.standHipY, leg)
    const drop = 1 - leg / this.standHipY
    const f = squatFrontFrame(lm)
    if (drop < 0.05 && this.standRatio.length < 30) this.standRatio.push(f.kneeToAnkle)
    if (drop > 0.2) this.minRatio = Math.min(this.minRatio, f.kneeToAnkle)
    if (drop > this.maxDrop) {
      this.maxDrop = drop
      this.bottomIndex = i
    }
  }

  liveKneesIn(lm: Pt[]): boolean {
    return squatFrontFrame(lm).kneeToAnkle < 0.85
  }

  result(): { kneesIn: boolean; minRatio: number } | null {
    if (this.maxDrop < 0.2 || !Number.isFinite(this.minRatio)) return null
    return { kneesIn: this.minRatio < 0.85, minRatio: Math.round(this.minRatio * 100) / 100 }
  }
}

/** Forward bend, side view: gap from fingertips to the floor in cm (0 = touching). */
export class BendTracker {
  private cmPerPx: number | null = null
  private floorY: number | null = null
  minGap = Infinity
  frames = 0
  bottomIndex = 0

  constructor(private heightCm: number) {}

  push(lm: Pt[], side: Side): number | null {
    const i = this.frames++
    const p = sidePoints(lm, side)
    const upright = Math.abs(angleFromVertical(p.hip, p.shoulder, 1)) < 15
    if (upright) {
      // standing: learn the scale and the floor height
      this.cmPerPx = (EAR_TO_ANKLE_RATIO * this.heightCm) / Math.abs(p.ankle.y - p.ear.y)
      this.floorY = Math.max(p.heel.y, p.toe.y)
      return null
    }
    if (this.cmPerPx == null || this.floorY == null) return null
    const gap = Math.max(0, (this.floorY - p.finger.y) * this.cmPerPx)
    if (gap < this.minGap) {
      this.minGap = gap
      this.bottomIndex = i
    }
    return gap
  }

  result(): { gap: number } | null {
    return Number.isFinite(this.minGap) ? { gap: Math.round(this.minGap) } : null
  }
}
