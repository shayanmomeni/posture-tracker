// A photo with draggable points and a zoom loupe (your finger does not hide the point).
import { useEffect, useRef, useState } from 'react'

export interface EditPoint {
  id: string
  x: number // 0..1
  y: number // 0..1
  label: string
  color: string
}

interface Props {
  url: string
  width: number
  height: number
  points: EditPoint[]
  lines?: [string, string][]
  /** vertical helper line (0..1), e.g. the plumb line through the ankle */
  plumbX?: number
  onMove?: (id: string, x: number, y: number) => void
  onTap?: (x: number, y: number) => void
  maxVh?: number
  showLabels?: boolean
}

const GRAB_PX = 44
const ZOOM = 4
const MOVE_PX = 6

export function PointEditor({ url, width, height, points, lines = [], plumbX, onMove, onTap, maxVh = 62, showLabels = true }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const loupe = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id?: string; px: number; py: number; x0: number; y0: number; tapX: number; tapY: number; moved: boolean } | null>(null)
  const [active, setActive] = useState<{ id?: string; x: number; y: number } | null>(null)

  const vbH = (1000 * height) / width
  const byId = new Map(points.map((p) => [p.id, p]))

  // draw the loupe
  useEffect(() => {
    const c = loupe.current
    const im = img.current
    if (!c || !im || !active || !im.naturalWidth) return
    const size = 264
    c.width = size
    c.height = size
    const ctx = c.getContext('2d')!
    const rect = box.current!.getBoundingClientRect()
    const srcSize = (132 / ZOOM) * (im.naturalWidth / rect.width)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, size, size)
    ctx.drawImage(im, active.x * im.naturalWidth - srcSize / 2, active.y * im.naturalHeight - srcSize / 2, srcSize, srcSize, 0, 0, size, size)
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(size / 2, size / 2 - 26); ctx.lineTo(size / 2, size / 2 - 6)
    ctx.moveTo(size / 2, size / 2 + 6); ctx.lineTo(size / 2, size / 2 + 26)
    ctx.moveTo(size / 2 - 26, size / 2); ctx.lineTo(size / 2 - 6, size / 2)
    ctx.moveTo(size / 2 + 6, size / 2); ctx.lineTo(size / 2 + 26, size / 2)
    ctx.stroke()
  }, [active])

  const norm = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r }
  }

  const down = (e: React.PointerEvent) => {
    const { x, y, r } = norm(e)
    let best: EditPoint | null = null
    let bestD = GRAB_PX
    if (onMove)
      for (const p of points) {
        const d = Math.hypot((p.x - x) * r.width, (p.y - y) * r.height)
        if (d < bestD) {
          bestD = d
          best = p
        }
      }
    box.current!.setPointerCapture(e.pointerId)
    drag.current = { id: best?.id, px: e.clientX, py: e.clientY, x0: best?.x ?? x, y0: best?.y ?? y, tapX: x, tapY: y, moved: false }
    // In "tap to place" mode a short tap places a sticker, even next to another point.
    // The point is only grabbed when the finger really moves.
    if (best && !onTap) setActive({ id: best.id, x: best.x, y: best.y })
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) < MOVE_PX) return
    d.moved = true
    if (!d.id) return
    const r = box.current!.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, d.x0 + (e.clientX - d.px) / r.width))
    const y = Math.min(1, Math.max(0, d.y0 + (e.clientY - d.py) / r.height))
    setActive({ id: d.id, x, y })
    onMove?.(d.id, x, y)
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    setActive(null)
    if (d && !d.moved && onTap) onTap(Math.min(1, Math.max(0, d.tapX)), Math.min(1, Math.max(0, d.tapY)))
  }
  const cancel = () => {
    drag.current = null
    setActive(null)
  }

  return (
    <div
      ref={box} className="editor"
      style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, calc(${maxVh}vh * ${width / height}))` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
    >
      <img ref={img} src={url} alt="" draggable={false} />
      <svg viewBox={`0 0 1000 ${vbH}`} preserveAspectRatio="none">
        {plumbX != null && <line x1={plumbX * 1000} x2={plumbX * 1000} y1={0} y2={vbH} stroke="#fff" strokeWidth={3} strokeDasharray="14 12" opacity={0.75} />}
        {lines.map(([a, b]) => {
          const p = byId.get(a)
          const q = byId.get(b)
          if (!p || !q) return null
          return <line key={a + b} x1={p.x * 1000} y1={p.y * vbH} x2={q.x * 1000} y2={q.y * vbH} stroke="#4fd1a5" strokeWidth={5} opacity={0.85} />
        })}
        {points.map((p) => (
          <g key={p.id}>
            <circle cx={p.x * 1000} cy={p.y * vbH} r={active?.id === p.id ? 22 : 15} fill={p.color} fillOpacity={active?.id === p.id ? 0.25 : 0.9} stroke="#000" strokeWidth={3} />
            <circle cx={p.x * 1000} cy={p.y * vbH} r={3} fill="#000" />
            {showLabels && (
              <text x={p.x * 1000 + 24} y={p.y * vbH + 9} fontSize={28} fontWeight={700} fill="#fff" stroke="#000" strokeWidth={5} paintOrder="stroke">{p.label}</text>
            )}
          </g>
        ))}
      </svg>
      {active && <canvas ref={loupe} className="loupe" style={active.x > 0.5 ? { left: 8 } : { right: 8 }} />}
    </div>
  )
}
