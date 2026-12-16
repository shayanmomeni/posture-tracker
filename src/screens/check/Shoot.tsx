// Hands-free capture: voice cue -> countdown beeps -> 3 photos -> next view.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { CameraStage, type CameraHandle } from '../../components/CameraStage'
import { db, saveSettings, type Settings } from '../../db'
import { useBlobUrl } from '../../hooks'
import { beep, say, sleep, stopSpeaking, unlockAudio } from '../../lib/audio'
import { blobToCanvas } from '../../lib/image'
import { askMotionPermission, useTilt, type Tilt } from '../../lib/level'
import { VIEW_LABEL, type View } from '../../lib/metrics'
import { videoDetector, warmUp } from '../../lib/pose'
import { measure, roughDistanceM, setupHints, type Hint, type Target } from '../../lib/setupGuide'
import type { Pt } from '../../lib/geometry'
import { STANCE_CUE, STANCE_CUE_STICKERS, VIEW_CUE, savePhoto } from './capture'

interface Props {
  sessionId: number
  views: View[]
  settings: Settings
  stickers: boolean
  startWithFiles?: boolean
  levelOn?: boolean
  onDone: () => void
  onCancel: () => void
}

interface Raw { view: View; shot: number; canvas: HTMLCanvasElement; tilt: Tilt | null }

