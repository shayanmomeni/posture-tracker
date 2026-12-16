// Is the phone standing straight? Uses the motion sensor (gravity).
import { useEffect, useState } from 'react'

export interface Tilt {
  /** sideways tilt in degrees (0 = straight) */
  roll: number
  /** forward/back tilt in degrees (0 = straight up) */
  pitch: number
}

/** Pure: tilt from gravity, for a phone held upright in portrait. */
export function tiltFromGravity(ax: number, ay: number, az: number): Tilt {
  const inPlane = Math.hypot(ax, ay) || 1e-9
  return {
    roll: (Math.atan(ax / (Math.abs(ay) || 1e-9)) * 180) / Math.PI,
    pitch: (Math.atan(az / inPlane) * 180) / Math.PI,
  }
}

export const isLevel = (t: Tilt | null, limit = 2) => !!t && Math.abs(t.roll) <= limit && Math.abs(t.pitch) <= limit

type MotionPerm = { requestPermission?: () => Promise<'granted' | 'denied'> }

/** iOS needs a tap before it gives motion data. Returns true if allowed. */
export async function askMotionPermission(): Promise<boolean> {
  const DM = (window as unknown as { DeviceMotionEvent?: MotionPerm }).DeviceMotionEvent
  if (!DM) return false
  if (typeof DM.requestPermission === 'function') {
    try {
      return (await DM.requestPermission()) === 'granted'
    } catch {
      return false
    }
  }
  return true
}

export function useTilt(active: boolean): Tilt | null {
  const [tilt, setTilt] = useState<Tilt | null>(null)
  useEffect(() => {
    if (!active) return
    let last = 0
    let smooth: Tilt | null = null
    const on = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity
      if (!g || g.x == null || g.y == null || g.z == null) return
      const t = tiltFromGravity(g.x, g.y, g.z)
      smooth = smooth ? { roll: smooth.roll * 0.8 + t.roll * 0.2, pitch: smooth.pitch * 0.8 + t.pitch * 0.2 } : t
      const now = performance.now()
      if (now - last > 120) {
        last = now
        setTilt(smooth)
      }
    }
    window.addEventListener('devicemotion', on)
    return () => window.removeEventListener('devicemotion', on)
  }, [active])
  return tilt
}
