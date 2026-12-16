// Shared capture helpers: detect the pose and save the photo on the phone.
import { db, type Photo } from '../../db'
import { canvasToBlob } from '../../lib/image'
import { fixLeftRight, isView, type View } from '../../lib/metrics'
import { detectImage } from '../../lib/pose'
import type { Tilt } from '../../lib/level'
import type { Pt } from '../../lib/geometry'

export const VIEW_CUE: Record<View, string> = {
  right: 'Right side. Turn so your right side faces the camera.',
  left: 'Left side. Turn so your left side faces the camera.',
  front: 'Front. Face the camera.',
  back: 'Back. Turn your back to the camera.',
}
export const STANCE_CUE = 'March in place 3 steps. Breathe out. Look straight ahead, arms relaxed at your sides. Stand normally. Do not fix your posture.'
export const STANCE_CUE_STICKERS = 'March in place 3 steps. Breathe out. Look straight ahead. Rest your hands on your chest so the hip stickers are visible. Stand normally. Do not fix your posture.'

export const viewsFor = (mode: 'quick' | 'full'): View[] => (mode === 'quick' ? ['right', 'front'] : ['right', 'left', 'front', 'back'])

export async function savePhoto(sessionId: number, view: string, shot: number, canvas: HTMLCanvasElement, tilt?: Tilt | null): Promise<{ found: boolean; error?: string }> {
  let auto: Pt[] = []
  let error: string | undefined
  try {
    auto = await detectImage(canvas)
    if (isView(view)) auto = fixLeftRight(auto, view)
  } catch (e) {
    error = 'Pose detection did not load. You can place the points by hand.'
    console.error(e)
  }
  const photo: Photo = {
    sessionId, view, shot,
    blob: await canvasToBlob(canvas),
    width: canvas.width, height: canvas.height,
    auto, points: auto.map((p) => ({ ...p })), stickers: {}, metrics: {},
    roll: tilt?.roll, pitch: tilt?.pitch,
  }
  await db.photos.add(photo)
  return { found: auto.length > 0, error }
}

/** Starting points to drag when no person was detected. */
export function manualPoints(view: View): Pt[] {
  const pts: Pt[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, v: 0 }))
  const set = (i: number, x: number, y: number) => (pts[i] = { x, y, v: 1 })
  if (view === 'right' || view === 'left') {
    const o = view === 'right' ? 1 : 0 // right landmarks are the even indexes
    const f = view === 'right' ? 1 : -1
    set(7 + o, 0.5, 0.14); set(11 + o, 0.5, 0.24); set(23 + o, 0.5, 0.52)
    set(25 + o, 0.5, 0.72); set(27 + o, 0.5, 0.9); set(29 + o, 0.5 - f * 0.03, 0.93); set(31 + o, 0.5 + f * 0.08, 0.93)
  } else {
    const r = view === 'front' ? -1 : 1 // person's right side: image left in a front photo
    set(8, 0.5 + r * 0.04, 0.14); set(7, 0.5 - r * 0.04, 0.14)
    set(12, 0.5 + r * 0.1, 0.24); set(11, 0.5 - r * 0.1, 0.24)
    set(24, 0.5 + r * 0.06, 0.52); set(23, 0.5 - r * 0.06, 0.52)
    set(28, 0.5 + r * 0.06, 0.9); set(27, 0.5 - r * 0.06, 0.9)
  }
  return pts
}
