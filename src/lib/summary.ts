// Weekly summary in simple words + the export for Claude. Pure functions, unit tested.
import type { Session, Settings, TestDef, TestResult } from '../db'
import { round1 } from './geometry'
import { METRICS, VIEW_LABEL, metricDef, type View } from './metrics'
import { STATUS_TEXT, classify, type Status } from './noise'

export function noiseFor(fullKey: string, s: Pick<Settings, 'noiseDeg' | 'noiseCm' | 'noiseOverride'>): number {
  const o = s.noiseOverride?.[fullKey]
  if (o != null) return o
  return metricDef(fullKey)?.unit === 'cm' ? s.noiseCm : s.noiseDeg
}

export const unitText = (u: 'deg' | 'cm') => (u === 'deg' ? '°' : ' cm')
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(round1(n)).toFixed(1)
export const fmt = (n: number) => round1(n).toFixed(1).replace('-', '−')

/** Sessions from the baseline on, oldest first. */
export function fromBaseline(sessions: Session[], baselineId?: number): Session[] {
  const i = sessions.findIndex((s) => s.id === baselineId)
  return i > 0 ? sessions.slice(i) : sessions
}

export interface SeriesPoint { date: string; value: number; sessionId?: number }
export function metricSeries(sessions: Session[], fullKey: string): SeriesPoint[] {
  return sessions.filter((s) => s.metrics[fullKey] != null).map((s) => ({ date: s.date, value: s.metrics[fullKey], sessionId: s.id }))
}

export interface SummaryLine {
  key: string
  label: string
  text: string
  status: Status
  from?: number
  to?: number
  delta?: number
  unit: string
}

export function metricLine(sessions: Session[], fullKey: string, settings: Settings): SummaryLine | null {
  const def = metricDef(fullKey)
  if (!def) return null
  const series = metricSeries(sessions, fullKey)
  if (!series.length) return null
  const view = fullKey.split('.')[0] as View
  const label = `${def.label} — ${VIEW_LABEL[view].toLowerCase()}`
  const u = unitText(def.unit)
  const last = series[series.length - 1].value
  if (series.length === 1) return { key: fullKey, label, text: `${label}: ${fmt(last)}${u} (baseline)`, status: 'baseline', to: last, unit: u }
  const v = classify(series.map((p) => p.value), noiseFor(fullKey, settings), def.better, settings.persistWeeks)
  return {
    key: fullKey, label, status: v.status, from: series[0].value, to: last, delta: v.delta, unit: u,
    text: `${label}: ${fmt(series[0].value)}${u} → ${fmt(last)}${u} (${signed(v.delta)}${u}, ${STATUS_TEXT[v.status]})`,
  }
}

export function allMetricLines(sessions: Session[], settings: Settings): SummaryLine[] {
  const used = fromBaseline(sessions, settings.baselineSessionId)
  const lines: SummaryLine[] = []
  for (const view of ['right', 'left', 'front', 'back'] as View[])
    for (const m of METRICS.filter((d) => d.views.includes(view))) {
      const l = metricLine(used, `${view}.${m.key}`, settings)
      if (l) lines.push(l)
    }
  return lines
}

/** Test results in time order for one test. */
const forTest = (results: TestResult[], id: string) => results.filter((r) => r.testId === id).sort((a, b) => a.date.localeCompare(b.date))

