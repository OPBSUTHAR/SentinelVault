/**
 * Small Web Audio helper for the session-termination countdown.
 * The AudioContext is created/resumed on the first user gesture so the
 * short warning tones are allowed to play later when the idle timer fires.
 */
let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext || (window as any).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!audioCtx) audioCtx = new Ctor()
    return audioCtx
  } catch {
    return null
  }
}

export function unlockAudio(): void {
  const ctx = getAudioContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {})
  }
}

/** Attach one-time/global gesture listeners that unlock audio playback. */
export function ensureAudioActivation(): void {
  if (typeof window === 'undefined') return
  const handler = () => unlockAudio()
  window.addEventListener('pointerdown', handler, { passive: true })
  window.addEventListener('keydown', handler)
  window.addEventListener('touchstart', handler, { passive: true })
}

/** One clear tick per countdown second, with a sharper double-beep on the last second. */
export function playCountdownTone(secondsLeft: number): void {
  const ctx = getAudioContext()
  if (!ctx) return
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {})
  }
  try {
    const now = ctx.currentTime
    const base = secondsLeft <= 1 ? 1040 : 620 + Math.max(0, 5 - secondsLeft) * 60

    const beep = (start: number, frequency: number, duration: number, volume: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + duration + 0.03)
    }

    beep(now, base, 0.26, 0.18)
    if (secondsLeft <= 1) beep(now + 0.3, base * 1.25, 0.32, 0.16)
  } catch {
    /* audio unavailable — visual countdown still works */
  }
}
