import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Check, Disclaimer, Field, NumInput, SaveButton, Seg, TopBar } from '../components/ui'
import { DEFAULT_TESTS, db, saveSettings, type FieldType, type Settings, type TestDef } from '../db'
import { useSessions, useSettings } from '../hooks'
import { exportBackup, importBackup, wipeAll } from '../lib/backup'
import { buildIcs } from '../lib/ics'
import { saveFile } from '../lib/image'
import { metricDef } from '../lib/metrics'
import { personalNoise } from '../lib/noise'
import { fromBaseline, metricSeries } from '../lib/summary'
import { nav } from '../router'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const stamp = () => new Date().toISOString().slice(0, 10)

function TestEditor({ test, onSave, onCancel, onDelete }: { test: TestDef; onSave: (t: TestDef) => void; onCancel: () => void; onDelete?: () => void }) {
  const [t, setT] = useState(test)
  const setField = (i: number, p: Partial<TestDef['fields'][number]>) => setT({ ...t, fields: t.fields.map((f, j) => (j === i ? { ...f, ...p } : f)) })
  return (
    <div className="card stack">
      <h2>{test.name ? 'Edit test' : 'New test'}</h2>
      <Field label="Name"><input type="text" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
      <Field label="How to do it"><textarea value={t.how} onChange={(e) => setT({ ...t, how: e.target.value })} /></Field>
      {t.fields.map((f, i) => (
        <div key={f.key} className="card stack" style={{ background: 'var(--card2)' }}>
          <Field label="What I measure"><input type="text" value={f.label} onChange={(e) => setField(i, { label: e.target.value })} /></Field>
          <Field label="Type">
            <select value={f.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
              <option value="number">Number</option>
              <option value="seconds">Time in seconds (with timer)</option>
              <option value="yesno">Yes / no</option>
              <option value="choice">Yes / almost / no</option>
              <option value="scale10">Scale 0–10</option>
            </select>
          </Field>
          {f.type === 'number' && <Field label="Unit (cm, °, kg…)"><input type="text" value={f.unit ?? ''} onChange={(e) => setField(i, { unit: e.target.value })} /></Field>}
          {(f.type === 'number' || f.type === 'seconds' || f.type === 'scale10') && (
            <>
              <Seg value={f.better ?? 'higher'} onChange={(b) => setField(i, { better: b })} options={[{ value: 'higher', label: 'Higher is better' }, { value: 'lower', label: 'Lower is better' }]} />
              <Field label="Noise limit (smallest real change)"><NumInput value={f.noise} onChange={(v) => setField(i, { noise: v })} /></Field>
            </>
          )}
          {t.fields.length > 1 && <button className="btn small danger" onClick={() => setT({ ...t, fields: t.fields.filter((_, j) => j !== i) })}>Remove this field</button>}
        </div>
      ))}
      <button className="btn small" onClick={() => setT({ ...t, fields: [...t.fields, { key: 'f' + Date.now(), label: '', type: 'number', better: 'higher', noise: 1 }] })}>+ Add field</button>
      <button className="btn primary" disabled={!t.name.trim()} onClick={() => onSave({
        ...t,
        fields: t.fields.map((f) => ({
          ...f,
          options: f.type === 'choice' ? f.options ?? ['yes', 'almost', 'no'] : undefined,
          better: f.type === 'yesno' || f.type === 'choice' ? undefined : f.better ?? 'higher',
        })),
      })}>Save test</button>
      {onDelete && <button className="btn danger" onClick={onDelete}>Delete test</button>}
      <button className="btn ghost" onClick={onCancel}>Cancel</button>
    </div>
  )
}

export function SettingsScreen() {
  const s = useSettings()
  const sessions = useSessions()
  const photoCount = useLiveQuery(() => db.photos.count(), [])
  const [busy, setBusy] = useState('')
  const [editTest, setEditTest] = useState<TestDef | null>(null)
  if (!s || !sessions) return null
  const set = (p: Partial<Settings>) => void saveSettings(p)

  const learnNoise = () => {
    const first = fromBaseline(sessions, s.baselineSessionId).slice(0, 3)
    if (first.length < 3) return alert('You need 3 checks first. Do them in the same week, same setup.')
    const days = (new Date(first[2].date).getTime() - new Date(first[0].date).getTime()) / 86400000
    if (days > 10 && !confirm(`Your first 3 checks are ${Math.round(days)} days apart. Real change may be mixed into the noise. Continue?`)) return
    const out: Record<string, number> = {}
    for (const key of Object.keys(first[0].metrics)) {
      const vals = metricSeries(first, key).map((p) => p.value)
      const n = personalNoise(vals, metricDef(key)?.unit === 'cm' ? 0.5 : 1)
      if (n != null) out[key] = n
    }
    set({ noiseOverride: out })
    alert(`Done. Personal noise limits set for ${Object.keys(out).length} metrics.`)
  }

  const restore = async (file: File) => {
    if (!confirm('Restore replaces ALL data on this phone with the backup. Continue?')) return
    setBusy('Restoring…')
    try {
      const r = await importBackup(file)
      alert(`Restored ${r.sessions} checks and ${r.photos} photos.`)
    } catch (e) {
      alert('Restore failed: ' + (e as Error).message)
    }
    setBusy('')
  }

  if (editTest) {
    const exists = s.tests.some((t) => t.id === editTest.id)
    return (
      <div className="page">
        <TestEditor
          test={editTest} onCancel={() => setEditTest(null)}
          onSave={(t) => {
            set({ tests: exists ? s.tests.map((x) => (x.id === t.id ? t : x)) : [...s.tests, t] })
            setEditTest(null)
          }}
          onDelete={exists ? () => {
            if (!confirm('Delete this test? Old results stay in the backup export but are no longer shown.')) return
            set({ tests: s.tests.filter((x) => x.id !== editTest.id) })
            setEditTest(null)
          } : undefined}
        />
      </div>
    )
  }

  const overrides = Object.entries(s.noiseOverride ?? {})
  return (
    <div className="page">
      <TopBar title="Settings" onBack={() => nav('')} />
      <div className="stack">
        {busy && <div className="note info">{busy}</div>}

        <div className="card stack">
          <h3>Backup</h3>
          <p className="small dim">{sessions.length} checks, {photoCount ?? 0} photos on this phone. {s.lastBackup ? `Last backup: ${s.lastBackup.slice(0, 10)}.` : 'No backup yet.'} Save the file to iCloud Drive or send it to yourself.</p>
          <SaveButton
            className="btn primary" label="Back up everything (one .zip file)"
            make={async () => ({ blob: await exportBackup(), name: `posture-backup-${stamp()}.zip` })}
            onSaved={() => set({ lastBackup: new Date().toISOString() })}
          />
          <label className="btn">
            Restore from a backup file
            <input type="file" accept=".zip,application/zip" hidden onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
          </label>
          <button className="btn" onClick={() => nav('report')}>Metrics only / Copy for Claude</button>
        </div>

        <div className="card stack">
          <h3>Weekly reminder</h3>
          <p className="small dim">iPhone web apps cannot send reliable notifications. This adds a repeating event to your Calendar instead.</p>
          <div className="row">
            <select value={s.reminderDay} onChange={(e) => set({ reminderDay: Number(e.target.value) })} aria-label="Day">{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
            <input type="time" value={s.reminderTime} onChange={(e) => set({ reminderTime: e.target.value || '09:00' })} aria-label="Time" />
          </div>
          <a className="btn" href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(buildIcs(s.reminderDay, s.reminderTime))}>Add to my calendar</a>
          <button className="btn ghost" onClick={() => saveFile(new Blob([buildIcs(s.reminderDay, s.reminderTime)], { type: 'text/calendar' }), 'posture-weekly-check.ics')}>Or save / share the .ics file</button>
          <p className="small dim">If the first button does nothing, use the second one and open the file with Calendar.</p>
        </div>

        <div className="card stack">
          <h3>Me and my setup</h3>
          <Field label="My height (cm)"><NumInput value={s.heightCm} onChange={(v) => v && set({ heightCm: v })} /></Field>
          <button className="btn" onClick={() => nav('setup')}>Open setup guide</button>
        </div>

        <div className="card stack">
          <h3>Capture</h3>
          <Field label="Self-timer (seconds)"><NumInput value={s.timerSec} onChange={(v) => v && set({ timerSec: Math.min(30, Math.max(3, Math.round(v))) })} /></Field>
          <Field label="Photos per view (median is used)"><NumInput value={s.burst} onChange={(v) => v && set({ burst: Math.min(5, Math.max(1, Math.round(v))) })} /></Field>
          <Check checked={s.voice} onChange={(v) => set({ voice: v })}>Voice guidance</Check>
          <Check checked={s.liveGuide} onChange={(v) => set({ liveGuide: v })}>Live setup check before the photos (distance, camera height, position)</Check>
        </div>

        <div className="card stack">
          <h3>Noise limits</h3>
          <p className="small dim">A change smaller than this is “no real change” and is shown in grey.</p>
          <div className="row">
            <div className="grow"><Field label="Angles (± °)"><NumInput value={s.noiseDeg} onChange={(v) => v != null && set({ noiseDeg: v })} /></Field></div>
            <div className="grow"><Field label="Distances (± cm)"><NumInput value={s.noiseCm} onChange={(v) => v != null && set({ noiseCm: v })} /></Field></div>
          </div>
          <Field label="Weeks in a row before a change counts as real"><NumInput value={s.persistWeeks} onChange={(v) => v && set({ persistWeeks: Math.min(4, Math.max(1, Math.round(v))) })} /></Field>
          <button className="btn" onClick={learnNoise}>Learn my own noise from my first 3 checks</button>
          {overrides.length > 0 && (
            <>
              <ul className="list small">
                {overrides.map(([k, v]) => <li key={k} className="row"><span className="grow">{metricDef(k)?.label ?? k} <span className="dim">· {k.split('.')[0]}</span></span><b>±{v}{metricDef(k)?.unit === 'cm' ? ' cm' : '°'}</b></li>)}
              </ul>
              <button className="btn small" onClick={() => set({ noiseOverride: {} })}>Remove personal limits</button>
            </>
          )}
        </div>

        <div className="card stack">
          <h3>Tests list</h3>
          <ul className="list">
            {s.tests.map((t) => (
              <li key={t.id} className="row">
                <input type="checkbox" checked={t.active} onChange={(e) => set({ tests: s.tests.map((x) => (x.id === t.id ? { ...x, active: e.target.checked } : x)) })} style={{ width: 26, height: 26, accentColor: 'var(--accent)' }} aria-label={`Active: ${t.name}`} />
                <span className="grow">{t.name}</span>
                <button className="btn small" onClick={() => setEditTest(t)}>Edit</button>
              </li>
            ))}
          </ul>
          <button className="btn" onClick={() => setEditTest({ id: 'custom' + Date.now(), name: '', how: '', active: true, fields: [{ key: 'value', label: 'Result', type: 'number', better: 'higher', noise: 1 }] })}>+ Add a test from my physio</button>
          <button className="btn small ghost" onClick={() => confirm('Bring back the default test list? Your own tests are removed. Results stay.') && set({ tests: DEFAULT_TESTS })}>Reset to default tests</button>
        </div>

        <div className="card stack">
          <h3>How accurate is this?</h3>
          <ul className="list small dim">
            <li>Forward head angle: about ±2–3° from week to week. Good for trends.</li>
            <li>Distances: about ±1 cm.</li>
            <li>Pelvic tilt (stickers): about ±3–5°, because the sticker never sits on exactly the same spot.</li>
            <li>The numbers do not match other apps. Only compare this app with itself.</li>
            <li>The ankle test, hold times and pain score are your most reliable numbers.</li>
          </ul>
        </div>

        <div className="card stack">
          <h3>Danger zone</h3>
          <button className="btn danger" onClick={async () => {
            if (!confirm('Delete ALL checks, photos, tests and exercises from this phone?')) return
            if (!confirm('Are you really sure? This cannot be undone.')) return
            await wipeAll()
            nav('')
          }}>Delete all data</button>
        </div>
        <Disclaimer />
      </div>
    </div>
  )
}
