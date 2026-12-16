// Beeps and voice, so I can follow the check without looking at the phone.
let ctx: AudioContext | null = null

/** Call from a tap. iOS only allows sound after a user action. */
export function unlockAudio(): void {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    void ctx.resume()
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      speechSynthesis.speak(u)
    }
  } catch {
    /* no sound available */
  }
}

export function beep(freq = 880, ms = 150, volume = 0.4): void {
  if (!ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = freq
  gain.gain.value = volume
  osc.connect(gain).connect(ctx.destination)
  const t = ctx.currentTime
  osc.start(t)
  gain.gain.setValueAtTime(volume, t + ms / 1000 - 0.02)
  gain.gain.linearRampToValueAtTime(0, t + ms / 1000)
  osc.stop(t + ms / 1000)
}

/** Speak a sentence. Resolves when done (or after a safety timeout). */
export function say(text: string, enabled = true): Promise<void> {
  return new Promise((resolve) => {
    if (!enabled || !('speechSynthesis' in window)) return resolve()
    let done = false
    const finish = () => {
      if (!done) {
        done = true
        resolve()
      }
    }
    try {
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'en-US'
      u.rate = 1
      u.onend = finish
      u.onerror = finish
      speechSynthesis.speak(u)
    } catch {
      finish()
    }
    setTimeout(finish, 1500 + text.length * 90)
  })
}

export function stopSpeaking(): void {
  try {
    speechSynthesis.cancel()
  } catch {
    /* ignore */
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
