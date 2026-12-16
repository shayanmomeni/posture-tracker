// Compare two checks: side by side, slider, or ghost blend. Photos are auto-aligned by ankle and ear.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Seg } from '../components/ui'
import { baselineOf, db, type Photo, type Session } from '../db'
import { fmtDay, useBlobUrl, useSessions, useSettings } from '../hooks'
import { mid, type Pt } from '../lib/geometry'
import { LM, VIEW_LABEL, metricsForView, type View } from '../lib/metrics'
import { fmt, noiseFor, signed, unitText } from '../lib/summary'
import { ProgressNav } from './Progress'

type Mode = 'side' | 'slider' | 'blend'

/** Ear and ankle reference points (normalized) used to align two photos. */
function anchors(p: Photo): { ear: Pt; ankle: Pt } | null {
  if (p.points.length < 33) return null
  const v = p.view as View
  if (v === 'right') return { ear: p.points[LM.rEar], ankle: p.stickers.ankle ?? p.points[LM.rAnkle] }
  if (v === 'left') return { ear: p.points[LM.lEar], ankle: p.stickers.ankle ?? p.points[LM.lAnkle] }
  return { ear: mid(p.points[LM.lEar], p.points[LM.rEar]), ankle: mid(p.points[LM.lAnkle], p.points[LM.rAnkle]) }
}

/** CSS transform that puts photo b on top of photo a (same body size, same ankle position). */
export function alignTransform(a: Photo | undefined, b: Photo | undefined): string | undefined {
  if (!a || !b) return undefined
  const pa = anchors(a)
  const pb = anchors(b)
  if (!pa || !pb) return undefined
  const s = (pa.ankle.y - pa.ear.y) / (pb.ankle.y - pb.ear.y)
  if (!Number.isFinite(s) || s < 0.5 || s > 2) return undefined
  const tx = (pa.ankle.x - s * pb.ankle.x) * 100
  const ty = (pa.ankle.y - s * pb.ankle.y) * 100
  return `translate(${tx}%, ${ty}%) scale(${s})`
}

function usePhoto(sessionId: number | undefined, view: View): Photo | undefined {
  return useLiveQuery(async () => (sessionId ? db.photos.where('[sessionId+view]').equals([sessionId, view]).first() : undefined), [sessionId, view])
}

function Img({ photo, style, className }: { photo?: Photo; style?: React.CSSProperties; className?: string }) {
  const url = useBlobUrl(photo?.blob)
  return url ? <img src={url} alt="" style={style} className={className} draggable={false} /> : null
}

