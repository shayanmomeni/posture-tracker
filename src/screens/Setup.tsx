import { useEffect, useState } from 'react'
import { Field, NumInput, TopBar } from '../components/ui'
import { getSettings, saveSettings } from '../db'
import { nav } from '../router'

export function Setup() {
  const [h, setH] = useState<number | undefined>(178)
  const [dist, setDist] = useState<number | undefined>(2.8)
  const [camH, setCamH] = useState<number | undefined>(1)
  const [notes, setNotes] = useState('')
  useEffect(() => {
    void getSettings().then((s) => {
      setH(s.heightCm); setDist(s.camDistanceM); setCamH(s.camHeightM); setNotes(s.setupNotes)
    })
  }, [])
  const steps: [string, string][] = [
    ['Phone', 'Put the phone on a tripod (or lean it on something that does not move). Portrait. Lens at hip height, about 2.5–3 m away from you. The phone must stand straight: the app shows a level. You do not need a tape measure: before the photos, the app checks your distance, the camera height and your position, and tells you by voice what to change.'],
    ['Tape marks', 'Put tape on the floor: one mark for your feet (toes line), one for each tripod leg. Then everything is in the same place every week. This is the most important step.'],
    ['Wall and light', 'Plain wall behind you. Light from the front or the side, not from behind. Same time of day, best in the morning before training.'],
    ['Clothes', 'Shorts, no shirt (or a tight shirt). Barefoot. Hair away from the ear.'],
    ['Stand normally', 'March in place 3 steps, breathe out, look straight ahead. Do not fix your posture. You want your real posture, not your best one.'],
  ]
  return (
    <div className="page">
      <TopBar title="Setup guide" />
      <div className="stack">
        {steps.map(([t, d], i) => (
          <div className="card" key={t}>
            <h2>{i + 1}. {t}</h2>
            <p className="dim" style={{ margin: 0 }}>{d}</p>
          </div>
        ))}
        <div className="card stack">
          <h2>My numbers</h2>
          <p className="dim small">The app shows these before every check.</p>
          <Field label="My height (cm)"><NumInput value={h} onChange={setH} /></Field>
          <Field label="Camera distance (m), if you know it"><NumInput value={dist} onChange={setDist} step="0.1" /></Field>
          <Field label="Camera lens height (m), if you know it"><NumInput value={camH} onChange={setCamH} step="0.05" /></Field>
          <Field label="Other notes (room, lamp, tripod setting…)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
        <button className="btn primary big" onClick={async () => {
          await saveSettings({ heightCm: h || 178, camDistanceM: dist || 2.8, camHeightM: camH || 1, setupNotes: notes, setupDone: true })
          try { await navigator.storage?.persist?.() } catch { /* ignore */ }
          nav('')
        }}>Save setup</button>
      </div>
    </div>
  )
}
