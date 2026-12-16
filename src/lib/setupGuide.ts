// Live setup guide: looks at the camera picture and says what to change.
// No tape measure needed. Pure functions, unit tested.
import type { Pt } from './geometry'
import type { Tilt } from './level'
import { LM, isSide, type View } from './metrics'

export type HintCode = 'no-person' | 'cut-off' | 'phone-tilt' | 'too-close' | 'too-far' | 'cam-low' | 'cam-high' | 'off-centre' | 'turn'

export interface Hint {
  code: HintCode
  /** short text for the screen */
  text: string
  /** sentence for the voice */
  say: string
}

/** Where the body was in the baseline photo (all normalized 0..1). */
export interface Target {
  scale: number
  ankleX: number
}

export interface GuideInput {
  /** 33 landmarks, normalized 0..1 ([] = nobody found) */
  lm: Pt[]
  view: View
  /** picture width / height */
  aspect: number
  tilt?: Tilt | null
  target?: Target | null
}

/** Without a baseline: ear-to-ankle should be 42–60% of the picture height (about 2–3 m with the main camera). */
export const SCALE_MIN = 0.42
export const SCALE_MAX = 0.6

function body(lm: Pt[], view: View) {
  const two = (a: number, b: number): Pt => ({ x: (lm[a].x + lm[b].x) / 2, y: (lm[a].y + lm[b].y) / 2 })
  if (view === 'right') return { ear: lm[LM.rEar], hip: lm[LM.rHip], ankle: lm[LM.rAnkle], foot: Math.max(lm[LM.rHeel].y, lm[LM.rToe].y) }
  if (view === 'left') return { ear: lm[LM.lEar], hip: lm[LM.lHip], ankle: lm[LM.lAnkle], foot: Math.max(lm[LM.lHeel].y, lm[LM.lToe].y) }
  return { ear: two(LM.lEar, LM.rEar), hip: two(LM.lHip, LM.rHip), ankle: two(LM.lAnkle, LM.rAnkle), foot: Math.max(lm[LM.lHeel].y, lm[LM.rHeel].y, lm[LM.lToe].y, lm[LM.rToe].y) }
}

/** Body size and position in the live picture. Null if nobody is seen. */
export function measure(lm: Pt[], view: View): { scale: number; ankleX: number; hipY: number } | null {
  if (lm.length < 33) return null
  const b = body(lm, view)
  return { scale: Math.abs(b.ankle.y - b.ear.y), ankleX: b.ankle.x, hipY: b.hip.y }
}

/** "Step to your left" etc: turns a move in the picture into a move for the person, for the view they stand in. */
function sideways(view: View, towardImageRight: boolean): string {
  if (view === 'front') return towardImageRight ? 'Take a small step to your left.' : 'Take a small step to your right.'
  if (view === 'back') return towardImageRight ? 'Take a small step to your right.' : 'Take a small step to your left.'
  if (view === 'right') return towardImageRight ? 'Take a small step forward.' : 'Take a small step backward.'
  return towardImageRight ? 'Take a small step backward.' : 'Take a small step forward.'
}

/** All problems, most important first. Empty list = the setup is good. */
export function setupHints(g: GuideInput): Hint[] {
  const out: Hint[] = []
  const tilt = g.tilt
  const tilted = !!tilt && (Math.abs(tilt.pitch) > 3 || Math.abs(tilt.roll) > 2)
  if (tilted) out.push({ code: 'phone-tilt', text: 'Phone is not straight', say: 'The phone is not standing straight. Fix the phone first.' })
  if (g.lm.length < 33) {
    out.push({ code: 'no-person', text: 'I cannot see you', say: 'I cannot see you. Stand in front of the camera.' })
    return out
  }
  const b = body(g.lm, g.view)
  const scale = Math.abs(b.ankle.y - b.ear.y)
  if (b.ear.y < 0.05 || b.foot > 0.97) {
    out.push({ code: 'cut-off', text: b.ear.y < 0.05 ? 'Head is cut off' : 'Feet are cut off', say: 'Part of you is outside the picture. Step back from the camera.' })
    return out
  }
  // distance: same size as the baseline, or inside the default range
  if (g.target) {
    const r = scale / g.target.scale
    if (r > 1.06) out.push({ code: 'too-close', text: `Too close (${Math.round((r - 1) * 100)}% bigger than baseline)`, say: 'You are too close. Move a little away from the camera.' })
    else if (r < 0.94) out.push({ code: 'too-far', text: `Too far (${Math.round((1 - r) * 100)}% smaller than baseline)`, say: 'You are too far. Move a little closer to the camera.' })
  } else if (scale > SCALE_MAX) out.push({ code: 'too-close', text: 'Too close', say: 'You are too close. Step back from the camera.' })
  else if (scale < SCALE_MIN) out.push({ code: 'too-far', text: 'Too far', say: 'You are too far. Come closer to the camera.' })

  // camera height: a straight phone looks at the picture centre. At hip height, the hip is in the middle.
  if (!tilted) {
    if (b.hip.y < 0.42) out.push({ code: 'cam-low', text: 'Camera is too low', say: 'The camera is too low. Raise it to hip height.' })
    else if (b.hip.y > 0.58) out.push({ code: 'cam-high', text: 'Camera is too high', say: 'The camera is too high. Lower it to hip height.' })
  }

  const wantX = g.target?.ankleX ?? 0.5
  const limit = g.target ? 0.05 : 0.08
  const x = g.target ? b.ankle.x : b.hip.x
  if (Math.abs(x - wantX) > limit) out.push({ code: 'off-centre', text: 'Not in the right spot (sideways)', say: sideways(g.view, x < wantX) })

  // is the body turned the right way? shoulder width compared with body height
  const span = (Math.abs(g.lm[LM.lShoulder].x - g.lm[LM.rShoulder].x) * g.aspect) / (scale || 1)
  if (isSide(g.view) && span > 0.13) out.push({ code: 'turn', text: 'Turn more to the side', say: 'Turn a little more, so your side faces the camera.' })
  if (!isSide(g.view) && span < 0.16) out.push({ code: 'turn', text: g.view === 'front' ? 'Face the camera' : 'Turn your back to the camera', say: g.view === 'front' ? 'Turn to face the camera.' : 'Turn your back to the camera.' })
  return out
}

/**
 * Very rough camera distance in metres, from the body size in the picture.
 * Assumes the iPhone main rear camera (about 68° along the long side of the video).
 * The real lens can differ, so this is only a guide, never used in the metrics.
 */
export function roughDistanceM(scale: number, heightCm: number, longSideFovDeg = 68): number {
  const visibleCm = (0.89 * heightCm) / scale
  return visibleCm / (2 * Math.tan((longSideFovDeg * Math.PI) / 360)) / 100
}
