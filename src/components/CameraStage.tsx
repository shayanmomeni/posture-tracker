// Live camera with the guide overlays: plumb line, grid, body outline, ghost of the baseline, level.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { toCanvas } from '../lib/image'
import { isLevel, type Tilt } from '../lib/level'
import { isSide, type View } from '../lib/metrics'

export interface CameraHandle {
  grab: () => HTMLCanvasElement | null
  video: () => HTMLVideoElement | null
}

interface Props {
  facing: 'environment' | 'user'
  view?: View
  ghostUrl?: string
  ghostOpacity?: number
  tilt?: Tilt | null
  showLevel?: boolean
  guides?: boolean
  count?: number | null
  countLabel?: string
  flash?: boolean
  maxVh?: number
  onError?: (message: string) => void
  onReady?: () => void
  children?: React.ReactNode
}

export const CameraStage = forwardRef<CameraHandle, Props>(function CameraStage(p, ref) {
  const video = useRef<HTMLVideoElement>(null)
  const [aspect, setAspect] = useState(9 / 16)

  useImperativeHandle(ref, () => ({
    grab: () => {
      const v = video.current
      if (!v || !v.videoWidth) return null
      return toCanvas(v, v.videoWidth, v.videoHeight)
    },
    video: () => video.current,
  }))

  useEffect(() => {
    let stream: MediaStream | null = null
    let stopped = false
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        p.onError?.('This browser does not give camera access.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: p.facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = stream
        await v.play().catch(() => undefined)
      } catch (e) {
        const name = (e as Error).name
        p.onError?.(name === 'NotAllowedError' ? 'Camera permission was denied. Allow the camera in iPhone Settings, or use the photo option below.' : 'The camera did not start. Use the photo option below.')
      }
    }
    void start()
    return () => {
      stopped = true
      stream?.getTracks().forEach((t) => t.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.facing])

  const level = isLevel(p.tilt ?? null)
  const side = p.view ? isSide(p.view) : true
  const maxVh = p.maxVh ?? 66

  return (
    <div className="camwrap" style={{ aspectRatio: `${aspect}`, width: `min(100%, calc(${maxVh}vh * ${aspect}))` }}>
      <video
        ref={video} playsInline muted autoPlay
        onLoadedMetadata={(e) => {
          const v = e.currentTarget
          if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight)
          p.onReady?.()
        }}
      />
      {p.ghostUrl && <img className="ghost" src={p.ghostUrl} alt="" style={{ opacity: p.ghostOpacity ?? 0.3 }} />}
      {p.guides !== false && (
        <svg className="ov" viewBox="0 0 100 100" preserveAspectRatio="none">
          {[20, 40, 60, 80].map((v) => (
            <g key={v} stroke="#fff" strokeOpacity={0.18} strokeWidth={1} vectorEffect="non-scaling-stroke">
              <line x1={v} x2={v} y1={0} y2={100} vectorEffect="non-scaling-stroke" />
              <line y1={v} y2={v} x1={0} x2={100} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          <line x1={50} x2={50} y1={0} y2={100} stroke="#4fd1a5" strokeWidth={2} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
          {/* head and feet lines: stand so you fill the space between them */}
          <line x1={25} x2={75} y1={18} y2={18} stroke="#ffb84d" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <line x1={25} x2={75} y1={84} y2={84} stroke="#ffb84d" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {/* hip height: with a straight phone at hip height, your hip is on this line */}
          <line x1={40} x2={60} y1={50} y2={50} stroke="#ffb84d" strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          {!p.ghostUrl && (
            <g fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={2}>
              <ellipse cx={50} cy={22.5} rx={side ? 4.6 : 4.2} ry={4.5} vectorEffect="non-scaling-stroke" />
              {side ? (
                <path d="M47 28 Q44.5 38 46 50 L46 83 L55 83 L54 50 Q56.5 38 53 28 Z" vectorEffect="non-scaling-stroke" />
              ) : (
                <path d="M40 29 L60 29 L61.5 50 L57.5 50 L57 83 L51 83 L50 55 L49 83 L43 83 L42.5 50 L38.5 50 Z" vectorEffect="non-scaling-stroke" />
              )}
            </g>
          )}
        </svg>
      )}
      <div className="hud">
        {p.showLevel !== false && (
          <span className={'level' + (level ? ' ok' : '')}>
            {p.tilt ? (level ? '✓ Level' : `Tilt ${Math.abs(p.tilt.roll).toFixed(0)}° side · ${Math.abs(p.tilt.pitch).toFixed(0)}° fwd/back`) : 'Level: no sensor'}
          </span>
        )}
      </div>
      {p.count != null && (
        <div className="count">
          {p.count}
          {p.countLabel && <small>{p.countLabel}</small>}
        </div>
      )}
      <div className={'flash' + (p.flash ? ' on' : '')} />
      {p.children}
    </div>
  )
})
