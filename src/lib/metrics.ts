// Posture metrics from pose landmarks. Pure functions, unit tested.
import { type Pt, angleFromVertical, dipFromHorizontal, jointAngle, mid, median } from './geometry'

export type View = 'right' | 'left' | 'front' | 'back'
export const VIEW_LABEL: Record<View, string> = {
  right: 'Right side',
  left: 'Left side',
  front: 'Front',
  back: 'Back',
}
export const isSide = (v: View) => v === 'right' || v === 'left'

/** MediaPipe Pose landmark indexes. */
export const LM = {
  nose: 0,
  lEar: 7, rEar: 8,
  lShoulder: 11, rShoulder: 12,
  lElbow: 13, rElbow: 14,
  lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24,
  lKnee: 25, rKnee: 26,
  lAnkle: 27, rAnkle: 28,
  lHeel: 29, rHeel: 30,
  lToe: 31, rToe: 32,
} as const

export type StickerKey = 'asis' | 'psis' | 'c7' | 'acromion' | 'knee' | 'ankle'
export type Stickers = Partial<Record<StickerKey, Pt>>
export const STICKERS: { key: StickerKey; label: string; where: string; color: string }[] = [
  { key: 'asis', label: 'ASIS', where: 'Front hip bone. The hard point at the front of your pelvis, below the belt line.', color: '#ff5d5d' },
  { key: 'psis', label: 'PSIS', where: 'Back hip bone. The small dimple at the back, just above your buttock.', color: '#ffb84d' },
  { key: 'c7', label: 'C7', where: 'The big bone at the base of your neck. Bend your head down: it sticks out.', color: '#c78bff' },
  { key: 'acromion', label: 'Shoulder', where: 'The bony tip on the outside top of your shoulder.', color: '#5db7ff' },
  { key: 'knee', label: 'Knee', where: 'Outside of the knee, at the joint line.', color: '#7be07b' },
  { key: 'ankle', label: 'Ankle', where: 'The outside ankle bone.', color: '#f6f66a' },
]

/** Ear height is about 93% of body height, the ankle bone about 4%. */
export const EAR_TO_ANKLE_RATIO = 0.89

export interface MetricDef {
  key: string
  label: string
  unit: 'deg' | 'cm'
  /** which direction is good */
  better: 'lower' | 'higher' | 'zero'
  views: View[]
  help: string
  needs?: StickerKey[]
}

const SIDE: View[] = ['right', 'left']
const FB: View[] = ['front', 'back']

export const METRICS: MetricDef[] = [
  { key: 'forwardHead', label: 'Forward head (ear–shoulder)', unit: 'deg', better: 'zero', views: SIDE,
    help: 'Angle of the shoulder-to-ear line against vertical. 0° = ear right above the shoulder. Not the same as CVA.' },
  { key: 'cva', label: 'CVA (true craniovertebral angle)', unit: 'deg', better: 'higher', views: SIDE, needs: ['c7'],
    help: 'Angle between horizontal and the C7-to-ear line. Needs the C7 sticker. Higher is better (about 50° or more is typical).' },
  { key: 'shoulderFwd', label: 'Shoulder in front of hip', unit: 'cm', better: 'zero', views: SIDE,
    help: 'How far the shoulder point is in front (+) or behind (−) the hip.' },
  { key: 'pelvicTilt', label: 'Pelvic tilt (ASIS–PSIS)', unit: 'deg', better: 'lower', views: SIDE, needs: ['asis', 'psis'],
    help: 'Angle of the PSIS-to-ASIS line against horizontal. Stickers only. + = front of pelvis tips down (anterior tilt). About 7–15° is typical for men.' },
  { key: 'plumbEar', label: 'Ear from plumb line', unit: 'cm', better: 'zero', views: SIDE,
    help: 'Distance of the ear from the vertical line through the ankle. + = in front.' },
  { key: 'plumbShoulder', label: 'Shoulder from plumb line', unit: 'cm', better: 'zero', views: SIDE,
    help: 'Distance of the shoulder from the vertical line through the ankle. + = in front.' },
  { key: 'plumbHip', label: 'Hip from plumb line', unit: 'cm', better: 'zero', views: SIDE,
    help: 'Distance of the hip from the vertical line through the ankle. + = in front.' },
  { key: 'plumbKnee', label: 'Knee from plumb line', unit: 'cm', better: 'zero', views: SIDE,
    help: 'Distance of the knee from the vertical line through the ankle. + = in front.' },
  { key: 'kneeHyper', label: 'Knee hyperextension', unit: 'deg', better: 'zero', views: SIDE,
    help: '0° = straight leg. + = knee pushed back (hyperextended). − = knee bent.' },
  { key: 'shoulderDiff', label: 'Shoulder height difference', unit: 'cm', better: 'zero', views: FB,
    help: '+ = right shoulder higher. − = left shoulder higher.' },
  { key: 'hipDiff', label: 'Hip height difference', unit: 'cm', better: 'zero', views: FB,
    help: '+ = right hip higher. − = left hip higher.' },
  { key: 'headTilt', label: 'Head tilt', unit: 'deg', better: 'zero', views: FB,
    help: '+ = head tilted to your right. − = to your left.' },
  { key: 'bodyShift', label: 'Body shift', unit: 'cm', better: 'zero', views: FB,
    help: 'How far your shoulders sit to the side of the middle of your feet. + = to your right.' },
]

