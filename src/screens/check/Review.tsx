// Review step: see the detected points, drag to fix, place stickers.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PointEditor, type EditPoint } from '../../components/PointEditor'
import { db, getSettings, saveSettings, type Photo, type Settings } from '../../db'
import { useBlobUrl } from '../../hooks'
import { blobToCanvas } from '../../lib/image'
import {
  LM, METRICS, STICKERS, VIEW_LABEL, bodyScale, bonesForView, isSide, isView, medianMetrics, metricsForView, photoMetrics, pointsForView, sessionMetrics,
  type StickerKey, type View,
} from '../../lib/metrics'
import { snapToSticker, trackSticker, type Pixels } from '../../lib/stickers'
import { fmt, unitText } from '../../lib/summary'
import { manualPoints } from './capture'

interface Props {
  sessionId: number
  stickersOn: boolean
  settings: Settings
  onRetake: (view: View) => void
  onDone: () => void
  finishLabel?: string
}

const ORDER: View[] = ['right', 'left', 'front', 'back']

export function Review({ sessionId, stickersOn, settings, onRetake, onDone, finishLabel = 'Save check' }: Props) {
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [basePhotos, setBasePhotos] = useState<Photo[]>([])
  const [viewIdx, setViewIdx] = useState(0)
  const [shotIdx, setShotIdx] = useState(0)
  const [sel, setSel] = useState<StickerKey | null>(null)
  const [busy, setBusy] = useState(false)
  const pixels = useRef(new Map<number, Pixels>())
  const stickerInfo = useRef(new Map<string, { color: [number, number, number]; area: number }>())

  useEffect(() => {
    void (async () => {
      const all = (await db.photos.where('sessionId').equals(sessionId).toArray()).filter((p) => isView(p.view))
      all.sort((a, b) => ORDER.indexOf(a.view as View) - ORDER.indexOf(b.view as View) || a.shot - b.shot)
      setPhotos(all)
      if (settings.baselineSessionId && settings.baselineSessionId !== sessionId)
        setBasePhotos(await db.photos.where('sessionId').equals(settings.baselineSessionId).toArray())
    })()
  }, [sessionId, settings.baselineSessionId])

  const views = useMemo(() => ORDER.filter((v) => photos?.some((p) => p.view === v)), [photos])
  const view = views[Math.min(viewIdx, views.length - 1)]
  const shots = useMemo(() => photos?.filter((p) => p.view === view) ?? [], [photos, view])
  const photo = shots[Math.min(shotIdx, shots.length - 1)]
  const url = useBlobUrl(photo?.blob)
  const side = view ? isSide(view) : false
  const showStickers = stickersOn && side

  useEffect(() => {
    pixels.current.clear()
    setShotIdx(0)
    setSel(showStickers ? 'asis' : null)
    window.scrollTo(0, 0)
  }, [view, showStickers])

  if (!photos) return <p className="dim center">Loading…</p>
  if (!photos.length || !view || !photo)
    return (
      <div className="card stack">
        <p>No photos in this check.</p>
        <button className="btn" onClick={() => onRetake('right')}>Take photos</button>
      </div>
    )

  const patch = (id: number, fn: (p: Photo) => Photo) => setPhotos((ps) => ps!.map((p) => (p.id === id ? fn(p) : p)))

  const getPixels = async (p: Photo): Promise<Pixels> => {
    const hit = pixels.current.get(p.id!)
    if (hit) return hit
    const c = await blobToCanvas(p.blob)
    const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height)
    const px = { data: d.data, width: c.width, height: c.height }
    pixels.current.set(p.id!, px)
    return px
  }

  const placeSticker = async (x: number, y: number) => {
    if (!sel) return
    const key = sel
    const px = await getPixels(photo)
    const snap = snapToSticker(px, { x: x * px.width, y: y * px.height })
    const pt = { x: snap.point.x / px.width, y: snap.point.y / px.height }
    patch(photo.id!, (p) => ({ ...p, stickers: { ...p.stickers, [key]: pt } }))
    if (snap.snapped) {
      stickerInfo.current.set(key, { color: snap.color, area: snap.area })
      // find the same sticker in the other photos of this view
      for (const other of shots) {
        if (other.id === photo.id || other.stickers[key]) continue
        const opx = await getPixels(other)
        const found = trackSticker(opx, { x: pt.x * opx.width, y: pt.y * opx.height }, snap.color, snap.area)
        const q = found ? { x: found.x / opx.width, y: found.y / opx.height } : pt
        patch(other.id!, (p) => ({ ...p, stickers: { ...p.stickers, [key]: q } }))
      }
    }
    const next = STICKERS.find((s) => s.key !== key && !photo.stickers[s.key])
    setSel(next ? next.key : null)
  }

  const points: EditPoint[] = []
  if (photo.points.length >= 33)
    for (const p of pointsForView(view)) points.push({ id: `l:${p.idx}`, x: photo.points[p.idx].x, y: photo.points[p.idx].y, label: p.label, color: '#4fd1a5' })
  if (showStickers)
    for (const s of STICKERS) {
      const pt = photo.stickers[s.key]
      if (pt) points.push({ id: `s:${s.key}`, x: pt.x, y: pt.y, label: s.label, color: s.color })
    }
  const lines: [string, string][] = bonesForView(view).map(([a, b]) => [`l:${a}`, `l:${b}`])
  if (showStickers) lines.push(['s:psis', 's:asis'], ['s:c7', `l:${view === 'right' ? LM.rEar : LM.lEar}`])
  // plumb line: through the ankle (side views) or the middle of both ankles (front / back)
  const anklePt = photo.points.length < 33 ? null
    : side ? (photo.stickers.ankle ?? photo.points[view === 'right' ? LM.rAnkle : LM.lAnkle])
    : { x: (photo.points[LM.lAnkle].x + photo.points[LM.rAnkle].x) / 2, y: 0 }

  const onMove = (id: string, x: number, y: number) => {
    const [kind, key] = id.split(':')
    if (kind === 'l') patch(photo.id!, (p) => ({ ...p, points: p.points.map((q, i) => (i === Number(key) ? { ...q, x, y } : q)) }))
    else patch(photo.id!, (p) => ({ ...p, stickers: { ...p.stickers, [key]: { x, y } } }))
  }

  const perShot = shots.map((p) => photoMetrics(p, settings.heightCm))
  const med = medianMetrics(perShot.filter((m) => Object.keys(m).length))
  const cur = photoMetrics(photo, settings.heightCm)

  // capture quality warnings
  const warnings: string[] = []
  if (photo.points.length < 33) warnings.push('No person was found in this photo. Place the points by hand, delete this photo, or retake.')
  else {
    const keyPts = pointsForView(view).map((p) => photo.auto[p.idx]).filter(Boolean)
    if (photo.auto.length && keyPts.some((p) => p.y < 0.01 || p.y > 0.99 || p.x < 0.01 || p.x > 0.99)) warnings.push('Part of your body may be outside the photo. Step back a little next time.')
    const base = basePhotos.find((b) => b.view === view && b.points.length >= 33)
    if (base) {
      const a = bodyScale(photo.points, view, 1)
      const b = bodyScale(base.points, view, 1)
      if (Math.abs(a / b - 1) > 0.08) warnings.push(`You look ${a > b ? 'bigger' : 'smaller'} than in the baseline photo (${Math.round((a / b - 1) * 100)}%). Check the distance to the camera. Angles are still OK, cm values are corrected by your height.`)
    }
  }
  if (photo.roll != null && (Math.abs(photo.roll) > 2 || Math.abs(photo.pitch ?? 0) > 3)) warnings.push(`The phone was tilted (${Math.abs(photo.roll).toFixed(0)}° sideways, ${Math.abs(photo.pitch ?? 0).toFixed(0)}° forward/back). A tilted phone changes the angles.`)

  const persistView = async () => {
    for (const p of shots) await db.photos.update(p.id!, { points: p.points, stickers: p.stickers, metrics: photoMetrics(p, settings.heightCm) })
  }

  const finish = async () => {
    setBusy(true)
    for (const p of photos) await db.photos.update(p.id!, { points: p.points, stickers: p.stickers, metrics: photoMetrics(p, settings.heightCm) })
    await db.sessions.update(sessionId, { metrics: sessionMetrics(photos, settings.heightCm), complete: true })
    const s = await getSettings()
    if (!s.baselineSessionId || !(await db.sessions.get(s.baselineSessionId))) await saveSettings({ baselineSessionId: sessionId })
    onDone()
  }

  const next = async () => {
    await persistView()
    if (viewIdx < views.length - 1) setViewIdx(viewIdx + 1)
    else await finish()
  }

  const removeShot = async () => {
    if (!confirm('Delete this photo from the check?')) return
    await db.photos.delete(photo.id!)
    setPhotos((ps) => ps!.filter((p) => p.id !== photo.id))
    setShotIdx(0)
  }

  const missingStickers = showStickers ? STICKERS.filter((s) => !photo.stickers[s.key]) : []

  return (
    <div className="stack">
      <div className="row">
        <h2 className="grow">{VIEW_LABEL[view]} <span className="dim small">({viewIdx + 1} of {views.length})</span></h2>
        <button className="btn small" onClick={() => onRetake(view)}>Retake</button>
      </div>
      {shots.length > 1 && (
        <div className="seg">
          {shots.map((s, i) => (
            <button key={s.id} className={i === shotIdx ? 'on' : ''} onClick={() => setShotIdx(i)}>Photo {i + 1}</button>
          ))}
        </div>
      )}
      {warnings.map((w) => <div key={w} className="note small">{w}</div>)}
      {url && (
        <PointEditor
          url={url} width={photo.width} height={photo.height} points={points} lines={lines}
          plumbX={anklePt?.x} onMove={onMove} onTap={showStickers && sel ? placeSticker : undefined}
        />
      )}
      <p className="small dim center">Drag a point if it is in the wrong place. A zoom circle shows the exact spot.</p>

      {showStickers && (
        <div className="card stack">
          <h3>Stickers</h3>
          <p className="small dim">{sel ? `Tap the ${STICKERS.find((s) => s.key === sel)!.label} sticker on the photo.` : missingStickers.length ? 'Pick a sticker below, then tap it on the photo.' : 'All stickers placed. Drag to adjust. Check photos 2 and 3 too.'}</p>
          <div className="row wrap">
            {STICKERS.map((s) => (
              <button key={s.key} className="btn small" style={{ border: `2px solid ${sel === s.key ? s.color : 'transparent'}`, opacity: photo.stickers[s.key] ? 0.6 : 1 }} onClick={() => setSel(sel === s.key ? null : s.key)}>
                <span style={{ width: 12, height: 12, borderRadius: 6, background: s.color, display: 'inline-block' }} /> {s.label}{photo.stickers[s.key] ? ' ✓' : ''}
              </button>
            ))}
          </div>
          {!photo.stickers.asis || !photo.stickers.psis ? <p className="small dim">Without ASIS and PSIS, pelvic tilt is shown as “not measured”.</p> : null}
        </div>
      )}

      <div className="row">
        {photo.points.length < 33 ? (
          <button className="btn grow" onClick={() => patch(photo.id!, (p) => ({ ...p, points: manualPoints(view) }))}>Place points by hand</button>
        ) : (
          photo.auto.length >= 33 && <button className="btn small grow" onClick={() => patch(photo.id!, (p) => ({ ...p, points: p.auto.map((q) => ({ ...q })) }))}>Reset points</button>
        )}
        {shots.length > 1 && <button className="btn small danger grow" onClick={removeShot}>Delete photo</button>}
      </div>

      <div className="card">
        <table className="metrics">
          <thead>
            <tr><th>Metric</th><th>This photo</th><th>Median of {shots.length}</th></tr>
          </thead>
          <tbody>
            {metricsForView(view).map((m) => {
              const needs = m.needs && (!stickersOn || m.needs.some((k) => !photo.stickers[k]))
              return (
                <tr key={m.key}>
                  <td>{m.label}</td>
                  <td className="num">{cur[m.key] != null ? fmt(cur[m.key]) + unitText(m.unit) : needs ? <span className="dim">not measured</span> : '–'}</td>
                  <td className="num"><b>{med[m.key] != null ? fmt(med[m.key]) + unitText(m.unit) : <span className="dim">{m.needs ? 'not measured' : '–'}</span>}</b></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {METRICS.length > 0 && <p className="small dim" style={{ marginTop: 8 }}>The app uses the median. One bad photo does not change the result.</p>}
      </div>

      <button className="btn primary big" disabled={busy} onClick={next}>{viewIdx < views.length - 1 ? `Next: ${VIEW_LABEL[views[viewIdx + 1]]}` : finishLabel}</button>
      {viewIdx > 0 && <button className="btn ghost" onClick={() => setViewIdx(viewIdx - 1)}>Back to {VIEW_LABEL[views[viewIdx - 1]]}</button>}
    </div>
  )
}
