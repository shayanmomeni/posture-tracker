import { useLiveQuery } from 'dexie-react-hooks'
import { LineChart } from '../components/LineChart'
import { db } from '../db'
import { useSessions, useSettings } from '../hooks'
import { METRICS, VIEW_LABEL, type View } from '../lib/metrics'
import { STATUS_COLOR, STATUS_TEXT, classify, trendPerWeek } from '../lib/noise'
import { fromBaseline, metricSeries, noiseFor, signed, unitText } from '../lib/summary'
import { ProgressNav } from './Progress'

export function Charts() {
  const sessions = useSessions()
  const settings = useSettings()
  const results = useLiveQuery(() => db.testResults.orderBy('date').toArray(), [])
  if (!sessions || !settings || !results) return null
  const used = fromBaseline(sessions, settings.baselineSessionId)
  const charts: React.ReactNode[] = []
  for (const view of ['right', 'left', 'front', 'back'] as View[])
    for (const m of METRICS.filter((d) => d.views.includes(view))) {
      const key = `${view}.${m.key}`
      const series = metricSeries(used, key)
      if (!series.length) continue
      const noise = noiseFor(key, settings)
      const v = classify(series.map((p) => p.value), noise, m.better, settings.persistWeeks)
      const trend = trendPerWeek(series.map((p) => p.date), series.map((p) => p.value))
      const u = unitText(m.unit)
      charts.push(
        <div className="card" key={key}>
          <b>{m.label}</b> <span className="dim small">· {VIEW_LABEL[view].toLowerCase()}</span>
          <LineChart points={series} noise={noise} unit={u} />
          <div className="small" style={{ color: STATUS_COLOR[v.status] }}>
            {series.length > 1 ? `${signed(v.delta)}${u} since baseline: ${STATUS_TEXT[v.status]}.` : 'Baseline only.'}
            {trend != null && <span className="dim"> Trend {signed(trend)}{u} per week.</span>}
          </div>
          <div className="small dim">{m.help} Noise band ±{noise}{u}.</div>
        </div>,
      )
    }
  for (const t of settings.tests.filter((x) => x.active))
    for (const f of t.fields.filter((x) => x.better)) {
      const series = results.filter((r) => r.testId === t.id && typeof r.values[f.key] === 'number').map((r) => ({ date: r.date, value: r.values[f.key] as number }))
      if (!series.length) continue
      const unit = f.type === 'seconds' ? ' s' : f.unit ? ' ' + f.unit : ''
      charts.push(
        <div className="card" key={t.id + f.key}>
          <b>{t.name}</b> <span className="dim small">· {f.label}</span>
          <LineChart points={series} noise={f.noise ?? 0} unit={unit} />
          <div className="small dim">{f.better === 'higher' ? 'Higher is better.' : 'Lower is better.'} Noise band ±{f.noise ?? 0}{unit}.</div>
        </div>,
      )
    }
  return (
    <div className="page">
      <h1>Progress</h1>
      <ProgressNav value="charts" />
      <div className="stack">
        <p className="small dim">Grey band = noise around the baseline. Points inside the band are “no real change”. The dashed green line is the trend.</p>
        {charts.length ? charts : <p className="dim center">No data yet.</p>}
      </div>
    </div>
  )
}
