// Era colouring for each format (ARCHITECTURE.md §8): EQ, saturation,
// wow & flutter, crackle and hiss. Every parameter ramps smoothly, so
// switching format or toggling effects never clicks.

export type Era = 'vinyl' | 'cassette' | 'cd'

interface EraParams {
  lowShelf: number // dB at 120 Hz
  highShelf: number // dB at 9 kHz
  lowpass: number // Hz
  saturation: number // wet mix 0..1
  wowDepth: number // seconds of delay modulation (slow)
  flutterDepth: number // seconds of delay modulation (fast)
  crackle: number // gain
  hiss: number // gain
}

const CLEAN: EraParams = {
  lowShelf: 0,
  highShelf: 0,
  lowpass: 22000,
  saturation: 0,
  wowDepth: 0,
  flutterDepth: 0,
  crackle: 0,
  hiss: 0,
}

const ERA: Record<Era, EraParams> = {
  vinyl: { lowShelf: 2.5, highShelf: -2, lowpass: 16000, saturation: 0.08, wowDepth: 0.00018, flutterDepth: 0, crackle: 0.22, hiss: 0.004 },
  cassette: { lowShelf: 1.5, highShelf: -4, lowpass: 12500, saturation: 0.3, wowDepth: 0.0005, flutterDepth: 0.00006, crackle: 0, hiss: 0.02 },
  cd: CLEAN,
}

const RAMP = 0.25 // seconds (time constant)

export class EraChain {
  readonly input: GainNode
  readonly output: GainNode
  private low: BiquadFilterNode
  private high: BiquadFilterNode
  private lp: BiquadFilterNode
  private dry: GainNode
  private wet: GainNode
  private delay: DelayNode
  private wowGain: GainNode
  private flutterGain: GainNode
  private crackleGain: GainNode
  private hissGain: GainNode
  private era: Era = 'cd'
  private enabled = true
  private noiseOpen = false

  constructor(private ctx: AudioContext) {
    this.input = ctx.createGain()
    this.output = ctx.createGain()

    this.low = Object.assign(ctx.createBiquadFilter(), { type: 'lowshelf' })
    this.low.frequency.value = 120
    this.high = Object.assign(ctx.createBiquadFilter(), { type: 'highshelf' })
    this.high.frequency.value = 9000
    this.lp = Object.assign(ctx.createBiquadFilter(), { type: 'lowpass' })
    this.lp.frequency.value = 22000
    this.lp.Q.value = 0.5

    // Saturation as a parallel wet/dry mix (a curve can't be ramped).
    const shaper = ctx.createWaveShaper()
    shaper.curve = saturationCurve(2.2)
    shaper.oversample = '2x'
    this.dry = ctx.createGain()
    this.wet = ctx.createGain()
    this.wet.gain.value = 0

    // Wow & flutter: a short delay line whose time is wobbled by two LFOs.
    this.delay = ctx.createDelay(0.05)
    this.delay.delayTime.value = 0.006
    const wow = Object.assign(ctx.createOscillator(), { type: 'sine' as OscillatorType })
    wow.frequency.value = 0.55 // ≈ one wobble per turn at 33⅓ rpm
    const flutter = Object.assign(ctx.createOscillator(), { type: 'sine' as OscillatorType })
    flutter.frequency.value = 6.5
    this.wowGain = ctx.createGain()
    this.flutterGain = ctx.createGain()
    this.wowGain.gain.value = 0
    this.flutterGain.gain.value = 0
    wow.connect(this.wowGain).connect(this.delay.delayTime)
    flutter.connect(this.flutterGain).connect(this.delay.delayTime)
    wow.start()
    flutter.start()

    this.input.connect(this.low).connect(this.high).connect(this.lp)
    this.lp.connect(this.dry).connect(this.delay)
    this.lp.connect(shaper).connect(this.wet).connect(this.delay)
    this.delay.connect(this.output)

    // Surface noise layers.
    this.crackleGain = ctx.createGain()
    this.crackleGain.gain.value = 0
    loopSource(ctx, crackleBuffer(ctx)).connect(this.crackleGain).connect(this.output)

    this.hissGain = ctx.createGain()
    this.hissGain.gain.value = 0
    const hissFilter = Object.assign(ctx.createBiquadFilter(), { type: 'highpass' as BiquadFilterType })
    hissFilter.frequency.value = 2500
    loopSource(ctx, noiseBuffer(ctx, 3)).connect(hissFilter).connect(this.hissGain).connect(this.output)

    this.apply()
  }

  setEra(era: Era) {
    this.era = era
    this.apply()
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    this.apply()
  }

  /** Crackle and hiss only sound while the medium is moving. */
  setNoiseOpen(open: boolean) {
    this.noiseOpen = open
    this.apply()
  }

  private apply() {
    const p = this.enabled ? ERA[this.era] : CLEAN
    const t = this.ctx.currentTime
    const set = (param: AudioParam, v: number) => param.setTargetAtTime(v, t, RAMP)
    set(this.low.gain, p.lowShelf)
    set(this.high.gain, p.highShelf)
    set(this.lp.frequency, p.lowpass)
    set(this.wet.gain, p.saturation)
    set(this.dry.gain, 1 - p.saturation * 0.6)
    set(this.wowGain.gain, p.wowDepth)
    set(this.flutterGain.gain, p.flutterDepth)
    set(this.crackleGain.gain, this.noiseOpen ? p.crackle : 0)
    set(this.hissGain.gain, this.noiseOpen ? p.hiss : 0)
  }
}

function saturationCurve(drive: number) {
  const n = 2048
  const curve = new Float32Array(n)
  const norm = Math.tanh(drive)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    curve[i] = Math.tanh(drive * x) / norm
  }
  return curve
}

function loopSource(ctx: AudioContext, buffer: AudioBuffer) {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  src.start()
  return src
}

function noiseBuffer(ctx: AudioContext, seconds: number) {
  const buf = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  return buf
}

/** Vinyl surface noise: sparse clicks and pops over a faint rumble. */
function crackleBuffer(ctx: AudioContext) {
  const seconds = 7
  const sr = ctx.sampleRate
  const buf = ctx.createBuffer(2, sr * seconds, sr)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    let rumble = 0
    for (let i = 0; i < d.length; i++) {
      rumble = rumble * 0.995 + (Math.random() * 2 - 1) * 0.005
      d[i] = rumble * 0.6
    }
    const clicks = seconds * 9
    for (let k = 0; k < clicks; k++) {
      const at = Math.floor(Math.random() * (d.length - 400))
      const big = Math.random() < 0.08
      const amp = (big ? 0.6 : 0.15) * (0.4 + Math.random() * 0.6) * (Math.random() < 0.5 ? -1 : 1)
      const len = big ? 160 + Math.random() * 200 : 12 + Math.random() * 40
      for (let j = 0; j < len; j++) d[at + j] += amp * Math.exp(-j / (len / 5)) * (j % 2 ? -0.7 : 1)
    }
  }
  return buf
}
