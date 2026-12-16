import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type Session, type TestResult } from '../src/db'
import { allMetricLines, buildClaudeExport, fromBaseline, metricLine, noiseFor, streak, testLines } from '../src/lib/summary'

const s = (id: number, date: string, metrics: Record<string, number>): Session => ({ id, date, mode: 'quick', stickers: false, notes: '', metrics, complete: true })
const settings = { ...DEFAULT_SETTINGS }

describe('weekly summary', () => {
  it('the example from the spec', () => {
    const sessions = [s(1, '2026-01-03T08:00', { 'right.forwardHead': 14.2 }), s(2, '2026-01-10T08:00', { 'right.forwardHead': 12.8 })]
    const l = metricLine(sessions, 'right.forwardHead', settings)!
    expect(l.text).toContain('14.2° → 12.8°')
    expect(l.text).toContain('−1.4°')
    expect(l.text).toContain('inside noise')
    expect(l.status).toBe('same')
  })
  it('first check is the baseline', () => {
    const l = metricLine([s(1, '2026-01-03', { 'right.forwardHead': 14.2 })], 'right.forwardHead', settings)!
    expect(l.status).toBe('baseline')
  })
  it('missing metric (no stickers) gives no line, not a wrong number', () => {
    expect(metricLine([s(1, '2026-01-03', { 'right.forwardHead': 14 })], 'right.pelvicTilt', settings)).toBeNull()
  })
  it('uses cm noise for distances and personal overrides', () => {
    expect(noiseFor('right.plumbEar', settings)).toBe(1)
    expect(noiseFor('right.forwardHead', settings)).toBe(3)
    expect(noiseFor('right.forwardHead', { ...settings, noiseOverride: { 'right.forwardHead': 1.8 } })).toBe(1.8)
  })
  it('real improvement after 2 weeks', () => {
    const sessions = [15, 11, 10.5].map((v, i) => s(i + 1, `2026-01-${10 + i * 7}`, { 'right.forwardHead': v }))
    expect(metricLine(sessions, 'right.forwardHead', settings)!.status).toBe('improved')
  })
  it('compares against the chosen baseline, not older checks', () => {
    const sessions = [s(1, '2026-01-03', { 'right.forwardHead': 25 }), s(2, '2026-01-10', { 'right.forwardHead': 15 }), s(3, '2026-01-17', { 'right.forwardHead': 14 })]
    expect(fromBaseline(sessions, 2).length).toBe(2)
    const lines = allMetricLines(sessions, { ...settings, baselineSessionId: 2 })
    expect(lines[0].from).toBe(15)
    expect(lines[0].status).toBe('same')
  })
})

describe('tests summary', () => {
  const r = (date: string, testId: string, values: Record<string, number | string>): TestResult => ({ date, testId, values })
  it('ankle test: right +2 cm for 2 weeks = real improvement', () => {
    const lines = testLines(settings.tests, [
      r('2026-01-03', 'kneeWall', { left: 9, right: 7 }),
      r('2026-01-10', 'kneeWall', { left: 9.5, right: 9 }),
      r('2026-01-17', 'kneeWall', { left: 9, right: 9 }),
    ])
    const right = lines.find((l) => l.key === 'kneeWall.right')!
    expect(right.status).toBe('improved')
    expect(right.text).toContain('7 cm → 9 cm')
    expect(lines.find((l) => l.key === 'kneeWall.left')!.status).toBe('same')
  })
  it('pain going down is better', () => {
    const lines = testLines(settings.tests, [r('2026-01-03', 'pain', { morning: 5 }), r('2026-01-10', 'pain', { morning: 3 }), r('2026-01-17', 'pain', { morning: 3 })])
    expect(lines.find((l) => l.key === 'pain.morning')!.status).toBe('improved')
  })
  it('yes/no tests show first → latest', () => {
    const lines = testLines(settings.tests, [r('2026-01-03', 'squat', { heelsLift: 'yes' }), r('2026-01-10', 'squat', { heelsLift: 'no' })])
    expect(lines.find((l) => l.key === 'squat.heelsLift')!.text).toContain('yes → no')
  })
  it('skips tests that are switched off', () => {
    const tests = settings.tests.map((t) => (t.id === 'pain' ? { ...t, active: false } : t))
    expect(testLines(tests, [r('2026-01-03', 'pain', { morning: 5 })])).toEqual([])
  })
})

describe('Claude export', () => {
  it('contains text and valid JSON', () => {
    const out = buildClaudeExport({
      settings,
      sessions: [s(1, '2026-01-03T08:00', { 'right.forwardHead': 14.23 }), s(2, '2026-01-10T08:00', { 'right.forwardHead': 12.8 })],
      results: [{ date: '2026-01-03T08:10', testId: 'kneeWall', values: { left: 9, right: 7 } }],
      adherence: { days: 28, doneDays: 20, percent: 71 },
      streak: 4,
    })
    expect(out).toContain('POSTURE (baseline → latest)')
    const json = JSON.parse(out.slice(out.indexOf('{')))
    expect(json.checks).toHaveLength(2)
    expect(json.checks[0].metrics['right.forwardHead']).toBe(14.2)
    expect(json.tests[0].values.right).toBe(7)
    expect(json.homeExercises.streakDays).toBe(4)
    expect(json.baselineDate).toBe('2026-01-03')
  })
  it('works with no data', () => {
    const out = buildClaudeExport({ settings, sessions: [], results: [] })
    expect(out).toContain('no photos yet')
  })
})

describe('streak', () => {
  it('counts days in a row up to today', () => {
    expect(streak(new Set(['2026-12-14', '2026-12-15', '2026-12-16']), '2026-12-16')).toBe(3)
  })
  it('today not done yet does not break the streak', () => {
    expect(streak(new Set(['2026-12-14', '2026-12-15']), '2026-12-16')).toBe(2)
  })
  it('a missed day breaks it', () => {
    expect(streak(new Set(['2026-12-13', '2026-12-16']), '2026-12-16')).toBe(1)
    expect(streak(new Set(['2026-12-13']), '2026-12-16')).toBe(0)
  })
  it('works across a month change', () => {
    expect(streak(new Set(['2026-11-30', '2026-12-01']), '2026-12-01')).toBe(2)
  })
})
