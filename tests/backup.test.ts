import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../src/db'
import { packZip, unpackZip, type BackupData } from '../src/lib/backup'

const join = (chunks: Uint8Array[]) => {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let o = 0
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

const sample = (): BackupData => ({
  version: 1,
  exported: '2026-12-16T10:00:00.000Z',
  settings: { ...DEFAULT_SETTINGS, heightCm: 178, baselineSessionId: 1 },
  sessions: [{ id: 1, date: '2026-12-12T08:00:00.000Z', mode: 'quick', stickers: false, notes: 'ok ✓', metrics: { 'right.forwardHead': 14.2 }, complete: true }],
  photos: [{ id: 7, sessionId: 1, view: 'right', shot: 0, width: 1080, height: 1920, auto: [{ x: 0.5, y: 0.1 }], points: [{ x: 0.51, y: 0.1 }], stickers: { asis: { x: 0.4, y: 0.5 } }, metrics: {}, file: 'photos/7.jpg' }],
  testResults: [{ id: 1, date: '2026-12-12T08:10:00.000Z', testId: 'kneeWall', values: { left: 9, right: 7 } }],
  exercises: [{ id: 1, name: 'Dead bug', sets: 3, amount: '10', when: 'daily', note: '', active: true, order: 0, file: 'media/1.mp4', mediaType: 'video/mp4' }],
  exerciseLogs: [{ id: 1, day: '2026-12-15', exerciseId: 1 }],
})

describe('backup file', () => {
  it('round trip keeps data and photos byte for byte', async () => {
    const photo = new Uint8Array(50_000).map((_, i) => (i * 31) % 256)
    const video = new Uint8Array(1000).fill(9)
    const zip = join(await packZip(sample(), new Map([['photos/7.jpg', photo], ['media/1.mp4', video]])))
    const { data, files } = await unpackZip(zip)
    expect(data).toEqual(sample())
    expect(files.get('photos/7.jpg')).toEqual(photo)
    expect(files.get('media/1.mp4')).toEqual(video)
    expect(files.has('data.json')).toBe(false)
  })
  it('works with no photos', async () => {
    const d = { ...sample(), photos: [], exercises: [] }
    const { data, files } = await unpackZip(join(await packZip(d, new Map())))
    expect(data.sessions).toHaveLength(1)
    expect(files.size).toBe(0)
  })
  it('rejects a file that is not a backup', async () => {
    await expect(unpackZip(new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow()
  })
  it('rejects a zip without data.json', async () => {
    const { zipSync } = await import('fflate')
    await expect(unpackZip(zipSync({ 'hello.txt': new Uint8Array([104, 105]) }))).rejects.toThrow(/not a Posture Tracker backup/)
  })
})