export const metricsForView = (v: View) => METRICS.filter((m) => m.views.includes(v))
export const metricDef = (fullKey: string): MetricDef | undefined => {
  const key = fullKey.split('.')[1]
  return METRICS.find((m) => m.key === key)
}
export const fullKey = (view: View, key: string) => `${view}.${key}`

export type MetricValues = Record<string, number>

/** Landmark indexes used for a view (these are the points drawn and draggable). */
export function pointsForView(view: View): { idx: number; label: string }[] {
  if (view === 'right')
    return [
      { idx: LM.rEar, label: 'Ear' }, { idx: LM.rShoulder, label: 'Shoulder' }, { idx: LM.rHip, label: 'Hip' },
      { idx: LM.rKnee, label: 'Knee' }, { idx: LM.rAnkle, label: 'Ankle' }, { idx: LM.rHeel, label: 'Heel' }, { idx: LM.rToe, label: 'Toe' },
    ]
  if (view === 'left')
    return [
      { idx: LM.lEar, label: 'Ear' }, { idx: LM.lShoulder, label: 'Shoulder' }, { idx: LM.lHip, label: 'Hip' },
      { idx: LM.lKnee, label: 'Knee' }, { idx: LM.lAnkle, label: 'Ankle' }, { idx: LM.lHeel, label: 'Heel' }, { idx: LM.lToe, label: 'Toe' },
    ]
  return [
    { idx: LM.lEar, label: 'L ear' }, { idx: LM.rEar, label: 'R ear' },
    { idx: LM.lShoulder, label: 'L shoulder' }, { idx: LM.rShoulder, label: 'R shoulder' },
    { idx: LM.lHip, label: 'L hip' }, { idx: LM.rHip, label: 'R hip' },
    { idx: LM.lAnkle, label: 'L ankle' }, { idx: LM.rAnkle, label: 'R ankle' },
  ]
}

/** Lines drawn between landmarks for a view. */
export function bonesForView(view: View): [number, number][] {
  if (view === 'right') return [[LM.rEar, LM.rShoulder], [LM.rShoulder, LM.rHip], [LM.rHip, LM.rKnee], [LM.rKnee, LM.rAnkle], [LM.rHeel, LM.rToe]]
  if (view === 'left') return [[LM.lEar, LM.lShoulder], [LM.lShoulder, LM.lHip], [LM.lHip, LM.lKnee], [LM.lKnee, LM.lAnkle], [LM.lHeel, LM.lToe]]
  return [[LM.lEar, LM.rEar], [LM.lShoulder, LM.rShoulder], [LM.lHip, LM.rHip], [LM.lShoulder, LM.lHip], [LM.rShoulder, LM.rHip], [LM.lHip, LM.lAnkle], [LM.rHip, LM.rAnkle]]
}

