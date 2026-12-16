// Backup: everything (photos + data) in one zip file. Restore replaces all data on the phone.
import { Unzip, UnzipInflate, Zip, ZipPassThrough, strFromU8, strToU8 } from 'fflate'
import { db, type Exercise, type ExerciseLog, type Photo, type Session, type Settings, type TestResult } from '../db'

export interface BackupData {
  version: 1
  exported: string
  settings: Settings | null
  sessions: Session[]
  photos: (Omit<Photo, 'blob'> & { file: string })[]
  testResults: TestResult[]
  exercises: (Omit<Exercise, 'media'> & { file?: string })[]
  exerciseLogs: ExerciseLog[]
}

/** Build the zip. `files` maps a path inside the zip to its bytes. Pure: no database. */
export function packZip(data: BackupData, files: Map<string, Uint8Array>): Promise<Uint8Array[]> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = []
    const zip = new Zip((err, chunk, final) => {
      if (err) return reject(err)
      chunks.push(chunk)
      if (final) resolve(chunks)
    })
    const add = (name: string, bytes: Uint8Array) => {
      const f = new ZipPassThrough(name)
      zip.add(f)
      f.push(bytes, true)
    }
    add('data.json', strToU8(JSON.stringify(data)))
    for (const [name, bytes] of files) add(name, bytes)
    zip.end()
  })
}

/** Read a zip made by packZip. Pure: no database. */
export function unpackZip(buf: Uint8Array): Promise<{ data: BackupData; files: Map<string, Uint8Array> }> {
  return new Promise((resolve, reject) => {
    const files = new Map<string, Uint8Array>()
    let open = 0
    let ended = false
    const done = () => {
      if (!ended || open) return
      const json = files.get('data.json')
      if (!json) return reject(new Error('This is not a Posture Tracker backup (data.json is missing).'))
      try {
        const data = JSON.parse(strFromU8(json)) as BackupData
        if (data.version !== 1 || !Array.isArray(data.sessions)) throw new Error('bad')
        files.delete('data.json')
        resolve({ data, files })
      } catch {
        reject(new Error('The backup file is damaged.'))
      }
    }
    const unzip = new Unzip((file) => {
      open++
      const parts: Uint8Array[] = []
      file.ondata = (err, chunk, final) => {
        if (err) return reject(err)
        parts.push(chunk)
        if (final) {
          const total = parts.reduce((n, p) => n + p.length, 0)
          const out = new Uint8Array(total)
          let o = 0
          for (const p of parts) {
            out.set(p, o)
            o += p.length
          }
          files.set(file.name, out)
          open--
          done()
        }
      }
      file.start()
    })
    unzip.register(UnzipInflate)
    try {
      unzip.push(buf, true)
    } catch {
      return reject(new Error('This file is not a zip backup.'))
    }
    ended = true
    done()
  })
}

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
const ext = (type: string | undefined) => (type?.split('/')[1] ?? 'bin').replace('quicktime', 'mov').replace('jpeg', 'jpg')

export async function exportBackup(): Promise<Blob> {
  const files = new Map<string, Uint8Array>()
  const photos = await db.photos.toArray()
  const exercises = await db.exercises.toArray()
  const data: BackupData = {
    version: 1,
    exported: new Date().toISOString(),
    settings: (await db.settings.get('main')) ?? null,
    sessions: await db.sessions.toArray(),
    photos: [],
    testResults: await db.testResults.toArray(),
    exercises: [],
    exerciseLogs: await db.exerciseLogs.toArray(),
  }
  for (const p of photos) {
    const { blob, ...meta } = p
    const file = `photos/${p.id}.jpg`
    files.set(file, await bytes(blob))
    data.photos.push({ ...meta, file })
  }
  for (const e of exercises) {
    const { media, ...meta } = e
    if (media) {
      const file = `media/${e.id}.${ext(e.mediaType)}`
      files.set(file, await bytes(media))
      data.exercises.push({ ...meta, file })
    } else data.exercises.push(meta)
  }
  const chunks = await packZip(data, files)
  return new Blob(chunks as BlobPart[], { type: 'application/zip' })
}

export async function importBackup(file: Blob): Promise<{ sessions: number; photos: number }> {
  const { data, files } = await unpackZip(new Uint8Array(await file.arrayBuffer()))
  const photos: Photo[] = data.photos.map(({ file: f, ...meta }) => ({ ...meta, blob: new Blob([(files.get(f) ?? new Uint8Array()) as BlobPart], { type: 'image/jpeg' }) }))
  const exercises: Exercise[] = data.exercises.map(({ file: f, ...meta }) => (f && files.get(f) ? { ...meta, media: new Blob([files.get(f)! as BlobPart], { type: meta.mediaType }) } : meta))
  await db.transaction('rw', [db.settings, db.sessions, db.photos, db.testResults, db.exercises, db.exerciseLogs], async () => {
    await Promise.all([db.settings.clear(), db.sessions.clear(), db.photos.clear(), db.testResults.clear(), db.exercises.clear(), db.exerciseLogs.clear()])
    if (data.settings) await db.settings.put(data.settings)
    await db.sessions.bulkAdd(data.sessions)
    await db.photos.bulkAdd(photos)
    await db.testResults.bulkAdd(data.testResults)
    await db.exercises.bulkAdd(exercises)
    await db.exerciseLogs.bulkAdd(data.exerciseLogs)
  })
  return { sessions: data.sessions.length, photos: photos.length }
}

export async function wipeAll(): Promise<void> {
  await Promise.all([db.settings.clear(), db.sessions.clear(), db.photos.clear(), db.testResults.clear(), db.exercises.clear(), db.exerciseLogs.clear()])
}
