// MediaPipe Pose Landmarker, running on the phone. Photos never leave the device.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Pt } from './geometry'

const base = import.meta.env.BASE_URL
let fileset: Promise<Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>> | null = null
const cache = new Map<string, Promise<PoseLandmarker>>()

let forceCpu = false

async function create(model: 'heavy' | 'full', mode: 'IMAGE' | 'VIDEO'): Promise<PoseLandmarker> {
  fileset ??= FilesetResolver.forVisionTasks(`${base}wasm`)
  const fs = await fileset
  const opts = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: `${base}models/pose_landmarker_${model}.task`, delegate },
    runningMode: mode,
    numPoses: 1,
    minPoseDetectionConfidence: 0.4,
    minPosePresenceConfidence: 0.4,
  })
  if (!forceCpu) {
    try {
      return await PoseLandmarker.createFromOptions(fs, opts('GPU'))
    } catch {
      /* fall through to CPU */
    }
  }
  return await PoseLandmarker.createFromOptions(fs, opts('CPU'))
}

function get(model: 'heavy' | 'full', mode: 'IMAGE' | 'VIDEO'): Promise<PoseLandmarker> {
  const key = `${model}-${mode}`
  let p = cache.get(key)
  if (!p) {
    p = create(model, mode)
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p
}

/** Some phones start the GPU path fine but fail when detecting. Then switch to CPU for good. */
function useCpuFromNowOn(): void {
  forceCpu = true
  for (const p of cache.values()) void p.then((l) => l.close()).catch(() => undefined)
  cache.clear()
}

/** Load the photo model early so the first detection is fast. */
export const warmUp = () => get('heavy', 'IMAGE').then(() => undefined)

/** Detect one person in a still image. Returns 33 normalized points, or [] if nobody was found. */
export async function detectImage(source: HTMLCanvasElement | HTMLImageElement | ImageBitmap): Promise<Pt[]> {
  let res
  try {
    res = (await get('heavy', 'IMAGE')).detect(source)
  } catch (e) {
    if (forceCpu) throw e
    useCpuFromNowOn()
    res = (await get('heavy', 'IMAGE')).detect(source)
  }
  const lm = res.landmarks?.[0]
  if (!lm) return []
  return lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 0 }))
}

/** Detect in a live video frame (lighter model, for the movement camera). */
export async function videoDetector(): Promise<(video: HTMLVideoElement, tMs: number) => Pt[]> {
  let lmk = await get('full', 'VIDEO')
  let failures = 0
  return (video, tMs) => {
    let res
    try {
      res = lmk.detectForVideo(video, tMs)
    } catch (e) {
      // after a few failed frames on the GPU path, rebuild on CPU
      if (!forceCpu && ++failures >= 3) {
        useCpuFromNowOn()
        void get('full', 'VIDEO').then((l) => (lmk = l))
      }
      throw e
    }
    const lm = res.landmarks?.[0]
    return lm ? lm.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 0 })) : []
  }
}