export function testLines(tests: TestDef[], results: TestResult[], persist = 2): SummaryLine[] {
  const lines: SummaryLine[] = []
  for (const t of tests.filter((x) => x.active)) {
    const rs = forTest(results, t.id)
    if (!rs.length) continue
    for (const f of t.fields) {
      const vals = rs.map((r) => r.values[f.key]).filter((v) => v !== undefined && v !== '')
      if (!vals.length) continue
      const label = t.fields.length > 1 ? `${t.name} — ${f.label}` : t.name
      const key = `${t.id}.${f.key}`
      const unit = f.type === 'seconds' ? ' s' : f.unit ? ` ${f.unit}`.replace(' °', '°') : ''
      const lastV = vals[vals.length - 1]
      if (typeof lastV === 'number' && f.better) {
        const nums = vals.filter((v): v is number => typeof v === 'number')
        if (nums.length < 2) {
          lines.push({ key, label, text: `${label}: ${lastV}${unit} (first result)`, status: 'baseline', to: lastV, unit })
          continue
        }
        const v = classify(nums, f.noise ?? 0, f.better, persist)
        lines.push({
          key, label, status: v.status, from: nums[0], to: lastV, delta: v.delta, unit,
          text: `${label}: ${nums[0]}${unit} → ${lastV}${unit} (${signed(v.delta)}${unit}, ${STATUS_TEXT[v.status]})`,
        })
      } else {
        const first = vals[0]
        const text = vals.length > 1 && first !== lastV ? `${label}: ${first} → ${lastV}` : `${label}: ${lastV}${typeof lastV === 'number' ? unit : ''}`
        lines.push({ key, label, text, status: 'same', unit })
      }
    }
  }
  return lines
}

export interface Adherence { days: number; doneDays: number; percent: number }

export interface ClaudeExportInput {
  settings: Settings
  sessions: Session[]
  results: TestResult[]
  adherence?: Adherence
  streak?: number
}

export function buildClaudeExport(input: ClaudeExportInput): string {
  const { settings, sessions, results } = input
  const used = fromBaseline(sessions, settings.baselineSessionId)
  const mLines = allMetricLines(sessions, settings)
  const tLines = testLines(settings.tests, results, settings.persistWeeks)
  const day = (d: string) => d.slice(0, 10)
  const json = {
    app: 'Posture Tracker (personal, not a medical device)',
    exported: new Date().toISOString(),
    person: { heightCm: settings.heightCm },
    method: {
      pose: 'MediaPipe Pose Landmarker (2D), median of several photos per view',
      setup: { cameraDistanceM: settings.camDistanceM, cameraHeightM: settings.camHeightM },
      noise: { deg: settings.noiseDeg, cm: settings.noiseCm, perMetric: settings.noiseOverride, weeksToConfirm: settings.persistWeeks },
      signs: Object.fromEntries(METRICS.map((m) => [m.key, `${m.help} Unit: ${m.unit}. Better: ${m.better}.`])),
    },
    baselineDate: used[0] ? day(used[0].date) : null,
    checks: used.map((s) => ({
      date: day(s.date), mode: s.mode, stickers: s.stickers, sleepHours: s.sleepHours, trainedYesterday: s.trainedYesterday, notes: s.notes || undefined,
      metrics: Object.fromEntries(Object.entries(s.metrics).map(([k, v]) => [k, round1(v)])),
    })),
    tests: results.slice().sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ date: day(r.date), test: r.testId, values: r.values })),
    homeExercises: input.adherence ? { last28Days: input.adherence, streakDays: input.streak ?? 0 } : undefined,
  }
  const text = [
    'My posture tracking data. Please analyse the trend, tell me honestly what really changed, and what to ask my physiotherapist.',
    '',
    `Checks: ${used.length}. Baseline: ${json.baselineDate ?? 'none'}. Latest: ${used.length ? day(used[used.length - 1].date) : 'none'}.`,
    '',
    'POSTURE (baseline → latest):',
    ...(mLines.length ? mLines.map((l) => '- ' + l.text) : ['- no photos yet']),
    '',
    'TESTS (first → latest):',
    ...(tLines.length ? tLines.map((l) => '- ' + l.text) : ['- no tests yet']),
    '',
    'FULL DATA (JSON):',
    JSON.stringify(json, null, 1),
  ]
  return text.join('\n')
}

/** Streak = days in a row (ending today or yesterday) where the day counts as done. */
export function streak(doneDays: Set<string>, todayKey: string): number {
  const d = new Date(todayKey + 'T12:00:00')
  const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  if (!doneDays.has(key(d))) d.setDate(d.getDate() - 1)
  let n = 0
  while (doneDays.has(key(d))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}
