import type { Pt } from '../src/lib/geometry'
import { LM } from '../src/lib/metrics'

/** 33 empty landmarks. */
export const blank = (): Pt[] => Array.from({ length: 33 }, () => ({ x: 0, y: 0 }))

/**
 * A side-view stick figure in pixels. Body is 178 cm, 5 px per cm.
 * Ear-to-ankle = 0.89 * 178 cm = 158.42 cm = 792.1 px.
 * `fwd` = +1 faces image-right. Offsets are forward distances in cm from the ankle.
 */
export function sideFigure(o: { fwd?: 1 | -1; side?: 'right' | 'left'; ear?: number; shoulder?: number; hip?: number; knee?: number } = {}): Pt[] {
  const fwd = o.fwd ?? 1
  const r = (o.side ?? 'right') === 'right'
  const px = 5
  const ankleX = 500
  const ankleY = 900
  const earY = ankleY - 0.89 * 178 * px
  const lm = blank()
  const set = (i: number, cmFwd: number, y: number) => (lm[i] = { x: ankleX + fwd * cmFwd * px, y })
  set(r ? LM.rAnkle : LM.lAnkle, 0, ankleY)
  set(r ? LM.rHeel : LM.lHeel, -5, ankleY + 20)
  set(r ? LM.rToe : LM.lToe, 15, ankleY + 20)
  set(r ? LM.rKnee : LM.lKnee, o.knee ?? 0, ankleY - 45 * px)
  set(r ? LM.rHip : LM.lHip, o.hip ?? 0, ankleY - 90 * px)
  set(r ? LM.rShoulder : LM.lShoulder, o.shoulder ?? 0, earY + 20 * px)
  set(r ? LM.rEar : LM.lEar, o.ear ?? 0, earY)
  return lm
}

/** Front-view figure. Image-left is the person's right (as in a real front photo). */
export function frontFigure(o: { rShoulderUpCm?: number; rHipUpCm?: number; shiftRightCm?: number; headTiltRightDeg?: number; back?: boolean } = {}): Pt[] {
  const px = 5
  const cx = 500
  const ankleY = 900
  const earY = ankleY - 0.89 * 178 * px
  const side = o.back ? -1 : 1 // front: right side at smaller x
  const lm = blank()
  const R = (half: number) => cx - side * half
  const L = (half: number) => cx + side * half
  const shift = -side * (o.shiftRightCm ?? 0) * px
  lm[LM.rAnkle] = { x: R(60), y: ankleY }
  lm[LM.lAnkle] = { x: L(60), y: ankleY }
  lm[LM.rHip] = { x: R(70) + shift, y: ankleY - 90 * px - (o.rHipUpCm ?? 0) * px }
  lm[LM.lHip] = { x: L(70) + shift, y: ankleY - 90 * px }
  lm[LM.rShoulder] = { x: R(100) + shift, y: earY + 20 * px - (o.rShoulderUpCm ?? 0) * px }
  lm[LM.lShoulder] = { x: L(100) + shift, y: earY + 20 * px }
  const half = 40
  const dy = Math.tan(((o.headTiltRightDeg ?? 0) * Math.PI) / 180) * half
  lm[LM.rEar] = { x: R(half) + shift, y: earY + dy }
  lm[LM.lEar] = { x: L(half) + shift, y: earY - dy }
  return lm
}
