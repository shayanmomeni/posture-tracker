// Progress tab: history list, session detail.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Seg, TopBar } from '../components/ui'
import { baselineOf, db, deleteSession, saveSettings, type Photo } from '../db'
import { fmtDate, useBlobUrl, usePhotos, useSessions, useSettings } from '../hooks'
import { METRICS, VIEW_LABEL, isView, type View } from '../lib/metrics'
import { fmt, noiseFor, signed, unitText } from '../lib/summary'
import { nav } from '../router'
import { Review } from './check/Review'

export function ProgressNav({ value }: { value: 'history' | 'compare' | 'charts' }) {
  return (
    <div className="noprint" style={{ marginBottom: 14 }}>
      <Seg value={value} onChange={(v) => nav(v)} options={[{ value: 'history', label: 'History' }, { value: 'compare', label: 'Compare' }, { value: 'charts', label: 'Charts' }]} />
    </div>
  )
}

export function History() {
  const sessions = useSessions()
  const settings = useSettings()
  if (!sessions || !settings) return null
  const base = baselineOf(sessions, settings)
  return (
    <div className="page">
      <h1>Progress</h1>
      <ProgressNav value="history" />
      <div className="stack">
        <button className="btn" onClick={() => nav('report')}>Weekly report / Copy for Claude</button>
        {!sessions.length && <p className="dim center">No checks yet.</p>}
        {sessions.slice().reverse().map((s) => (
          <a key={s.id} className="card row" href={`#/session/${s.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <Thumb sessionId={s.id!} />
            <div className="grow">
              <b>{fmtDate(s.date)}</b> {s.id === base?.id && <span className="pill good">baseline</span>}
              <div className="small dim">
                {s.mode === 'quick' ? 'Quick' : 'Full'}{s.stickers ? ' · stickers' : ''}
                {s.metrics['right.forwardHead'] != null && <> · forward head {fmt(s.metrics['right.forwardHead'])}°</>}
              </div>
            </div>
            <span className="dim" style={{ fontSize: 24 }}>›</span>
          </a>
        ))}
      </div>
    </div>
  )
}

function Thumb({ sessionId }: { sessionId: number }) {
  const p = useLiveQuery(() => db.photos.where('sessionId').equals(sessionId).first(), [sessionId])
  const url = useBlobUrl(p?.blob)
  return <div style={{ width: 48, height: 72, borderRadius: 8, overflow: 'hidden', background: '#000', flex: 'none' }}>{url && <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
}

function ViewThumb({ p }: { p: Photo }) {
  const url = useBlobUrl(p.blob)
  return (
    <figure style={{ margin: 0, flex: 'none' }}>
      {url && <img src={url} alt={p.view} />}
      <figcaption className="small dim center">{isView(p.view) ? VIEW_LABEL[p.view] : p.view}</figcaption>
    </figure>
  )
}

export function SessionDetail({ id }: { id: number }) {
  const sessions = useSessions()
  const settings = useSettings()
  const photos = usePhotos(id)
  const [edit, setEdit] = useState(false)
  if (!sessions || !settings || !photos) return null
  const s = sessions.find((x) => x.id === id)
  if (!s) return <div className="page"><TopBar title="Check" /><p className="dim">Not found.</p></div>
  const base = baselineOf(sessions, settings)
  const isBase = base?.id === s.id

  if (edit)
    return (
      <div className="page full">
        <TopBar title="Fix points" onBack={() => setEdit(false)} />
        <Review sessionId={id} stickersOn={s.stickers} settings={settings} finishLabel="Save" onDone={() => setEdit(false)}
          onRetake={() => alert('To retake, start a new weekly check.')} />
      </div>
    )

  const firstShots = (['right', 'left', 'front', 'back'] as View[]).map((v) => photos.find((p) => p.view === v)).filter(Boolean) as Photo[]
  return (
    <div className="page">
      <TopBar title={fmtDate(s.date)} right={isBase ? <span className="pill good">baseline</span> : undefined} />
      <div className="stack">
        <div className="thumbs">{firstShots.map((p) => <ViewThumb key={p.id} p={p} />)}</div>
        <div className="card">
          <table className="metrics">
            <thead><tr><th>Metric</th><th>Value</th><th>vs baseline</th></tr></thead>
            <tbody>
              {(['right', 'left', 'front', 'back'] as View[]).flatMap((v) =>
                METRICS.filter((m) => m.views.includes(v) && firstShots.some((p) => p.view === v)).map((m) => {
                  const k = `${v}.${m.key}`
                  const val = s.metrics[k]
                  const b = base?.metrics[k]
                  const d = val != null && b != null ? val - b : null
                  const real = d != null && Math.abs(d) > noiseFor(k, settings)
                  return (
                    <tr key={k}>
                      <td>{m.label} <span className="dim small">· {VIEW_LABEL[v].toLowerCase()}</span></td>
                      <td className="num">{val != null ? fmt(val) + unitText(m.unit) : <span className="dim">not measured</span>}</td>
                      <td className="num" style={{ color: real ? 'var(--text)' : 'var(--dim)' }}>{isBase || d == null ? '–' : signed(d) + unitText(m.unit)}</td>
                    </tr>
                  )
                }),
              )}
            </tbody>
          </table>
          <p className="small dim" style={{ marginTop: 8 }}>Grey = inside the noise limit.</p>
        </div>
        {(s.notes || s.sleepHours != null) && (
          <div className="card small">
            {s.sleepHours != null && <p>Sleep: {s.sleepHours} h{s.trainedYesterday ? ' · trained the day before' : ''}</p>}
            {s.notes && <p style={{ margin: 0 }}>{s.notes}</p>}
          </div>
        )}
        <button className="btn" onClick={() => setEdit(true)}>Fix points / stickers</button>
        {!isBase && <button className="btn" onClick={() => confirm('Use this check as the baseline? All changes are then compared to it.') && saveSettings({ baselineSessionId: id })}>Use as baseline</button>}
        <button className="btn danger" onClick={async () => {
          if (!confirm('Delete this check and its photos?')) return
          await deleteSession(id)
          if (isBase) await saveSettings({ baselineSessionId: undefined })
          nav('history')
        }}>Delete check</button>
      </div>
    </div>
  )
}
