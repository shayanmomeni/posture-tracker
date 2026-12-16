import { describe, expect, it } from 'vitest'
import { classify, goodness, personalNoise, trendPerWeek } from '../src/lib/noise'
import { tiltFromGravity, isLevel } from '../src/lib/level'
import { buildIcs } from '../src/lib/ics'

describe('noise rule', () => {
  it('one value = baseline', () => {
    expect(classify([14], 3, 'lower').status).toBe('baseline')
  })
  it('small change is noise', () => {
    const v = classify([14.2, 12.8], 3, 'lower')
    expect(v.status).toBe('same')
    expect(v.delta).toBeCloseTo(-1.4)
  })
  it('exactly at the limit is still noise', () => {
    expect(classify([14, 11], 3, 'lower').status).toBe('same')
  })
  it('big change in one week is only "pending"', () => {
    expect(classify([15, 11], 3, 'lower').status).toBe('pending-better')
    expect(classify([15, 19], 3, 'lower').status).toBe('pending-worse')
  })
  it('big change for 2 weeks in a row is real', () => {
    expect(classify([15, 11, 10.5], 3, 'lower').status).toBe('improved')
    expect(classify([15, 19, 20], 3, 'lower').status).toBe('worse')
  })
  it('one good week after a normal week is not confirmed yet', () => {
    expect(classify([15, 14, 11], 3, 'lower').status).toBe('pending-better')
  })
  it('falls back to noise if it returns', () => {
    expect(classify([15, 11, 10, 14], 3, 'lower').status).toBe('same')
  })
  it('two weeks in opposite directions is not confirmed', () => {
    expect(classify([15, 19, 11], 3, 'lower').status).toBe('pending-better')
  })
  it('"higher is better" metrics (CVA, ankle test)', () => {
    expect(classify([8, 10, 10.5], 1, 'higher').status).toBe('improved')
    expect(classify([48, 44, 43], 3, 'higher').status).toBe('worse')
  })
  it('"zero is best": getting closer to 0 is better, from either side', () => {
    expect(classify([-4, -1, -0.5], 1, 'zero').status).toBe('improved')
    expect(classify([4, 1, 0.5], 1, 'zero').status).toBe('improved')
    expect(classify([1, 4, 5], 1, 'zero').status).toBe('worse')
  })
  it('"zero is best": flipping side with the same size is no change', () => {
    const v = classify([-2, 2, 2], 1, 'zero')
    expect(v.status).toBe('same')
    expect(v.delta).toBe(4)
  })
  it('weeks-to-confirm can be changed', () => {
    expect(classify([15, 11], 3, 'lower', 1).status).toBe('improved')
    expect(classify([15, 11, 10], 3, 'lower', 3).status).toBe('pending-better')
  })
  it('goodness', () => {
    expect(goodness(5, 'lower')).toBe(-5)
    expect(goodness(-5, 'zero')).toBe(-5)
    expect(goodness(5, 'higher')).toBe(5)
  })
  it('trend per week', () => {
    const t = trendPerWeek(['2026-01-03', '2026-01-10', '2026-01-17', '2026-01-24'], [15, 14, 13, 12])
    expect(t).toBeCloseTo(-1, 5)
    expect(trendPerWeek(['2026-01-03', '2026-01-10'], [1, 2])).toBeNull()
  })
  it('personal noise = 2 x SD, with a floor', () => {
    expect(personalNoise([14, 15, 16], 1)).toBe(2)
    expect(personalNoise([14, 14.1, 14.2], 1)).toBe(1)
    expect(personalNoise([14, 15], 1)).toBeNull()
  })
})

describe('level', () => {
  it('upright phone is level', () => {
    const t = tiltFromGravity(0, -9.81, 0)
    expect(t.roll).toBeCloseTo(0)
    expect(t.pitch).toBeCloseTo(0)
    expect(isLevel(t)).toBe(true)
  })
  it('works for both sign conventions (iOS / Android)', () => {
    expect(isLevel(tiltFromGravity(0, 9.81, 0))).toBe(true)
  })
  it('5° sideways tilt', () => {
    const a = (5 * Math.PI) / 180
    const t = tiltFromGravity(9.81 * Math.sin(a), -9.81 * Math.cos(a), 0)
    expect(Math.abs(t.roll)).toBeCloseTo(5, 4)
    expect(isLevel(t)).toBe(false)
  })
  it('10° leaning back', () => {
    const a = (10 * Math.PI) / 180
    const t = tiltFromGravity(0, -9.81 * Math.cos(a), 9.81 * Math.sin(a))
    expect(Math.abs(t.pitch)).toBeCloseTo(10, 4)
  })
  it('no data is not level', () => {
    expect(isLevel(null)).toBe(false)
  })
})

describe('calendar file', () => {
  it('weekly Saturday 09:00', () => {
    const ics = buildIcs(6, '09:00', new Date(2026, 11, 16, 12, 0)) // Wed 16 Dec 2026
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=SA')
    expect(ics).toContain('DTSTART:20261219T090000')
    expect(ics).toContain('BEGIN:VALARM')
    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR')).toBe(true)
    expect(ics).toContain('\r\n')
  })
  it('same weekday but time already passed -> next week', () => {
    const ics = buildIcs(3, '09:00', new Date(2026, 11, 16, 12, 0))
    expect(ics).toContain('DTSTART:20261223T090000')
  })
  it('same weekday, time still ahead -> today', () => {
    const ics = buildIcs(3, '18:30', new Date(2026, 11, 16, 12, 0))
    expect(ics).toContain('DTSTART:20261216T183000')
  })
})