/**
 * MediaPipe can mix up left and right when it sees a person from behind.
 * In a front photo your right side is on the image left; in a back photo on the image right.
 * If the labels are the wrong way round, swap them.
 */
export function fixLeftRight(lm: Pt[], view: View): Pt[] {
  if (isSide(view) || lm.length < 33) return lm
  const rightIsImageLeft = lm[LM.rShoulder].x < lm[LM.lShoulder].x
  const ok = view === 'front' ? rightIsImageLeft : !rightIsImageLeft
  if (ok) return lm
  const out = lm.slice()
  // eyes: 1,2,3 = left, 4,5,6 = right. From 7 on: odd = left, even = right.
  for (let i = 1; i <= 3; i++) {
    out[i] = lm[i + 3]
    out[i + 3] = lm[i]
  }
  for (let i = 7; i < 33; i += 2) {
    out[i] = lm[i + 1]
    out[i + 1] = lm[i]
  }
  return out
}

/** +1 when the person faces image-right, -1 when image-left. Uses heel -> toe. */
export function facing(heel: Pt, toe: Pt, view: View): number {
  const d = toe.x - heel.x
  if (Math.abs(d) > 1e-6) return Math.sign(d)
  return view === 'right' ? 1 : -1
}

/**
 * Side view metrics. `lm` = 33 landmarks in pixels.
 * Stickers (if present) replace the matching landmark, because they sit on the real bone.
 */
export function sideMetrics(lm: Pt[], view: 'right' | 'left', heightCm: number, stickers: Stickers = {}): MetricValues {
  const r = view === 'right'
  const ear = lm[r ? LM.rEar : LM.lEar]
  const shoulder = stickers.acromion ?? lm[r ? LM.rShoulder : LM.lShoulder]
  const hip = lm[r ? LM.rHip : LM.lHip]
  const knee = stickers.knee ?? lm[r ? LM.rKnee : LM.lKnee]
  const ankle = stickers.ankle ?? lm[r ? LM.rAnkle : LM.lAnkle]
  const heel = lm[r ? LM.rHeel : LM.lHeel]
  const toe = lm[r ? LM.rToe : LM.lToe]
  const fwd = facing(heel, toe, view)
  const cmPerPx = (EAR_TO_ANKLE_RATIO * heightCm) / Math.abs(ankle.y - ear.y)
  const fwdCm = (p: Pt, ref: Pt) => fwd * (p.x - ref.x) * cmPerPx

  const out: MetricValues = {
    forwardHead: angleFromVertical(shoulder, ear, fwd),
    shoulderFwd: fwdCm(shoulder, hip),
    plumbEar: fwdCm(ear, ankle),
    plumbShoulder: fwdCm(shoulder, ankle),
    plumbHip: fwdCm(hip, ankle),
    plumbKnee: fwdCm(knee, ankle),
    kneeHyper: kneeHyperextension(hip, knee, ankle, fwd),
  }
  // The ear is always in front of C7, and ASIS in front of PSIS.
  // So these two angles do not depend on detecting which way I face.
  if (stickers.c7) out.cva = -dipFromHorizontal(stickers.c7, ear, Math.sign(ear.x - stickers.c7.x) || fwd)
  if (stickers.asis && stickers.psis) out.pelvicTilt = dipFromHorizontal(stickers.psis, stickers.asis, Math.sign(stickers.asis.x - stickers.psis.x) || fwd)
  return out
}

/** 0 = straight. Positive = knee behind the hip-ankle line (hyperextended). Negative = bent. */
export function kneeHyperextension(hip: Pt, knee: Pt, ankle: Pt, fwd: number): number {
  const bend = 180 - jointAngle(hip, knee, ankle)
  // x of the hip-ankle line at the knee's height
  const t = (knee.y - hip.y) / (ankle.y - hip.y || 1)
  const lineX = hip.x + t * (ankle.x - hip.x)
  const kneeIsBehind = fwd * (knee.x - lineX) < 0
  return kneeIsBehind ? bend : -bend
}