export function Shoot({ sessionId, views, settings, stickers, startWithFiles, levelOn, onDone, onCancel }: Props) {
  const cam = useRef<CameraHandle>(null)
  const runId = useRef(0)
  const [useFiles, setUseFiles] = useState(!!startWithFiles)
  const [camError, setCamError] = useState('')
  const [facing, setFacing] = useState(settings.camera)
  const [ghost, setGhost] = useState(settings.ghostOpacity)
  const [motionOn, setMotionOn] = useState(!!levelOn)
  const [viewIdx, setViewIdx] = useState(0)
  const [state, setState] = useState<'idle' | 'guide' | 'running' | 'processing'>('idle')
  const [hints, setHints] = useState<Hint[] | null>(null)
  const [guideInfo, setGuideInfo] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [flash, setFlash] = useState(false)
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState('')
  const [files, setFiles] = useState<Partial<Record<View, File[]>>>({})
  const tilt = useTilt(motionOn)
  const tiltRef = useRef<Tilt | null>(null)
  tiltRef.current = tilt

  const view = views[viewIdx]
  const ghostPhoto = useLiveQuery(
    async () => (settings.baselineSessionId ? (await db.photos.where('[sessionId+view]').equals([settings.baselineSessionId, view]).first()) ?? null : null),
    [settings.baselineSessionId, view],
  )
  const ghostUrl = useBlobUrl(ghostPhoto?.blob)

  useEffect(() => {
    void warmUp().catch(() => undefined)
    return () => {
      runId.current++
      stopSpeaking()
    }
  }, [])

  // on non-iOS browsers motion needs no permission
  useEffect(() => {
    const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: unknown } }).DeviceMotionEvent
    if (DM && typeof DM.requestPermission !== 'function') setMotionOn(true)
  }, [])

  const enableLevel = async () => setMotionOn(await askMotionPermission())

  const process = async (raws: Raw[]) => {
    setState('processing')
    let missing = 0
    let err = ''
    for (let i = 0; i < raws.length; i++) {
      setProgress(`Measuring photo ${i + 1} of ${raws.length}…`)
      const r = raws[i]
      const res = await savePhoto(sessionId, r.view, r.shot, r.canvas, r.tilt)
      if (!res.found) missing++
      if (res.error) err = res.error
    }
    if (err) alert(err)
    else if (missing) alert(`No person found in ${missing} photo(s). You can place the points by hand in the next step, or retake.`)
    onDone()
  }

  /**
   * Live setup guide: watches the camera and says what to change (distance, camera height, tilt, position).
   * Ends when everything is good for 2 seconds (if stopWhenOk), or after maxMs.
   */
  const runGuide = async (alive: () => boolean, v: View, maxMs: number, stopWhenOk: boolean): Promise<boolean> => {
    let detect: Awaited<ReturnType<typeof videoDetector>>
    try {
      detect = await videoDetector()
    } catch {
      return false
    }
    let target: Target | null = null
    if (settings.baselineSessionId) {
      const base = await db.photos.where('[sessionId+view]').equals([settings.baselineSessionId, v]).first()
      const m = base ? measure(base.points, v) : null
      if (m) target = { scale: m.scale, ankleX: m.ankleX }
    }
    const t0 = performance.now()
    let okSince = 0
    let lastSay = 0
    let lastCode = ''
    let saidGood = false
    while (alive() && performance.now() - t0 < maxMs) {
      const video = cam.current?.video()
      if (video && video.readyState >= 2 && video.videoWidth) {
        let lm: Pt[] = []
        try {
          lm = detect(video, performance.now())
        } catch { /* skip this frame */ }
        const hs = setupHints({ lm, view: v, aspect: video.videoWidth / video.videoHeight, tilt: tiltRef.current, target })
        setHints(hs)
        const m = measure(lm, v)
        setGuideInfo(m && facing === 'environment' ? `Camera distance: roughly ${roughDistanceM(m.scale, settings.heightCm).toFixed(1)} m` : '')
        const now = performance.now()
        if (!hs.length) {
          if (!okSince) okSince = now
          if (now - okSince > 2000) {
            if (stopWhenOk) return true
            if (!saidGood) {
              saidGood = true
              beep(1300, 200)
              void say('Setup is good.', settings.voice)
            }
          }
        } else {
          okSince = 0
          saidGood = false
          if ((hs[0].code !== lastCode && now - lastSay > 2500) || now - lastSay > 7000) {
            lastCode = hs[0].code
            lastSay = now
            void say(hs[0].say, settings.voice)
          }
        }
      }
      await sleep(300)
    }
    return false
  }

  /** Only check the setup, take no photos. */
  const checkOnly = async () => {
    const id = ++runId.current
    unlockAudio()
    if (!motionOn) void enableLevel()
    setHints(null)
    setState('guide')
    setMessage('Checking your setup. Go and stand on your mark.')
    await runGuide(() => runId.current === id, views[viewIdx], 120_000, false)
    if (runId.current === id) stop()
  }

  const run = async () => {
    const id = ++runId.current
    const alive = () => runId.current === id
    unlockAudio()
    if (!motionOn) void enableLevel()
    void saveSettings({ camera: facing, ghostOpacity: ghost })
    let lock: { release: () => Promise<void> } | null = null
    try {
      lock = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null
    } catch { /* not supported */ }
    const raws: Raw[] = []
    let guided = false
    if (settings.liveGuide) {
      guided = true
      setViewIdx(0)
      setHints(null)
      setState('guide')
      setMessage('Checking your setup. Go and stand on your mark.')
      await say(`${VIEW_CUE[views[0]]} Stand on your mark. I will check your setup.`, settings.voice)
      if (!alive()) return
      const ok = await runGuide(alive, views[0], 45_000, true)
      if (!alive()) return
      await say(ok ? 'Setup is good. Stay there.' : 'I could not confirm the setup. I take the photos anyway.', settings.voice)
      if (!alive()) return
      setHints(null)
    }
    setState('running')
    for (let i = 0; i < views.length; i++) {
      const v = views[i]
      setViewIdx(i)
      setMessage(VIEW_CUE[v])
      if (!(guided && i === 0)) await say(VIEW_CUE[v], settings.voice)
      if (!alive()) return
      await say(stickers && (v === 'right' || v === 'left') ? STANCE_CUE_STICKERS : STANCE_CUE, settings.voice)
      if (!alive()) return
      setMessage('Stand still…')
      for (let s = settings.timerSec; s > 0; s--) {
        setCount(s)
        beep(s <= 3 ? 1200 : 700, s <= 3 ? 200 : 100)
        await sleep(1000)
        if (!alive()) return
      }
      setCount(null)
      for (let k = 0; k < settings.burst; k++) {
        const c = cam.current?.grab()
        beep(1800, 90)
        setFlash(true)
        setTimeout(() => setFlash(false), 60)
        if (c) raws.push({ view: v, shot: k, canvas: c, tilt: tiltRef.current })
        setMessage(`Photo ${k + 1} of ${settings.burst}`)
        await sleep(1200)
        if (!alive()) return
      }
      beep(900, 120)
      await sleep(150)
      beep(1300, 200)
      await say(i < views.length - 1 ? 'Good.' : 'All photos done. Come back to the phone.', settings.voice)
      if (!alive()) return
    }
    void lock?.release().catch(() => undefined)
    if (!raws.length) {
      setState('idle')
      setCamError('The camera gave no picture. Use the photo option below.')
      setUseFiles(true)
      return
    }
    await process(raws)
  }

  const stop = () => {
    runId.current++
    stopSpeaking()
    setCount(null)
    setState('idle')
    setViewIdx(0)
    setMessage('')
    setHints(null)
  }

  const processFiles = async () => {
    setState('processing')
    const raws: Raw[] = []
    for (const v of views) {
      const list = (files[v] ?? []).slice(0, 5)
      for (let k = 0; k < list.length; k++) {
        setProgress(`Reading ${VIEW_LABEL[v]} photo ${k + 1}…`)
        raws.push({ view: v, shot: k, canvas: await blobToCanvas(list[k]), tilt: null })
      }
    }
    await process(raws)
  }

  if (state === 'processing')
    return (
      <div className="card center stack">
        <h2>Measuring…</h2>
        <p className="dim">{progress}</p>
        <p className="small dim">The first time takes longer, because the pose model (30 MB) is loaded.</p>
      </div>
    )

  if (useFiles) {
    const ready = views.every((v) => (files[v]?.length ?? 0) > 0)
    return (
      <div className="stack">
        {camError && <div className="note">{camError}</div>}
        <div className="card">
          <h2>Use the iPhone camera or Photos</h2>
          <p className="dim small">Tip: use the iPhone Camera app with its 10 s timer. It takes a burst of photos. Pick 1 to 3 photos per view. More photos = less noise.</p>
        </div>
        {views.map((v) => (
          <div className="card stack" key={v}>
            <h2>{VIEW_LABEL[v]} {files[v]?.length ? <span className="pill good">{files[v]!.length} photo(s)</span> : null}</h2>
            <p className="dim small">{VIEW_CUE[v]}</p>
            <div className="row">
              <label className="btn grow">
                Take photo
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.length && setFiles((f) => ({ ...f, [v]: [...(f[v] ?? []), ...Array.from(e.target.files!)] }))} />
              </label>
              <label className="btn grow">
                Pick from Photos
                <input type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files?.length && setFiles((f) => ({ ...f, [v]: Array.from(e.target.files!) }))} />
              </label>
            </div>
          </div>
        ))}
        <button className="btn primary big" disabled={!ready} onClick={processFiles}>Measure photos</button>
        {!camError && <button className="btn ghost" onClick={() => setUseFiles(false)}>Use the live camera instead</button>}
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="row">
        <h2 className="grow">{VIEW_LABEL[view]} <span className="dim small">({viewIdx + 1} of {views.length})</span></h2>
        {state === 'idle' && <button className="btn small" onClick={() => setFacing(facing === 'environment' ? 'user' : 'environment')}>Flip camera</button>}
      </div>
      <CameraStage
        ref={cam} facing={facing} view={view} ghostUrl={ghostUrl} ghostOpacity={ghost} tilt={tilt}
        count={count} countLabel={state === 'running' ? 'stand still' : undefined} flash={flash}
        onError={(m) => {
          setCamError(m)
          setUseFiles(true)
        }}
      />
      {state === 'idle' ? (
        <>
          {!motionOn && <button className="btn small" style={{ width: '100%' }} onClick={enableLevel}>Turn on the level check</button>}
          {ghostUrl && (
            <label className="field">
              <span>Ghost of my baseline photo: {Math.round(ghost * 100)}%</span>
              <input type="range" min={0} max={0.6} step={0.05} value={ghost} onChange={(e) => setGhost(Number(e.target.value))} />
            </label>
          )}
          <div className="note info small">
            Turn the volume up and switch silent mode off (the switch on the side of the iPhone). After you tap Start, the app {settings.liveGuide ? 'first checks your setup by voice (distance, camera height, position), then' : ''} talks you through {views.length} view(s). Each one: voice cue, {settings.timerSec} s countdown, {settings.burst} photos. You do not need to touch the phone again.
          </div>
          <button className="btn primary big" onClick={run}>Start</button>
          <button className="btn" onClick={checkOnly}>Only check my setup (no photos)</button>
          <button className="btn ghost" onClick={() => setUseFiles(true)}>Camera problem? Use iPhone camera or Photos</button>
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
        </>
      ) : (
        <>
          <p className="center" style={{ fontSize: 20, fontWeight: 600, minHeight: 58 }}>{message}</p>
          {state === 'guide' && (
            <div className="card">
              {hints == null ? (
                <p className="dim center" style={{ margin: 0 }}>Looking…</p>
              ) : hints.length === 0 ? (
                <p className="center" style={{ margin: 0, color: 'var(--accent)', fontSize: 22, fontWeight: 800 }}>✓ Setup is good</p>
              ) : (
                <ul className="list">
                  {hints.map((h, i) => <li key={h.code} style={{ fontWeight: i === 0 ? 800 : 400, color: i === 0 ? 'var(--warn)' : 'var(--dim)' }}>{i === 0 ? '→ ' : ''}{h.text}</li>)}
                </ul>
              )}
              {guideInfo && <p className="small dim center" style={{ margin: '8px 0 0' }}>{guideInfo}</p>}
            </div>
          )}
          <button className="btn danger" onClick={stop}>Stop</button>
        </>
      )}
    </div>
  )
}
