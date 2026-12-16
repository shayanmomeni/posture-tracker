// The guided "Weekly check": intro -> photos -> review -> notes -> summary.
import { useEffect, useState } from 'react'
import { StickerGuide } from '../../components/StickerGuide'
import { Check as CheckBox, Field, NumInput, Seg, TopBar } from '../../components/ui'
import { db, deleteSession, getSettings, saveSettings, type Mode, type Session } from '../../db'
import { useSessions, useSettings } from '../../hooks'
import { unlockAudio } from '../../lib/audio'
import { askMotionPermission } from '../../lib/level'
import type { View } from '../../lib/metrics'
import { STATUS_COLOR } from '../../lib/noise'
import { allMetricLines } from '../../lib/summary'
import { nav } from '../../router'
import { Review } from './Review'
import { Shoot } from './Shoot'
import { viewsFor } from './capture'

type Phase = 'intro' | 'shoot' | 'review' | 'extras' | 'done'

export function CheckScreen() {
  const settings = useSettings()
  const [phase, setPhase] = useState<Phase>('intro')
  const [sessionId, setSessionId] = useState<number>()
  const [views, setViews] = useState<View[]>([])
  const [files, setFiles] = useState(false)
  const [pending, setPending] = useState<Session | null>(null)
  const [mode, setMode] = useState<Mode>('quick')
  const [stickers, setStickers] = useState(false)
  const [date, setDate] = useState('')
  const [levelOn, setLevelOn] = useState(false)

  useEffect(() => {
    void (async () => {
      const s = await getSettings()
      setMode(s.mode)
      setStickers(s.stickers)
      const open = (await db.sessions.toArray()).filter((x) => !x.complete)
      for (const o of open) {
        const n = await db.photos.where('sessionId').equals(o.id!).count()
        if (n > 0) setPending(o)
        else await deleteSession(o.id!)
      }
    })()
  }, [])

  if (!settings) return null

  const begin = async (withFiles: boolean) => {
    unlockAudio()
    // must start inside the tap, or iOS refuses the permission
    const motion = withFiles ? Promise.resolve(false) : askMotionPermission()
    await saveSettings({ mode, stickers })
    setLevelOn(await motion)
    if (pending) await deleteSession(pending.id!)
    const id = await db.sessions.add({
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(date + 'T09:00:00').getTime()) ? new Date(date + 'T09:00:00').toISOString() : new Date().toISOString(),
      mode, stickers, notes: '', metrics: {}, complete: false,
    })
    setSessionId(id)
    setViews(viewsFor(mode))
    setFiles(withFiles)
    setPhase('shoot')
  }

  const cancel = async () => {
    if (sessionId) {
      const s = await db.sessions.get(sessionId)
      const n = await db.photos.where('sessionId').equals(sessionId).count()
      if (s && !s.complete && n === 0) await deleteSession(sessionId)
      else if (n > 0) return setPhase('review')
    }
    nav('')
  }

  if (phase === 'shoot' && sessionId)
    return (
      <div className="page full">
        <Shoot sessionId={sessionId} views={views} settings={settings} stickers={stickers} startWithFiles={files} levelOn={levelOn} onDone={() => setPhase('review')} onCancel={cancel} />
      </div>
    )

  if (phase === 'review' && sessionId)
    return (
      <div className="page full">
        <Review
          sessionId={sessionId} stickersOn={stickers} settings={settings}
          onRetake={async (v) => {
            await db.photos.where('[sessionId+view]').equals([sessionId, v]).delete()
            setViews([v])
            setPhase('shoot')
          }}
          onDone={() => setPhase('extras')}
        />
      </div>
    )

  if (phase === 'extras' && sessionId) return <Extras sessionId={sessionId} onDone={() => setPhase('done')} />
  if (phase === 'done' && sessionId) return <Done sessionId={sessionId} />

  return (
    <div className="page">
      <TopBar title="Weekly check" onBack={() => nav('')} />
      <div className="stack">
        {pending && (
          <div className="card stack">
            <h2>You have an unfinished check</h2>
            <p className="dim small">The photos are saved. You can finish the review.</p>
            <button className="btn primary" onClick={() => {
              setSessionId(pending.id)
              setStickers(pending.stickers)
              setPhase('review')
            }}>Continue the review</button>
            <button className="btn danger" onClick={async () => {
              await deleteSession(pending.id!)
              setPending(null)
            }}>Delete it</button>
          </div>
        )}
        <div className="card stack">
          <h3>My setup (same every week)</h3>
          <ul className="list small">
            <li>Phone on the tripod, portrait, <b>{settings.camHeightM} m</b> high, <b>{settings.camDistanceM} m</b> away.</li>
            <li>Feet and tripod on the tape marks.</li>
            <li>Plain wall, good light, same time of day.</li>
            <li>Shorts, no shirt (or tight shirt), barefoot.</li>
            {settings.setupNotes && <li>{settings.setupNotes}</li>}
          </ul>
          <button className="btn small" onClick={() => nav('setup')}>Open setup guide</button>
        </div>
        <div className="card stack">
          <h3>Views</h3>
          <Seg value={mode} onChange={setMode} options={[{ value: 'quick', label: 'Quick (side + front)' }, { value: 'full', label: 'Full (4 views)' }]} />
          <CheckBox checked={stickers} onChange={setStickers}>Stickers mode (measures pelvic tilt and true CVA)</CheckBox>
        </div>
        {stickers && <StickerGuide />}
        <button className="btn primary big" onClick={() => begin(false)}>Start with the camera</button>
        <button className="btn" onClick={() => begin(true)}>Use iPhone camera or Photos instead</button>
        <Field label="Date of the photos (leave empty for today)">
          <input type="text" inputMode="numeric" placeholder="YYYY-MM-DD" value={date} onChange={(e) => setDate(e.target.value)} pattern="\d{4}-\d{2}-\d{2}" />
        </Field>
      </div>
    </div>
  )
}

