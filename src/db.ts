// Everything is stored on the phone in IndexedDB. No server.
import Dexie, { type Table } from 'dexie'
import type { Pt } from './lib/geometry'
import type { MetricValues, Stickers, View } from './lib/metrics'

export type Mode = 'quick' | 'full'

export interface Session {
  id?: number
  /** ISO date-time of the check */
  date: string
  mode: Mode
  stickers: boolean
  notes: string
  /** context that can explain an odd week */
  sleepHours?: number
  trainedYesterday?: boolean
  /** median metrics, keys like "right.forwardHead" */
  metrics: MetricValues
  /** photo part finished */
  complete: boolean
}

export interface Photo {
  id?: number
  sessionId: number
  /** posture view, or a movement-test frame such as "squat-side" */
  view: View | string
  shot: number
  blob: Blob
  width: number
  height: number
  /** 33 MediaPipe points, normalized 0..1 (empty if no person was found) */
  auto: Pt[]
  /** same points after my manual fixes */
  points: Pt[]
  /** sticker positions, normalized 0..1 */
  stickers: Stickers
  metrics: MetricValues
  /** phone tilt at capture, degrees */
  roll?: number
  pitch?: number
}

export type FieldType = 'number' | 'seconds' | 'yesno' | 'choice' | 'scale10'
export interface TestField {
  key: string
  label: string
  type: FieldType
  unit?: string
  options?: string[]
  /** for the weekly summary */
  better?: 'higher' | 'lower'
  /** smallest change that counts as real */
  noise?: number
}
export interface TestDef {
  id: string
  name: string
  how: string
  fields: TestField[]
  /** opens the movement camera with live lines */
  camera?: 'squat-side' | 'squat-front' | 'bend'
  active: boolean
}

export interface TestResult {
  id?: number
  date: string
  sessionId?: number
  testId: string
  values: Record<string, number | string>
}

export type When = 'daily' | 'before' | 'after'
export interface Exercise {
  id?: number
  name: string
  sets: number
  /** e.g. "12" or "30 s" */
  amount: string
  when: When
  note: string
  link?: string
  media?: Blob
  mediaType?: string
  active: boolean
  order: number
}

export interface ExerciseLog {
  id?: number
  /** YYYY-MM-DD */
  day: string
  exerciseId: number
}

export interface Settings {
  id: 'main'
  heightCm: number
  setupDone: boolean
  /** my saved tripod setup */
  camDistanceM: number
  camHeightM: number
  setupNotes: string
  camera: 'environment' | 'user'
  mode: Mode
  stickers: boolean
  timerSec: number
  burst: number
  ghostOpacity: number
  voice: boolean
  /** voice guide that checks distance, camera height and position before the photos */
  liveGuide: boolean
  noiseDeg: number
  noiseCm: number
  /** personal noise per metric key (from the baseline week) */
  noiseOverride: Record<string, number>
  persistWeeks: number
  baselineSessionId?: number
  tests: TestDef[]
  reminderDay: number
  reminderTime: string
  lastBackup?: string
}

