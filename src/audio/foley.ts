// Handling sounds, synthesised on the fly (no files to download): the snap of
// a jewel case, a sleeve sliding, the clunk of a tape deck key, a needle
// landing, a page turning. Quiet, short, and with a touch of haptics on
// phones that support it.

export type Sound = 'snap' | 'slide' | 'clunk' | 'needle' | 'page' | 'whoosh' | 'tick'

let ctx: AudioContext | null = null
let out: GainNode | null = null
let noise: AudioBuffer | null = null
let enabled = true

function audio() {
  if (ctx) return ctx
  try {
    ctx = new AudioContext()
  } catch {
    return null
  }
  out = ctx.createGain()
  out.gain.value = 0.5
  out.connect(ctx.destination)
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return ctx
}

// Browsers only allow sound after the first tap or key press.
if (typeof window !== 'undefined') {
  const unlock = () => {
    const c = audio()
    if (c && c.state !== 'running') c.resume()
  }
  window.addEventListener('pointerdown', unlock, { passive: true })
  window.addEventListener('keydown', unlock)
}

export function setFoley(on: boolean) {
  enabled = on
}

function burst(c: AudioContext, at: number, dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass') {
  const src = c.createBufferSource()
  src.buffer = noise
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const g = c.createGain()
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + Math.min(0.004, dur / 4))
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(f).connect(g).connect(out!)
  src.start(at, Math.random() * 0.5, dur + 0.05)
  return f
}

function thump(c: AudioContext, at: number, freq: number, dur: number, gain: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(freq * 1.6, at)
  o.frequency.exponentialRampToValueAtTime(freq, at + dur * 0.4)
  const g = c.createGain()
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(gain, at + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(out!)
  o.start(at)
  o.stop(at + dur + 0.02)
}

const HAPTIC: Partial<Record<Sound, number | number[]>> = { snap: 12, clunk: [8, 30, 14], needle: 10, tick: 5 }

export function play(sound: Sound) {
  if (!enabled) return
  const c = audio()
  if (!c || c.state !== 'running' || !out) return
  const t = c.currentTime + 0.005
  switch (sound) {
    case 'snap': // jewel case hinge: two sharp plastic clicks
      burst(c, t, 0.03, 3200, 2, 0.5)
      burst(c, t + 0.045, 0.025, 4200, 3, 0.35)
      break
    case 'slide': // card against card
      {
        const f = burst(c, t, 0.45, 900, 0.8, 0.12)
        f.frequency.linearRampToValueAtTime(2200, t + 0.4)
      }
      break
    case 'clunk': // tape deck key: mechanism latch and a dull thud
      burst(c, t, 0.04, 1800, 1.5, 0.45)
      thump(c, t, 90, 0.12, 0.5)
      burst(c, t + 0.06, 0.03, 2600, 2, 0.2)
      break
    case 'needle': // stylus meeting vinyl
      thump(c, t, 60, 0.18, 0.35)
      for (let i = 0; i < 5; i++) burst(c, t + 0.05 + Math.random() * 0.25, 0.008, 5000, 1, 0.08 + Math.random() * 0.08, 'highpass')
      break
    case 'page': // paper flip
      {
        const f = burst(c, t, 0.22, 2500, 0.6, 0.1)
        f.frequency.exponentialRampToValueAtTime(5000, t + 0.2)
      }
      break
    case 'whoosh':
      {
        const f = burst(c, t, 0.5, 400, 0.7, 0.07, 'lowpass')
        f.frequency.exponentialRampToValueAtTime(1600, t + 0.35)
      }
      break
    case 'tick':
      burst(c, t, 0.012, 3500, 4, 0.2)
      break
  }
  const h = HAPTIC[sound]
  if (h && 'vibrate' in navigator) {
    try {
      navigator.vibrate(h)
    } catch {
      /* not allowed */
    }
  }
}
