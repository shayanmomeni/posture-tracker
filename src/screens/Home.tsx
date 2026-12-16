import { useLiveQuery } from 'dexie-react-hooks'
import { Disclaimer } from '../components/ui'
import { db, today } from '../db'
import { fmtDate, useSessions, useSettings } from '../hooks'
import { STATUS_COLOR } from '../lib/noise'
import { allMetricLines } from '../lib/summary'
import { nav } from '../router'
import { useStreak } from './Exercises'

export function Home() {
  const settings = useSettings()
  const sessions = useSessions()
  const exercises = useLiveQuery(() => db.exercises.toArray(), [])
  const logsToday = useLiveQuery(() => db.exerciseLogs.where('day').equals(today()).toArray(), [])
  const streak = useStreak()
  if (!settings || !sessions) return null

  const last = sessions[sessions.length - 1]
  const days = last ? Math.floor((Date.now() - new Date(last.date).getTime()) / 86400000) : null
  const active = (exercises ?? []).filter((e) => e.active)
  const doneToday = active.filter((e) => logsToday?.some((l) => l.exerciseId === e.id)).length
  const key = allMetricLines(sessions, settings).filter((l) => ['right.forwardHead', 'right.pelvicTilt', 'right.plumbEar', 'right.shoulderFwd'].includes(l.key))
  const backupAge = settings.lastBackup ? Math.floor((Date.now() - new Date(settings.lastBackup).getTime()) / 86400000) : null

  return (
    <div className="page stack">
      <div className="row">
        <h1 className="grow">Posture Tracker</h1>
        <button className="btn small" onClick={() => nav('settings')} aria-label="Settings">⚙︎ Settings</button>
      </div>

      {!settings.setupDone && (
        <div className="card stack">
          <h2>Welcome, start here</h2>
          <p className="dim">Set up your photo spot once. Then every weekly photo is taken the same way.</p>
          <button className="btn primary big" onClick={() => nav('setup')}>Open the setup guide</button>
        </div>
      )}

      <div className="card stack">
        <h3>Weekly check</h3>
        {last ? (
          <p>
            Last check: <b>{fmtDate(last.date)}</b> ({days === 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`}).{' '}
            {days != null && days >= 7 ? <span className="pill warn">time for a new one</span> : <span className="pill good">up to date</span>}
          </p>
        ) : (
          <p className="dim">No check yet. Your first check becomes the baseline.</p>
        )}
        <button className="btn primary big" onClick={() => nav('check')}>Start weekly check</button>
      </div>

      {key.length > 0 && (
        <div className="card">
          <h3>Baseline → latest</h3>
          <ul className="list small">
            {key.map((l) => <li key={l.key} style={{ color: STATUS_COLOR[l.status] }}>{l.text}</li>)}
          </ul>
          <button className="btn small" style={{ marginTop: 10 }} onClick={() => nav('report')}>Open weekly report</button>
        </div>
      )}

      <div className="card stack">
        <h3>Home exercises today</h3>
        {active.length ? (
          <p><b>{doneToday} of {active.length}</b> done. Streak: <b>{streak} day{streak === 1 ? '' : 's'}</b> 🔥</p>
        ) : (
          <p className="dim">Add the exercises from your physiotherapist.</p>
        )}
        <button className="btn" onClick={() => nav('exercises')}>{active.length ? 'Open checklist' : 'Add exercises'}</button>
      </div>

      {sessions.length > 0 && (backupAge == null || backupAge > 14) && (
        <div className="note small">
          {backupAge == null ? 'You have no backup yet.' : `Your last backup is ${backupAge} days old.`} Photos live only on this phone. <a href="#/settings">Make a backup</a>.
        </div>
      )}
      <Disclaimer />
    </div>
  )
}
