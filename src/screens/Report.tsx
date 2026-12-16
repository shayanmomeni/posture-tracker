// Weekly report: simple words, photos, export for my physio and for Claude.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Disclaimer, SaveButton, TopBar } from '../components/ui'
import { baselineOf, db, today, type Photo } from '../db'
import { fmtDate, useBlobUrl, useSessions, useSettings } from '../hooks'
import { blobToCanvas, canvasToBlob, saveFile } from '../lib/image'
import { VIEW_LABEL, type View } from '../lib/metrics'
import { STATUS_COLOR } from '../lib/noise'
import { renderReport } from '../lib/report'
import { allMetricLines, buildClaudeExport, streak, testLines } from '../lib/summary'
import { adherence28, doneDaySet } from './Exercises'

const FOOT = 'Made with Posture Tracker (personal app). Photo measurements from one phone camera: angles about ±3°, distances about ±1 cm. Grey = change inside the noise limit. Not a medical device, not a diagnosis.'

function Pic({ p, label }: { p: Photo; label: string }) {
  const url = useBlobUrl(p.blob)
  return (
    <figure style={{ margin: 0, flex: 1, minWidth: 0 }}>
      {url && <img src={url} alt={label} style={{ width: '100%', borderRadius: 8 }} />}
      <figcaption className="small dim center">{label}</figcaption>
    </figure>
  )
}

export function Report() {
  const settings = useSettings()
  const sessions = useSessions()
  const results = useLiveQuery(() => db.testResults.toArray(), [])
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const logs = useLiveQuery(() => db.exerciseLogs.toArray(), [])
  const base = settings && sessions ? baselineOf(sessions, settings) : undefined
  const latest = sessions?.[sessions.length - 1]
  const pics = useLiveQuery(async () => {
    if (!base || !latest) return []
    const out: { p: Photo; label: string }[] = []
    for (const v of ['right', 'front'] as View[]) {
      const a = await db.photos.where('[sessionId+view]').equals([base.id!, v]).first()
      const b = latest.id !== base.id ? await db.photos.where('[sessionId+view]').equals([latest.id!, v]).first() : undefined
      if (a) out.push({ p: a, label: `${VIEW_LABEL[v]} · ${fmtDate(base.date)}` })
      if (b) out.push({ p: b, label: `${VIEW_LABEL[v]} · ${fmtDate(latest.date)}` })
    }
    return out
  }, [base?.id, latest?.id])
  const [copied, setCopied] = useState(false)
  const [text, setText] = useState('')
  if (!settings || !sessions || !results || !exercises || !logs) return null

  const posture = allMetricLines(sessions, settings)
  const tests = testLines(settings.tests, results, settings.persistWeeks)
  const done = doneDaySet(exercises, logs)
  const adh = adherence28(done)
  const st = streak(done, today())
  const extra: string[] = []
  if (exercises.length) extra.push(`Home exercises: done on ${adh.doneDays} of the last 28 days (${adh.percent}%). Current streak: ${st} day${st === 1 ? '' : 's'}.`)
  if (latest?.notes) extra.push(`Note from the latest check: ${latest.notes}`)
  const subtitle = base && latest ? `Baseline ${fmtDate(base.date)} → latest ${fmtDate(latest.date)} · ${sessions.length} checks · height ${settings.heightCm} cm` : 'No checks yet'

  const claude = () => buildClaudeExport({ settings, sessions, results, adherence: exercises.length ? adh : undefined, streak: st })

  const copy = async () => {
    const t = claude()
    setText(t)
    try {
      await navigator.clipboard.writeText(t)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      /* the text box below can be copied by hand */
    }
  }

  const image = async () => {
    const photos = []
    for (const { p, label } of pics ?? []) {
      const c = await blobToCanvas(p.blob)
      photos.push({ label, image: c, w: c.width, h: c.height })
    }
    const canvas = renderReport({ title: 'Posture report', subtitle, photos, posture, tests, extra, footer: FOOT })
    return { blob: await canvasToBlob(canvas, 0.9), name: `posture-report-${today()}.jpg` }
  }

  return (
    <div className="page">
      <TopBar title="Weekly report" />
      <div className="stack">
        <p className="dim small">{subtitle}</p>
        {pics && pics.length > 0 && <div className="row" style={{ alignItems: 'flex-start', gap: 6 }}>{pics.map((x) => <Pic key={x.p.id} {...x} />)}</div>}
        <div className="card">
          <h3>Posture: baseline → latest</h3>
          <ul className="list small">
            {posture.map((l) => <li key={l.key} style={{ color: STATUS_COLOR[l.status] }}>{l.text}</li>)}
            {!posture.length && <li className="dim">No photos yet.</li>}
          </ul>
        </div>
        <div className="card">
          <h3>Tests and pain: first → latest</h3>
          <ul className="list small">
            {tests.map((l) => <li key={l.key} style={{ color: STATUS_COLOR[l.status] }}>{l.text}</li>)}
            {!tests.length && <li className="dim">No tests yet.</li>}
          </ul>
        </div>
        {extra.length > 0 && <div className="card small">{extra.map((e) => <p key={e}>{e}</p>)}</div>}
        <div className="stack noprint">
          <button className="btn primary" onClick={copy}>{copied ? 'Copied ✓ Now paste it into Claude' : 'Copy for Claude (text + JSON)'}</button>
          <SaveButton label="Save report as image (for my physio)" make={image} />
          <button className="btn" onClick={() => window.print()}>Print / save as PDF</button>
          <button className="btn" onClick={() => saveFile(new Blob([claude()], { type: 'text/plain' }), `posture-metrics-${today()}.txt`)}>Save metrics as a file</button>
          {text && <textarea readOnly value={text} style={{ minHeight: 180, fontSize: 12, fontFamily: 'monospace' }} onFocus={(e) => e.currentTarget.select()} aria-label="Export text" />}
        </div>
        <p className="small dim">{FOOT}</p>
        <Disclaimer />
      </div>
    </div>
  )
}