function Extras({ sessionId, onDone }: { sessionId: number; onDone: () => void }) {
  const [sleep, setSleep] = useState<number>()
  const [trained, setTrained] = useState(false)
  const [notes, setNotes] = useState('')
  return (
    <div className="page full stack">
      <h1>A few notes</h1>
      <p className="dim">These help to explain an odd week.</p>
      <div className="card stack">
        <Field label="Sleep last night (hours)"><NumInput value={sleep} onChange={setSleep} step="0.5" /></Field>
        <CheckBox checked={trained} onChange={setTrained}>I trained yesterday</CheckBox>
        <Field label="Notes (pain, stress, anything different)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <button className="btn primary big" onClick={async () => {
        await db.sessions.update(sessionId, { sleepHours: sleep, trainedYesterday: trained, notes })
        onDone()
      }}>Save</button>
    </div>
  )
}

function Done({ sessionId }: { sessionId: number }) {
  const settings = useSettings()
  const sessions = useSessions()
  if (!settings || !sessions) return null
  const upTo = sessions.filter((s) => s.id === sessionId || s.date <= (sessions.find((x) => x.id === sessionId)?.date ?? ''))
  const lines = allMetricLines(upTo, settings)
  const first = upTo.length <= 1
  return (
    <div className="page full stack">
      <h1>Check saved ✓</h1>
      {first && <div className="note info">This is your baseline. Do 2 more checks this week (same setup). Then the app can learn how big your own measurement noise is. See Settings → Noise.</div>}
      <div className="card">
        <h3>{first ? 'Your baseline numbers' : 'Baseline → today'}</h3>
        <ul className="list small">
          {lines.map((l) => <li key={l.key} style={{ color: STATUS_COLOR[l.status] }}>{l.text}</li>)}
          {!lines.length && <li className="dim">No measurements. Were the points found?</li>}
        </ul>
      </div>
      <button className="btn primary big" onClick={() => nav('tests')}>Now do the movement tests (5 min)</button>
      <button className="btn" onClick={() => nav('compare')}>Compare photos</button>
      <button className="btn" onClick={() => nav('settings')}>Make a backup</button>
      <button className="btn ghost" onClick={() => nav('')}>Home</button>
    </div>
  )
}
