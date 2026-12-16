// Movement camera: live skeleton with green / yellow / red lines for squat and forward bend.
import { useEffect, useRef, useState } from 'react'
import { TopBar } from '../components/ui'
import { allSessions, dayKey, db, getSettings, today } from '../db'
import { beep, say, sleep, unlockAudio } from '../lib/audio'
import type { Pt } from '../lib/geometry'
import { canvasToBlob } from '../lib/image'
import { LM } from '../lib/metrics'
import {
  BendTracker, HEEL_LIFT_LIMIT, LIGHT_COLOR, SquatFrontTracker, SquatSideTracker, depthOf, leanLight, nearSide, sidePoints, squatSideFrame, type Light, type Side,
} from '../lib/movement'
import { videoDetector } from '../lib/pose'
import { back } from '../router'
import { upsertTestResult } from './Tests'

type Mode = 'squat-side' | 'squat-front' | 'bend'
const TITLE: Record<Mode, string> = { 'squat-side': 'Squat · side view', 'squat-front': 'Squat · front view', bend: 'Forward bend · side view' }
const HOW: Record<Mode, string> = {
  'squat-side': 'Stand side-on, whole body in the picture. Stand still for 2 seconds, then do 3 slow squats.',
  'squat-front': 'Face the camera, whole body in the picture. Stand still for 2 seconds, then do 3 slow squats.',
  bend: 'Stand side-on, whole body in the picture. Stand tall for 2 seconds, then bend forward slowly and reach for the floor.',
}

interface Seg2 { a: Pt; b: Pt; light: Light }