/** Front or back view metrics. `lm` must already be passed through fixLeftRight. */
export function frontMetrics(lm: Pt[], heightCm: number): MetricValues {
  const lEar = lm[LM.lEar], rEar = lm[LM.rEar]
  const lSh = lm[LM.lShoulder], rSh = lm[LM.rShoulder]
  const lHip = lm[LM.lHip], rHip = lm[LM.rHip]
  const lAn = lm[LM.lAnkle], rAn = lm[LM.rAnkle]
  const ears = mid(lEar, rEar)
  const ankles = mid(lAn, rAn)
  const cmPerPx = (EAR_TO_ANKLE_RATIO * heightCm) / Math.abs(ankles.y - ears.y)
  // +1 if the person's right side is on the image right (back view), else -1
  const toRight = Math.sign(rSh.x - lSh.x) || 1
  return {
    shoulderDiff: (lSh.y - rSh.y) * cmPerPx,
    hipDiff: (lHip.y - rHip.y) * cmPerPx,
    headTilt: (Math.atan2(rEar.y - lEar.y, Math.abs(lEar.x - rEar.x)) * 180) / Math.PI,
    bodyShift: toRight * (mid(lSh, rSh).x - ankles.x) * cmPerPx,
  }
}

export function computeMetrics(lm: Pt[], view: View, heightCm: number, stickers: Stickers = {}): MetricValues {
  if (lm.length < 33) return {}
  const raw = isSide(view) ? sideMetrics(lm, view as 'right' | 'left', heightCm, stickers) : frontMetrics(fixLeftRight(lm, view), heightCm)
  const out: MetricValues = {}
  for (const [k, v] of Object.entries(raw)) if (Number.isFinite(v)) out[k] = v
  return out
}

/** Median of each metric over several shots. A metric must exist in at least one shot. */
export function medianMetrics(shots: MetricValues[]): MetricValues {
  const keys = new Set(shots.flatMap((s) => Object.keys(s)))
  const out: MetricValues = {}
  for (const k of keys) {
    const m = median(shots.map((s) => s[k]).filter((v) => v !== undefined))
    if (Number.isFinite(m)) out[k] = m
  }
  return out
}

/** Body size in the photo (ear to ankle, as a share of image height). Used to check you stand at the same distance. */
export function bodyScale(lm: Pt[], view: View, imgH: number): number {
  if (lm.length < 33) return NaN
  const ear = view === 'left' ? lm[LM.lEar] : view === 'right' ? lm[LM.rEar] : mid(lm[LM.lEar], lm[LM.rEar])
  const ankle = view === 'left' ? lm[LM.lAnkle] : view === 'right' ? lm[LM.rAnkle] : mid(lm[LM.lAnkle], lm[LM.rAnkle])
  return Math.abs(ankle.y - ear.y) / imgH
}

const VIEWS: View[] = ['right', 'left', 'front', 'back']
export const isView = (v: string): v is View => (VIEWS as string[]).includes(v)

export interface PhotoLike {
  view: string
  width: number
  height: number
  /** normalized 0..1 */
  points: Pt[]
  stickers: Stickers
}

/** Metrics of one photo. Points are stored normalized, so convert to pixels first. */
export function photoMetrics(p: PhotoLike, heightCm: number): MetricValues {
  if (!isView(p.view) || p.points.length < 33) return {}
  const px = (q: Pt): Pt => ({ x: q.x * p.width, y: q.y * p.height })
  const stickers: Stickers = {}
  for (const [k, v] of Object.entries(p.stickers ?? {})) if (v) stickers[k as StickerKey] = px(v)
  return computeMetrics(p.points.map(px), p.view, heightCm, stickers)
}

/** Median per view over all its shots. Keys look like "right.forwardHead". */
export function sessionMetrics(photos: PhotoLike[], heightCm: number): MetricValues {
  const out: MetricValues = {}
  for (const view of VIEWS) {
    const shots = photos.filter((p) => p.view === view).map((p) => photoMetrics(p, heightCm)).filter((m) => Object.keys(m).length)
    if (!shots.length) continue
    for (const [k, v] of Object.entries(medianMetrics(shots))) out[fullKey(view, k)] = v
  }
  return out
}