export function Compare() {
  const sessions = useSessions()
  const settings = useSettings()
  const [view, setView] = useState<View>('right')
  const [mode, setMode] = useState<Mode>('slider')
  const [aId, setAId] = useState<number>()
  const [bId, setBId] = useState<number>()
  const [split, setSplit] = useState(50)
  const [alpha, setAlpha] = useState(0.5)
  const [align, setAlign] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  const base = sessions && settings ? baselineOf(sessions, settings) : undefined
  const latest = sessions?.[sessions.length - 1]
  const prev = sessions && sessions.length > 1 ? sessions[sessions.length - 2] : undefined
  useEffect(() => {
    if (aId == null && base) setAId(base.id)
    if (bId == null && latest) setBId(latest.id)
  }, [base, latest, aId, bId])

  const a = usePhoto(aId, view)
  const b = usePhoto(bId, view)
  const c = usePhoto(prev?.id, view)
  const tB = useMemo(() => (align ? alignTransform(a, b) : undefined), [a, b, align])
  const tC = useMemo(() => (align ? alignTransform(a, c) : undefined), [a, c, align])

  if (!sessions || !settings) return null
  if (sessions.length < 1)
    return <div className="page"><h1>Progress</h1><ProgressNav value="compare" /><p className="dim center">Do a weekly check first.</p></div>

  const sA = sessions.find((s) => s.id === aId)
  const sB = sessions.find((s) => s.id === bId)
  const aspect = a ? a.width / a.height : 9 / 16
  const label = (s?: Session) => (s ? fmtDay(s.date) + (s.id === base?.id ? ' (baseline)' : '') : '')
  const drag = (e: React.PointerEvent) => {
    if (mode !== 'slider' || e.buttons === 0 && e.pointerType === 'mouse') return
    const r = box.current!.getBoundingClientRect()
    setSplit(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)))
  }
  const options = sessions.map((s) => <option key={s.id} value={s.id}>{label(s)}</option>)
  const three = mode === 'side' && prev && prev.id !== aId && prev.id !== bId && c

  return (
    <div className="page">
      <h1>Progress</h1>
      <ProgressNav value="compare" />
      <div className="stack">
        <Seg value={view} onChange={setView} options={(['right', 'left', 'front', 'back'] as View[]).map((v) => ({ value: v, label: VIEW_LABEL[v].replace(' side', '') }))} />
        <div className="row">
          <select value={aId ?? ''} onChange={(e) => setAId(Number(e.target.value))} aria-label="First check">{options}</select>
          <span className="dim">vs</span>
          <select value={bId ?? ''} onChange={(e) => setBId(Number(e.target.value))} aria-label="Second check">{options}</select>
        </div>
        <div className="row">
          <button className="btn small grow" onClick={() => { setAId(base?.id); setBId(latest?.id) }}>Baseline vs latest</button>
          {prev && <button className="btn small grow" onClick={() => { setAId(prev.id); setBId(latest?.id) }}>Last week vs latest</button>}
        </div>
        <Seg value={mode} onChange={setMode} options={[{ value: 'side', label: 'Side by side' }, { value: 'slider', label: 'Slider' }, { value: 'blend', label: 'Ghost blend' }]} />

        {!a || !b ? (
          <p className="dim center">No {VIEW_LABEL[view].toLowerCase()} photo in one of these checks.</p>
        ) : mode === 'side' ? (
          <div className="row" style={{ alignItems: 'flex-start', gap: 6 }}>
            <div className="compare grow" style={{ aspectRatio: `${aspect}` }}><Img photo={a} /><span className="tag" style={{ left: 6 }}>{label(sA)}</span></div>
            {three && <div className="compare grow" style={{ aspectRatio: `${aspect}` }}><Img photo={c} style={{ transform: tC }} /><span className="tag" style={{ left: 6 }}>{label(prev)}</span></div>}
            <div className="compare grow" style={{ aspectRatio: `${aspect}` }}><Img photo={b} style={{ transform: tB }} /><span className="tag" style={{ left: 6 }}>{label(sB)}</span></div>
          </div>
        ) : (
          <>
            <div ref={box} className="compare" style={{ aspectRatio: `${aspect}`, width: `min(100%, calc(68vh * ${aspect}))` }} onPointerDown={drag} onPointerMove={drag}>
              <Img photo={a} />
              <div style={{ position: 'absolute', inset: 0, clipPath: mode === 'slider' ? `inset(0 0 0 ${split}%)` : undefined, opacity: mode === 'blend' ? alpha : 1 }}>
                <Img photo={b} style={{ transform: tB }} />
              </div>
              {mode === 'slider' && <div className="divider" style={{ left: `calc(${split}% - 1px)` }} />}
              <span className="tag" style={{ left: 6 }}>{label(sA)}</span>
              <span className="tag" style={{ right: 6 }}>{label(sB)}</span>
            </div>
            {mode === 'slider' ? <p className="small dim center">Slide your finger left and right over the photo.</p> : (
              <input type="range" min={0} max={1} step={0.05} value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} aria-label="Blend" />
            )}
          </>
        )}
        <Check checked={align} onChange={setAlign}>Auto-align photos (same ankle position and body size)</Check>

        {sA && sB && (
          <div className="card">
            <table className="metrics">
              <thead><tr><th>{VIEW_LABEL[view]}</th><th>{fmtDay(sA.date)}</th><th>{fmtDay(sB.date)}</th><th>Change</th></tr></thead>
              <tbody>
                {metricsForView(view).map((m) => {
                  const k = `${view}.${m.key}`
                  const va = sA.metrics[k]
                  const vb = sB.metrics[k]
                  const d = va != null && vb != null ? vb - va : null
                  const real = d != null && Math.abs(d) > noiseFor(k, settings)
                  const nm = <span className="dim">n/m</span>
                  return (
                    <tr key={k}>
                      <td>{m.label}</td>
                      <td className="num">{va != null ? fmt(va) : nm}</td>
                      <td className="num">{vb != null ? fmt(vb) : nm}</td>
                      <td className="num" style={{ color: real ? 'var(--text)' : 'var(--dim)', fontWeight: real ? 700 : 400 }}>{d != null ? signed(d) + unitText(m.unit) : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="small dim" style={{ marginTop: 8 }}>Grey = inside the noise limit (no real change). n/m = not measured.</p>
          </div>
        )}
      </div>
    </div>
  )
}