export const DEFAULT_TESTS: TestDef[] = [
  {
    id: 'pain', name: 'Pain score', active: true,
    how: '0 = no pain, 10 = worst pain. Think about this week.',
    fields: [
      { key: 'morning', label: 'Lower back, morning', type: 'scale10', better: 'lower', noise: 1 },
      { key: 'afterTraining', label: 'Lower back, after training', type: 'scale10', better: 'lower', noise: 1 },
    ],
  },
  {
    id: 'kneeWall', name: 'Knee-to-wall (ankle)', active: true,
    how: 'Barefoot, face a wall. Move your foot back as far as you can while your knee still touches the wall and your heel stays down. Measure big toe to wall.',
    fields: [
      { key: 'left', label: 'Left', type: 'number', unit: 'cm', better: 'higher', noise: 1 },
      { key: 'right', label: 'Right', type: 'number', unit: 'cm', better: 'higher', noise: 1 },
    ],
  },
  {
    id: 'squat', name: 'Bodyweight squat', active: true, camera: 'squat-side',
    how: 'Arms overhead or forward, feet shoulder width. Squat slowly as deep as you can, 3 times. Use the camera from the side for live lines.',
    fields: [
      { key: 'heelsLift', label: 'Heels lift?', type: 'yesno' },
      { key: 'depth', label: 'Depth', type: 'choice', options: ['above parallel', 'parallel', 'below parallel'] },
      { key: 'torsoLean', label: 'Torso lean at the bottom', type: 'number', unit: '°', better: 'lower', noise: 5 },
      { key: 'kneesIn', label: 'Knees fall inward?', type: 'yesno' },
    ],
  },
  {
    id: 'thomas', name: 'Thomas test (hip flexors)', active: true,
    how: 'Lie on the edge of a bed. Pull one knee to your chest. Let the other leg hang. Does the hanging thigh stay flat (level with the bed)?',
    fields: [
      { key: 'left', label: 'Left thigh flat?', type: 'choice', options: ['yes', 'almost', 'no'] },
      { key: 'right', label: 'Right thigh flat?', type: 'choice', options: ['yes', 'almost', 'no'] },
    ],
  },
  {
    id: 'wallAngel', name: 'Wall angel', active: true,
    how: 'Back, head and hips on the wall. Arms up like a goal post. Can your wrists and elbows touch the wall without your lower back lifting?',
    fields: [{ key: 'touch', label: 'Wrists and elbows touch?', type: 'choice', options: ['yes', 'almost', 'no'] }],
  },
  {
    id: 'headWall', name: 'Head-to-wall gap', active: true,
    how: 'Stand with heels, hips and upper back on the wall. Look straight ahead, do not push your head back. Measure the gap from the back of your head to the wall.',
    fields: [{ key: 'gap', label: 'Gap', type: 'number', unit: 'cm', better: 'lower', noise: 1 }],
  },
  {
    id: 'plank', name: 'Plank holds', active: true,
    how: 'Hold with good form. Stop the timer when your hips drop.',
    fields: [
      { key: 'front', label: 'Front plank', type: 'seconds', better: 'higher', noise: 10 },
      { key: 'sideLeft', label: 'Side plank left', type: 'seconds', better: 'higher', noise: 10 },
      { key: 'sideRight', label: 'Side plank right', type: 'seconds', better: 'higher', noise: 10 },
    ],
  },
  {
    id: 'gluteBridge', name: 'Single-leg glute bridge', active: true,
    how: 'One foot on the floor, other leg straight. Lift your hips and hold. Stop when your hips drop or your back takes over.',
    fields: [
      { key: 'left', label: 'Left', type: 'seconds', better: 'higher', noise: 5 },
      { key: 'right', label: 'Right', type: 'seconds', better: 'higher', noise: 5 },
    ],
  },
  {
    id: 'bend', name: 'Forward bend', active: true, camera: 'bend',
    how: 'Legs straight, bend forward slowly and reach for the floor. Measure fingertips to floor (0 if you touch). The camera can measure it from the side.',
    fields: [{ key: 'gap', label: 'Fingertips to floor', type: 'number', unit: 'cm', better: 'lower', noise: 2 }],
  },
  {
    id: 'singleLeg', name: 'Single-leg stand', active: true,
    how: 'Stand on one leg, hands on hips, eyes open. Stop when the other foot touches down. Max 60 s.',
    fields: [
      { key: 'left', label: 'Left', type: 'seconds', better: 'higher', noise: 5 },
      { key: 'right', label: 'Right', type: 'seconds', better: 'higher', noise: 5 },
    ],
  },
]

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  heightCm: 178,
  setupDone: false,
  camDistanceM: 2.8,
  camHeightM: 1.0,
  setupNotes: '',
  camera: 'environment',
  mode: 'quick',
  stickers: false,
  timerSec: 10,
  burst: 3,
  ghostOpacity: 0.3,
  voice: true,
  liveGuide: true,
  noiseDeg: 3,
  noiseCm: 1,
  noiseOverride: {},
  persistWeeks: 2,
  tests: DEFAULT_TESTS,
  reminderDay: 6,
  reminderTime: '09:00',
}

class PostureDB extends Dexie {
  settings!: Table<Settings, string>
  sessions!: Table<Session, number>
  photos!: Table<Photo, number>
  testResults!: Table<TestResult, number>
  exercises!: Table<Exercise, number>
  exerciseLogs!: Table<ExerciseLog, number>

  constructor() {
    super('posture-tracker')
    this.version(1).stores({
      settings: 'id',
      sessions: '++id, date',
      photos: '++id, sessionId, view, [sessionId+view]',
      testResults: '++id, date, testId, sessionId',
      exercises: '++id, order',
      exerciseLogs: '++id, day, exerciseId, [day+exerciseId]',
    })
  }
}

export const db = new PostureDB()

export async function getSettings(): Promise<Settings> {
  // read-only on purpose: this also runs inside live queries
  const s = await db.settings.get('main')
  return s ? { ...DEFAULT_SETTINGS, ...s } : DEFAULT_SETTINGS
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const cur = await getSettings()
  await db.settings.put({ ...cur, ...patch, id: 'main' })
}

/** Completed sessions, oldest first. */
export async function allSessions(): Promise<Session[]> {
  return (await db.sessions.orderBy('date').toArray()).filter((s) => s.complete)
}

/** The baseline is the session I picked, or else my first one. */
export function baselineOf(sessions: Session[], settings: Settings): Session | undefined {
  return sessions.find((s) => s.id === settings.baselineSessionId) ?? sessions[0]
}

export async function deleteSession(id: number): Promise<void> {
  await db.transaction('rw', db.sessions, db.photos, db.testResults, async () => {
    await db.photos.where('sessionId').equals(id).delete()
    await db.testResults.where('sessionId').equals(id).delete()
    await db.sessions.delete(id)
  })
}

export const today = () => dayKey(new Date())
export function dayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