export function MoveCam({ mode }: { mode: Mode }) {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const raf = useRef(0)
  const running = useRef(false)
  const tracker = useRef<SquatSideTracker | SquatFrontTracker | BendTracker | null>(null)
  const bestFrame = useRef<{ canvas: HTMLCanvasElement; index: number } | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [fileUrl, setFileUrl] = useState<string>()
  const [aspect, setAspect] = useState(9 / 16)
  const [state, setState] = useState<'idle' | 'loading' | 'count' | 'live' | 'result'>('idle')
  const [count, setCount] = useState<number | null>(null)
  const [live, setLive] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Record<string, number | string> | null>(null)
  const [resultText, setResultText] = useState<string[]>([])
  const [shot, setShot] = useState<string>()

  // camera stream (unless a video file is used)
  useEffect(() => {
    if (fileUrl) return
    let stream: MediaStream | null = null
    let dead = false
    navigator.mediaDevices?.getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then((s) => {
        stream = s
        if (dead) return s.getTracks().forEach((t) => t.stop())
        if (video.current) {
          video.current.srcObject = s
          void video.current.play().catch(() => undefined)
        }
      })
      .catch(() => setError('The camera did not start. You can pick a video from Photos instead.'))
    if (!navigator.mediaDevices?.getUserMedia) setError('No camera access here. Pick a video from Photos instead.')
    return () => {
      dead = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [facing, fileUrl])

  useEffect(() => () => {
    running.current = false
    cancelAnimationFrame(raf.current)
  }, [])

  const draw = (lm: Pt[], segs: Seg2[]) => {
    const c = overlay.current
    const v = video.current
    if (!c || !v) return
    if (c.width !== v.videoWidth) {
      c.width = v.videoWidth
      c.height = v.videoHeight
    }
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    if (!lm.length) return
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(5, c.width / 90)
    for (const s of segs) {
      ctx.strokeStyle = LIGHT_COLOR[s.light]
      ctx.beginPath()
      ctx.moveTo(s.a.x * c.width, s.a.y * c.height)
      ctx.lineTo(s.b.x * c.width, s.b.y * c.height)
      ctx.stroke()
    }
    ctx.fillStyle = '#fff'
    for (const s of segs)
      for (const p of [s.a, s.b]) {
        ctx.beginPath()
        ctx.arc(p.x * c.width, p.y * c.height, ctx.lineWidth * 0.7, 0, Math.PI * 2)
        ctx.fill()
      }
  }

  const snapshot = (index: number) => {
    const v = video.current
    const o = overlay.current
    if (!v || !o || !v.videoWidth) return
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * scale)
    c.height = Math.round(v.videoHeight * scale)
    const ctx = c.getContext('2d')!
    ctx.drawImage(v, 0, 0, c.width, c.height)
    ctx.drawImage(o, 0, 0, c.width, c.height)
    bestFrame.current = { canvas: c, index }
  }

  const finish = async () => {
    if (!running.current && state === 'result') return
    running.current = false
    cancelAnimationFrame(raf.current)
    const t = tracker.current
    const lines: string[] = []
    let values: Record<string, number | string> | null = null
    if (t instanceof SquatSideTracker) {
      const r = t.result()
      if (r) {
        values = { depth: r.depth, torsoLean: r.torsoLean, heelsLift: r.heelsLift ? 'yes' : 'no' }
        lines.push(`Squats seen: ${r.reps}`, `Depth: ${r.depth}`, `Torso lean at the bottom: ${r.torsoLean}°`, `Heels lift: ${r.heelsLift ? 'yes' : 'no'} (please check with your own eyes too)`)
      }
    } else if (t instanceof SquatFrontTracker) {
      const r = t.result()
      if (r) {
        values = { kneesIn: r.kneesIn ? 'yes' : 'no' }
        lines.push(`Knees fall inward: ${r.kneesIn ? 'yes' : 'no'}`, `Smallest knee/ankle width: ${r.minRatio} (under 0.85 = knees inside the feet)`)
      }
    } else if (t instanceof BendTracker) {
      const r = t.result()
      if (r) {
        values = { gap: r.gap }
        lines.push(`Fingertips to floor: ${r.gap} cm`)
      }
    }
    if (!values) lines.push('I could not see the movement. Check that your whole body is in the picture and try again.')
    setResult(values)
    setResultText(lines)
    setShot(bestFrame.current?.canvas.toDataURL('image/jpeg', 0.8))
    setState('result')
    beep(1300, 200)
  }

  const start = async () => {
    unlockAudio()
    setError('')
    setState('loading')
    let detect: Awaited<ReturnType<typeof videoDetector>>
    try {
      detect = await videoDetector()
    } catch {
      setError('The pose model did not load. Check your internet connection once, then it works offline.')
      setState('idle')
      return
    }
    const settings = await getSettings()
    const v = video.current!
    if (fileUrl) {
      v.currentTime = 0
      await v.play().catch(() => undefined)
    } else {
      setState('count')
      void say(HOW[mode], settings.voice)
      for (let s = 5; s > 0; s--) {
        setCount(s)
        beep(s <= 3 ? 1200 : 700, 120)
        await sleep(1000)
      }
      setCount(null)
      beep(1800, 250)
    }
    tracker.current = mode === 'squat-side' ? new SquatSideTracker() : mode === 'squat-front' ? new SquatFrontTracker() : new BendTracker(settings.heightCm)
    bestFrame.current = null
    running.current = true
    setState('live')
    const t0 = performance.now()
    let lastTs = -1
    let side: Side | null = null
    let frame = 0
    const loop = () => {
      if (!running.current) return
      const now = performance.now()
      if (v.ended || now - t0 > 40_000) return void finish()
      if (v.readyState >= 2 && v.currentTime !== lastTs) {
        lastTs = v.currentTime
        let lm: Pt[] = []
        try {
          lm = detect(v, now)
        } catch { /* skip frame */ }
        if (lm.length >= 33) {
          const px = lm.map((p) => ({ ...p, x: p.x * v.videoWidth, y: p.y * v.videoHeight }))
          const t = tracker.current
          const segs: Seg2[] = []
          if (t instanceof SquatSideTracker) {
            side ??= nearSide(lm)
            const f = squatSideFrame(px, side)
            t.push(f)
            const p = sidePoints(lm, side)
            const rise = t.heelRise(f)
            const depth = depthOf(f.hipBelowKnee)
            segs.push(
              { a: p.shoulder, b: p.hip, light: leanLight(f.torsoLean) },
              { a: p.hip, b: p.knee, light: f.kneeAngle > 150 ? 'good' : depth === 'above parallel' ? 'warn' : 'good' },
              { a: p.knee, b: p.ankle, light: 'good' },
              { a: p.heel, b: p.toe, light: rise > HEEL_LIFT_LIMIT ? 'bad' : rise > HEEL_LIFT_LIMIT * 0.6 ? 'warn' : 'good' },
            )
            setLive(`Knee ${f.kneeAngle.toFixed(0)}° · lean ${f.torsoLean.toFixed(0)}° · ${f.kneeAngle < 150 ? depth : 'standing'}${rise > HEEL_LIFT_LIMIT ? ' · HEEL UP' : ''}`)
            const r = t.result()
            draw(lm, segs)
            if (r && r.bottomIndex === t.frames - 1) snapshot(r.bottomIndex)
          } else if (t instanceof SquatFrontTracker) {
            t.push(px)
            const bad: Light = t.liveKneesIn(px) ? 'bad' : 'good'
            segs.push(
              { a: lm[LM.lHip], b: lm[LM.lKnee], light: bad }, { a: lm[LM.lKnee], b: lm[LM.lAnkle], light: bad },
              { a: lm[LM.rHip], b: lm[LM.rKnee], light: bad }, { a: lm[LM.rKnee], b: lm[LM.rAnkle], light: bad },
              { a: lm[LM.lShoulder], b: lm[LM.rShoulder], light: 'good' }, { a: lm[LM.lHip], b: lm[LM.rHip], light: 'good' },
            )
            setLive(bad === 'bad' ? 'Knees inside the feet' : 'Knees OK')
            draw(lm, segs)
            if (t.bottomIndex === t.frames - 1) snapshot(t.bottomIndex)
          } else if (t instanceof BendTracker) {
            side ??= nearSide(lm)
            const gap = t.push(px, side)
            const p = sidePoints(lm, side)
            const light: Light = gap == null ? 'good' : gap <= 0 ? 'good' : gap < 15 ? 'warn' : 'bad'
            segs.push({ a: p.shoulder, b: p.hip, light: 'good' }, { a: p.hip, b: p.knee, light: 'good' }, { a: p.knee, b: p.ankle, light: 'good' }, { a: p.shoulder, b: p.finger, light })
            setLive(gap == null ? 'Standing… now bend forward' : `Fingertips to floor: ${gap.toFixed(0)} cm`)
            draw(lm, segs)
            if (t.bottomIndex === t.frames - 1 && gap != null) snapshot(t.bottomIndex)
          }
        } else {
          draw([], [])
          if (frame % 10 === 0) setLive('I cannot see you. Step back until your whole body is in the picture.')
        }
        frame++
      }
      raf.current = requestAnimationFrame(loop)
    }
    raf.current = requestAnimationFrame(loop)
  }

  const save = async () => {
    if (!result) return
    const testId = mode === 'bend' ? 'bend' : 'squat'
    await upsertTestResult(testId, result)
    const best = bestFrame.current
    if (best) {
      const sessions = await allSessions()
      const s = sessions.reverse().find((x) => dayKey(new Date(x.date)) === today())
      await db.photos.add({ sessionId: s?.id ?? 0, view: mode, shot: 0, blob: await canvasToBlob(best.canvas, 0.8), width: best.canvas.width, height: best.canvas.height, auto: [], points: [], stickers: {}, metrics: {} })
    }
    back()
  }

  return (
    <div className="page full">
      <TopBar title={TITLE[mode]} />
      <div className="stack">
        {error && <div className="note">{error}</div>}
        {state === 'result' ? (
          <>
            {shot && <img src={shot} alt="Deepest frame" style={{ width: '100%', borderRadius: 12 }} />}
            <div className="card">
              <ul className="list">{resultText.map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
            {result && <button className="btn primary big" onClick={save}>Save to my tests</button>}
            <button className="btn" onClick={() => setState('idle')}>Try again</button>
          </>
        ) : (
          <>
            <div className="camwrap" style={{ aspectRatio: `${aspect}`, width: `min(100%, calc(62vh * ${aspect}))` }}>
              <video ref={video} playsInline muted autoPlay={!fileUrl} src={fileUrl} onLoadedMetadata={(e) => e.currentTarget.videoWidth && setAspect(e.currentTarget.videoWidth / e.currentTarget.videoHeight)} />
              <canvas ref={overlay} className="ov" />
              {count != null && <div className="count">{count}<small>get ready</small></div>}
            </div>
            {state === 'live' ? (
              <>
                <p className="center" style={{ fontSize: 19, fontWeight: 700, minHeight: 54 }}>{live}</p>
                <button className="btn primary big" onClick={finish}>Done</button>
              </>
            ) : state === 'idle' ? (
              <>
                <p className="dim">{HOW[mode]}</p>
                <p className="small dim">Lines: <b style={{ color: LIGHT_COLOR.good }}>green</b> = good, <b style={{ color: LIGHT_COLOR.warn }}>yellow</b> = borderline, <b style={{ color: LIGHT_COLOR.bad }}>red</b> = problem.</p>
                <button className="btn primary big" onClick={start}>{fileUrl ? 'Analyse this video' : 'Start (5 s countdown)'}</button>
                <div className="row">
                  {!fileUrl && <button className="btn grow" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>Flip camera</button>}
                  <label className="btn grow">
                    {fileUrl ? 'Pick another video' : 'Use a video from Photos'}
                    <input type="file" accept="video/*" hidden onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        setFileUrl(URL.createObjectURL(f))
                        setError('')
                      }
                    }} />
                  </label>
                </div>
              </>
            ) : (
              <p className="center dim">{state === 'loading' ? 'Loading the pose model…' : 'Get in position…'}</p>
            )}
          </>
        )}
        <p className="disclaimer">One camera sees only 2D. Use these results as a helper, and trust your physiotherapist’s eyes more.</p>
      </div>
    </div>
  )
}
