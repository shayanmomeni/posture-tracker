// Daily home-exercise checklist from my physiotherapist, with a streak.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Check, Field, NumInput, Seg } from '../components/ui'
import { dayKey, db, today, type Exercise, type ExerciseLog, type When } from '../db'
import { useBlobUrl } from '../hooks'
import { streak, type Adherence } from '../lib/summary'

const WHEN_LABEL: Record<When, string> = { daily: 'Every day', before: 'Before lifting', after: 'After lifting' }

/** Days that count as "done": all daily exercises ticked (or, with no daily ones, at least one tick). */
export function doneDaySet(exercises: Exercise[], logs: ExerciseLog[]): Set<string> {
  const daily = exercises.filter((e) => e.active && e.when === 'daily').map((e) => e.id!)
  const byDay = new Map<string, Set<number>>()
  for (const l of logs) {
    if (!byDay.has(l.day)) byDay.set(l.day, new Set())
    byDay.get(l.day)!.add(l.exerciseId)
  }
  const done = new Set<string>()
  for (const [day, ids] of byDay) if (daily.length ? daily.every((id) => ids.has(id)) : ids.size > 0) done.add(day)
  return done
}

export function adherence28(done: Set<string>): Adherence {
  let doneDays = 0
  const d = new Date()
  for (let i = 0; i < 28; i++) {
    if (done.has(dayKey(d))) doneDays++
    d.setDate(d.getDate() - 1)
  }
  return { days: 28, doneDays, percent: Math.round((doneDays / 28) * 100) }
}

export function useStreak(): number {
  const ex = useLiveQuery(() => db.exercises.toArray(), [])
  const logs = useLiveQuery(() => db.exerciseLogs.toArray(), [])
  if (!ex || !logs) return 0
  return streak(doneDaySet(ex, logs), today())
}

function Media({ e }: { e: Exercise }) {
  const url = useBlobUrl(e.media)
  if (!url && !e.link) return null
  return (
    <div className="stack" style={{ marginTop: 8 }}>
      {url && (e.mediaType?.startsWith('video') ? <video src={url} controls playsInline style={{ width: '100%', borderRadius: 10 }} /> : <img src={url} alt="" style={{ width: '100%', borderRadius: 10 }} />)}
      {e.link && <a className="btn small" href={e.link} target="_blank" rel="noreferrer">▶ Open video link</a>}
    </div>
  )
}

function Editor({ initial, onClose }: { initial: Exercise; onClose: () => void }) {
  const [e, setE] = useState<Exercise>(initial)
  const set = (p: Partial<Exercise>) => setE((x) => ({ ...x, ...p }))
  return (
    <div className="card stack">
      <h2>{initial.id ? 'Edit exercise' : 'New exercise'}</h2>
      <Field label="Name"><input type="text" value={e.name} onChange={(ev) => set({ name: ev.target.value })} placeholder="e.g. Dead bug" /></Field>
      <div className="row">
        <div className="grow"><Field label="Sets"><NumInput value={e.sets} onChange={(v) => set({ sets: v ?? 1 })} /></Field></div>
        <div className="grow"><Field label="Reps or time"><input type="text" value={e.amount} onChange={(ev) => set({ amount: ev.target.value })} placeholder="12 or 30 s" /></Field></div>
      </div>
      <Seg value={e.when} onChange={(w) => set({ when: w })} options={(['daily', 'before', 'after'] as When[]).map((w) => ({ value: w, label: WHEN_LABEL[w] }))} />
      <Field label="Short note (what to feel, what to avoid)"><textarea value={e.note} onChange={(ev) => set({ note: ev.target.value })} /></Field>
      <Field label="Video link (YouTube etc.)"><input type="url" value={e.link ?? ''} onChange={(ev) => set({ link: ev.target.value || undefined })} placeholder="https://…" /></Field>
      <label className="btn">
        {e.media ? 'Change my photo / video' : 'Add my own photo / short video'}
        <input type="file" accept="image/*,video/*" hidden onChange={(ev) => {
          const f = ev.target.files?.[0]
          if (!f) return
          if (f.size > 40 * 1024 * 1024 && !confirm('This file is bigger than 40 MB. It makes your backup big. Use it anyway?')) return
          set({ media: f, mediaType: f.type })
        }} />
      </label>
      {e.media && <p className="small dim">Media attached ({(e.media.size / 1048576).toFixed(1)} MB). <a onClick={() => set({ media: undefined, mediaType: undefined })}>Remove</a></p>}
      <Check checked={e.active} onChange={(v) => set({ active: v })}>Active (show in the daily list)</Check>
      <button className="btn primary" disabled={!e.name.trim()} onClick={async () => {
        await db.exercises.put(e)
        onClose()
      }}>Save</button>
      {initial.id && <button className="btn danger" onClick={async () => {
        if (!confirm('Delete this exercise?')) return
        await db.exercises.delete(initial.id!)
        await db.exerciseLogs.where('exerciseId').equals(initial.id!).delete()
        onClose()
      }}>Delete</button>}
      <button className="btn ghost" onClick={onClose}>Cancel</button>
    </div>
  )
}

