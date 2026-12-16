// Small SVG chart: values over time, grey noise band around the baseline, dashed trend line.
import { linearFit } from '../lib/geometry'

interface Props {
  points: { date: string; value: number }[]
  noise: number
  unit: string
  /** value the band is centred on (default: first point) */
  center?: number
}

export function LineChart({ points, noise, unit, center }: Props) {
  if (!points.length) return null
  const W = 340, H = 150, L = 38, R = 10, T = 12, B = 22
  const base = center ?? points[0].value
  const vals = points.map((p) => p.value)
  let lo = Math.min(...vals, base - noise)
  let hi = Math.max(...vals, base + noise)
  const pad = (hi - lo) * 0.15 || 1
  lo -= pad
  hi += pad
  const t = points.map((p) => new Date(p.date).getTime())
  const t0 = t[0]
  const span = t[t.length - 1] - t0 || 1
  const x = (ms: number) => (points.length === 1 ? (L + W - R) / 2 : L + ((ms - t0) / span) * (W - L - R))
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const fit = points.length >= 3 ? linearFit(t.map((ms) => (ms - t0) / 6048e5), vals) : null
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img">
      <rect x={L} y={y(base + noise)} width={W - L - R} height={Math.max(1, y(base - noise) - y(base + noise))} fill="#8a98a3" opacity={0.22} />
      <line x1={L} x2={W - R} y1={y(base)} y2={y(base)} stroke="#8a98a3" strokeDasharray="3 4" strokeWidth={1} />
      {fit && <line x1={x(t0)} y1={y(fit.intercept)} x2={x(t[t.length - 1])} y2={y(fit.intercept + fit.slope * (span / 6048e5))} stroke="#4fd1a5" strokeWidth={1.5} strokeDasharray="6 4" opacity={0.9} />}
      <polyline fill="none" stroke="#e8eef2" strokeWidth={2} points={points.map((p, i) => `${x(t[i])},${y(p.value)}`).join(' ')} />
      {points.map((p, i) => (
        <circle key={i} cx={x(t[i])} cy={y(p.value)} r={4} fill={Math.abs(p.value - base) > noise ? '#e8eef2' : '#8a98a3'} stroke="#0f1418" strokeWidth={1.5} />
      ))}
      <text x={L - 5} y={y(hi - pad) + 4} fontSize={10} fill="#8a98a3" textAnchor="end">{(hi - pad).toFixed(1)}</text>
      <text x={L - 5} y={y(lo + pad) + 4} fontSize={10} fill="#8a98a3" textAnchor="end">{(lo + pad).toFixed(1)}</text>
      <text x={L} y={H - 6} fontSize={10} fill="#8a98a3">{day(points[0].date)}</text>
      {points.length > 1 && <text x={W - R} y={H - 6} fontSize={10} fill="#8a98a3" textAnchor="end">{day(points[points.length - 1].date)}</text>}
      <text x={W - R} y={T + 2} fontSize={11} fill="#e8eef2" textAnchor="end" fontWeight={700}>{vals[vals.length - 1].toFixed(1)}{unit}</text>
    </svg>
  )
}
