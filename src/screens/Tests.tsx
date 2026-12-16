// Weekly movement tests + pain score. The list can be edited in Settings.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { NumInput, Seg } from '../components/ui'
import { allSessions, dayKey, db, today, type TestDef, type TestField, type TestResult } from '../db'
import { fmtDay, useBlobUrl, useSettings } from '../hooks'
import { beep, unlockAudio } from '../lib/audio'
import { nav } from '../router'

/** Save values into today's result for a test (one result per test per day). */
export async function upsertTestResult(testId: string, values: Record<string, number | string | undefined>): Promise<void> {
  const all = await db.testResults.where('testId').equals(testId).toArray()
  const existing = all.find((r) => dayKey(new Date(r.date)) === today())
  const merged: Record<string, number | string> = { ...(existing?.values ?? {}) }
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === '') delete merged[k]
    else merged[k] = v
  }
  if (existing) {
    if (Object.keys(merged).length) await db.testResults.update(existing.id!, { values: merged })
    else await db.testResults.delete(existing.id!)
    return
  }
  if (!Object.keys(merged).length) return
  const sessions = await allSessions()
  const s = sessions.reverse().find((x) => dayKey(new Date(x.date)) === today())
  await db.testResults.add({ testId, date: new Date().toISOString(), sessionId: s?.id, values: merged })
}

function Stopwatch({ onStop }: { onStop: (sec: number) => void }) {
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const lastBeep = useRef(0)
  useEffect(() => {
    if (start == null) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      const s = Math.floor((t - start) / 1000)
      if (s > 0 && s % 10 === 0 && s !== lastBeep.current) {
        lastBeep.current = s
        beep(880, 120)
      }
    }, 100)
    return () => clearInterval(id)
  }, [start])
  if (start == null)
    return <button className="btn small" onClick={() => { unlockAudio(); setNow(Date.now()); setStart(Date.now()) }}>⏱ Timer</button>
  const sec = Math.max(0, (now - start) / 1000)
  return (
    <button className="btn small primary" onClick={() => { onStop(Math.round(sec)); setStart(null) }}>
      Stop · {sec.toFixed(0)} s
    </button>
  )
}

function FieldInput({ f, value, onChange }: { f: TestField; value: number | string | undefined; onChange: (v: number | string | undefined) => void }) {
  if (f.type === 'yesno' || f.type === 'choice') {
    const opts = f.type === 'yesno' ? ['yes', 'no'] : f.options ?? []
    return <Seg value={(value as string) ?? ''} onChange={(v) => onChange(v === value ? undefined : v)} options={opts.map((o) => ({ value: o, label: o }))} />
  }
  if (f.type === 'scale10')
    return (
      <div className="scale10">
        {Array.from({ length: 11 }, (_, i) => (
          <button key={i} className={value === i ? 'on' : ''} onClick={() => onChange(value === i ? undefined : i)}>{i}</button>
        ))}
      </div>
    )
  return (
    <div className="row">
      <div className="grow"><NumInput value={typeof value === 'number' ? value : undefined} onChange={onChange} placeholder={f.type === 'seconds' ? 'seconds' : f.unit} /></div>
      {f.type === 'seconds' && <Stopwatch onStop={onChange} />}
    </div>
  )
}

function LastFrame({ view }: { view: string }) {
  const p = useLiveQuery(async () => (await db.photos.where('view').equals(view).reverse().sortBy('id'))[0] ?? null, [view])
  const url = useBlobUrl(p?.blob)
  return url ? <img src={url} alt="" style={{ width: '100%', borderRadius: 10 }} /> : null
}

function TestCard({ t, todayResult, last }: { t: TestDef; todayResult?: TestResult; last?: TestResult }) {
  const [open, setOpen] = useState(false)
  const vals = todayResult?.values ?? {}
  const done = t.fields.every((f) => vals[f.key] !== undefined)
  return (
    <div className="card stack">
      <div className="row" onClick={() => setOpen(!open)}>
        <h2 className="grow" style={{ margin: 0 }}>{t.name}</h2>
        {done ? <span className="pill good">done</span> : Object.keys(vals).length ? <span className="pill warn">partly</span> : null}
        <span className="dim">{open ? '▾' : '▸'}</span>
      </div>
      {open && (
        <>
          <p className="dim small">{t.how}</p>
          {t.camera === 'squat-side' && (
            <div className="row">
              <button className="btn small grow" onClick={() => nav('movecam/squat-side')}>🎥 Camera: side</button>
              <button className="btn small grow" onClick={() => nav('movecam/squat-front')}>🎥 Camera: front</button>
            </div>
          )}
          {t.camera === 'bend' && <button className="btn small" onClick={() => nav('movecam/bend')}>🎥 Measure with the camera</button>}
          {t.fields.map((f) => (
            <div key={f.key}>
              <div className="small dim" style={{ marginBottom: 4 }}>
                {f.label}{f.unit && f.type === 'number' ? ` (${f.unit})` : ''}
                {last && last.values[f.key] !== undefined && <> · last: {String(last.values[f.key])} ({fmtDay(last.date)})</>}
              </div>
              <FieldInput f={f} value={vals[f.key]} onChange={(v) => void upsertTestResult(t.id, { [f.key]: v })} />
            </div>
          ))}
          {t.camera === 'squat-side' && <LastFrame view="squat-side" />}
          {t.camera === 'bend' && <LastFrame view="bend" />}
        </>
      )}
    </div>
  )
}

export function Tests() {
  const settings = useSettings()
  const results = useLiveQuery(() => db.testResults.orderBy('date').toArray(), [])
  if (!settings || !results) return null
  const tests = settings.tests.filter((t) => t.active)
  const isToday = (r: TestResult) => dayKey(new Date(r.date)) === today()
  return (
    <div className="page">
      <h1>Weekly tests</h1>
      <p className="dim">About 5 minutes. Tap a test to open it. Results save by themselves.</p>
      <div className="stack">
        {tests.map((t) => {
          const mine = results.filter((r) => r.testId === t.id)
          return <TestCard key={t.id} t={t} todayResult={mine.find(isToday)} last={mine.filter((r) => !isToday(r)).pop()} />
        })}
        <button className="btn ghost" onClick={() => nav('settings')}>Edit the test list (Settings)</button>
        <button className="btn" onClick={() => nav('charts')}>See charts</button>
      </div>
    </div>
  )
}
