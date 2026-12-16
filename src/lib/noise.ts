// "Is this change real or just noise?" Pure functions, unit tested.
import { linearFit, stdev } from './geometry'

export type Better = 'lower' | 'higher' | 'zero'
export type Status = 'baseline' | 'same' | 'pending-better' | 'pending-worse' | 'improved' | 'worse'

export interface Verdict {
  status: Status
  /** latest - baseline, in the metric's own unit */
  delta: number
  /** how much "better" it got (always + = better) */
  gain: number
}

/** A score where higher is always better. */
export function goodness(value: number, better: Better): number {
  if (better === 'higher') return value
  if (better === 'lower') return -value
  return -Math.abs(value)
}

/**
 * series: values in time order. series[0] is the baseline.
 * A change counts only if it is bigger than `noise`
 * AND the last `persist` checks all agree (default 2 weeks in a row).
 */
export function classify(series: number[], noise: number, better: Better, persist = 2): Verdict {
  if (series.length < 2) return { status: 'baseline', delta: 0, gain: 0 }
  const base = series[0]
  const last = series[series.length - 1]
  const delta = last - base
  const gainOf = (v: number) => goodness(v, better) - goodness(base, better)
  const gain = gainOf(last)
  if (Math.abs(gain) <= noise) return { status: 'same', delta, gain }
  const dir = Math.sign(gain)
  const recent = series.slice(1).slice(-persist)
  const confirmed = recent.length >= persist && recent.every((v) => Math.abs(gainOf(v)) > noise && Math.sign(gainOf(v)) === dir)
  if (confirmed) return { status: dir > 0 ? 'improved' : 'worse', delta, gain }
  return { status: dir > 0 ? 'pending-better' : 'pending-worse', delta, gain }
}

export const STATUS_TEXT: Record<Status, string> = {
  baseline: 'baseline',
  same: 'inside noise, no real change',
  'pending-better': 'looks better, needs 1 more week to confirm',
  'pending-worse': 'looks worse, needs 1 more week to confirm',
  improved: 'real improvement',
  worse: 'really worse',
}

export const STATUS_COLOR: Record<Status, string> = {
  baseline: '#8a98a3',
  same: '#8a98a3',
  'pending-better': '#b8d8a0',
  'pending-worse': '#e0c090',
  improved: '#4fd1a5',
  worse: '#ff7a6b',
}

/** Trend per week from dated values. */
export function trendPerWeek(dates: string[], values: number[]): number | null {
  if (values.length < 3) return null
  const t0 = new Date(dates[0]).getTime()
  const xs = dates.map((d) => (new Date(d).getTime() - t0) / (7 * 24 * 3600 * 1000))
  const fit = linearFit(xs, values)
  return fit ? fit.slope : null
}

/**
 * Personal noise from repeated checks done close together (the "baseline week").
 * Uses 2 x standard deviation, never below `floor`.
 */
export function personalNoise(values: number[], floor: number): number | null {
  if (values.length < 3) return null
  return Math.max(floor, Math.round(2 * stdev(values) * 10) / 10)
}