export function Exercises() {
  const exercises = useLiveQuery(() => db.exercises.orderBy('order').toArray(), [])
  const logs = useLiveQuery(() => db.exerciseLogs.toArray(), [])
  const [editing, setEditing] = useState<Exercise | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  if (!exercises || !logs) return null
  const day = today()
  const done = doneDaySet(exercises, logs)
  const st = streak(done, day)
  const adh = adherence28(done)
  const isDone = (id: number) => logs.some((l) => l.day === day && l.exerciseId === id)
  const toggle = async (id: number) => {
    const hit = logs.find((l) => l.day === day && l.exerciseId === id)
    if (hit) await db.exerciseLogs.delete(hit.id!)
    else await db.exerciseLogs.add({ day, exerciseId: id })
  }
  const blank: Exercise = { name: '', sets: 2, amount: '10', when: 'daily', note: '', active: true, order: exercises.length }

  if (editing) return <div className="page"><Editor initial={editing} onClose={() => setEditing(null)} /></div>

  // last 7 days dots
  const week: { d: string; ok: boolean }[] = []
  const d = new Date()
  d.setDate(d.getDate() - 6)
  for (let i = 0; i < 7; i++) {
    week.push({ d: 'SMTWTFS'[d.getDay()], ok: done.has(dayKey(d)) })
    d.setDate(d.getDate() + 1)
  }

  return (
    <div className="page">
      <h1>Home exercises</h1>
      <div className="stack">
        <div className="card">
          <div className="row">
            <div className="grow"><span style={{ fontSize: 34, fontWeight: 800 }}>{st}</span> <span className="dim">day streak 🔥</span></div>
            <div className="small dim" style={{ textAlign: 'right' }}>Last 28 days<br /><b style={{ color: 'var(--text)' }}>{adh.doneDays}/28 days</b></div>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            {week.map((w, i) => (
              <div key={i} className="center small dim">
                <div style={{ width: 30, height: 30, borderRadius: 15, background: w.ok ? 'var(--accent)' : 'var(--card2)', marginBottom: 2 }} />
                {w.d}
              </div>
            ))}
          </div>
        </div>
        {!exercises.length && <p className="dim center">No exercises yet. Add the ones from your physiotherapist.</p>}
        {(['daily', 'before', 'after'] as When[]).map((w) => {
          const list = exercises.filter((e) => e.when === w && e.active)
          if (!list.length) return null
          return (
            <div className="card" key={w}>
              <h3>{WHEN_LABEL[w]}</h3>
              <ul className="list">
                {list.map((e) => (
                  <li key={e.id}>
                    <div className="row">
                      <input type="checkbox" checked={isDone(e.id!)} onChange={() => toggle(e.id!)} style={{ width: 32, height: 32, accentColor: 'var(--accent)', flex: 'none' }} aria-label={`Done: ${e.name}`} />
                      <div className="grow" onClick={() => setOpen(open === e.id ? null : e.id!)}>
                        <b style={{ textDecoration: isDone(e.id!) ? 'line-through' : undefined }}>{e.name}</b>
                        <div className="small dim">{e.sets} × {e.amount}{e.media || e.link ? ' · 🎬' : ''}</div>
                      </div>
                      <button className="btn small" onClick={() => setEditing(e)}>Edit</button>
                    </div>
                    {open === e.id && (
                      <div>
                        {e.note && <p className="small" style={{ margin: '8px 0 0' }}>{e.note}</p>}
                        <Media e={e} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        {exercises.some((e) => !e.active) && (
          <div className="card">
            <h3>Paused</h3>
            <ul className="list">
              {exercises.filter((e) => !e.active).map((e) => (
                <li key={e.id} className="row"><span className="grow dim">{e.name}</span><button className="btn small" onClick={() => setEditing(e)}>Edit</button></li>
              ))}
            </ul>
          </div>
        )}
        <button className="btn primary" onClick={() => setEditing(blank)}>+ Add exercise</button>
        <p className="small dim center">A day counts for the streak when all “every day” exercises are ticked. Tap an exercise name to see its note and video.</p>
      </div>
    </div>
  )
}
