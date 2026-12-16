import { describe, expect, it } from 'vitest'
import { angleFromVertical, dipFromHorizontal, jointAngle, linearFit, median, stdev } from '../src/lib/geometry'

describe('geometry', () => {
  it('median', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([5])).toBe(5)
    expect(Number.isNaN(median([]))).toBe(true)
  })
  it('median ignores one bad shot', () => {
    expect(median([14.1, 14.3, 25])).toBe(14.3)
  })
  it('stdev', () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3)
    expect(stdev([1])).toBe(0)
  })
  it('angle from vertical: straight up = 0', () => {
    expect(angleFromVertical({ x: 100, y: 200 }, { x: 100, y: 100 }, 1)).toBeCloseTo(0)
  })
  it('angle from vertical: 45° forward when facing right', () => {
    expect(angleFromVertical({ x: 100, y: 200 }, { x: 200, y: 100 }, 1)).toBeCloseTo(45)
  })
  it('angle from vertical: same pose mirrored gives the same angle', () => {
    expect(angleFromVertical({ x: 100, y: 200 }, { x: 0, y: 100 }, -1)).toBeCloseTo(45)
  })
  it('angle from vertical: behind = negative', () => {
    expect(angleFromVertical({ x: 100, y: 200 }, { x: 0, y: 100 }, 1)).toBeCloseTo(-45)
  })
  it('known angle: tan(15°)', () => {
    const dx = Math.tan((15 * Math.PI) / 180) * 100
    expect(angleFromVertical({ x: 0, y: 100 }, { x: dx, y: 0 }, 1)).toBeCloseTo(15, 6)
  })
  it('dip from horizontal: front lower = positive', () => {
    const dy = Math.tan((12 * Math.PI) / 180) * 100
    expect(dipFromHorizontal({ x: 0, y: 0 }, { x: 100, y: dy }, 1)).toBeCloseTo(12, 6)
    expect(dipFromHorizontal({ x: 100, y: 0 }, { x: 0, y: dy }, -1)).toBeCloseTo(12, 6)
    expect(dipFromHorizontal({ x: 0, y: 0 }, { x: 100, y: -dy }, 1)).toBeCloseTo(-12, 6)
  })
  it('joint angle', () => {
    expect(jointAngle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 })).toBeCloseTo(180)
    expect(jointAngle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90)
  })
  it('linear fit', () => {
    const f = linearFit([0, 1, 2, 3], [10, 8, 6, 4])!
    expect(f.slope).toBeCloseTo(-2)
    expect(f.intercept).toBeCloseTo(10)
    expect(linearFit([1], [1])).toBeNull()
  })
})
