import { contentExists, contentUrl, type Album, type Track } from '../content/album'
import { EraChain, type Era } from './eraChain'

// The audio engine (ARCHITECTURE.md §8). The playing element's clock is the
// master clock for every visual: players, lyrics and audio-reactive light.

export interface EngineSnapshot {
  track: number
  playing: boolean
  loading: boolean
  duration: number
  era: Era
  effects: boolean
  usingPlaceholder: boolean
  /** Length of every track in seconds (0 until known), index = track − 1. */
  durations: number[]
  /** Vinyl and tape stop at the end of a side until it is flipped. */
  awaitingFlip: boolean
}

export interface Levels {
  bass: number
  mid: number
  treble: number
  overall: number
}

type Listener = () => void

export class AudioEngine {
  private ctx: AudioContext | null = null
  private chain: EraChain | null = null
  private analyser: AnalyserNode | null = null
  private freq: Uint8Array<ArrayBuffer> = new Uint8Array(0)
  private decks: [HTMLAudioElement, HTMLAudioElement]
  private active = 0
  private sources = new Map<number, string>()
  private listeners = new Set<Listener>()
  private levels: Levels = { bass: 0, mid: 0, treble: 0, overall: 0 }
  private lastClock = { media: 0, perf: 0 }
  private snap: EngineSnapshot = {
    track: 1,
    playing: false,
    loading: false,
    duration: 0,
    era: 'cd',
    effects: true,
    usingPlaceholder: true,
    durations: [],
    awaitingFlip: false,
  }
  private ramp = 0

  constructor(private album: Album) {
    this.decks = [makeDeck(), makeDeck()]
    for (const deck of this.decks) {
      deck.addEventListener('ended', () => deck === this.deck && this.next(true))
      deck.addEventListener('loadedmetadata', () => deck === this.deck && this.update({ duration: deck.duration }))
      deck.addEventListener('waiting', () => deck === this.deck && this.update({ loading: true }))
      deck.addEventListener('playing', () => deck === this.deck && this.update({ loading: false }))
      deck.addEventListener('timeupdate', () => deck === this.deck && this.maybePreloadNext())
    }
    this.setupMediaSession()
  }

  /** Works out which tracks have real audio uploaded; the rest use placeholders. */
  async init() {
    const results = await Promise.all(
      this.album.tracks.map(async (t) => [t, await contentExists(t.audio)] as const),
    )
    for (const [t, real] of results) this.sources.set(t.number, contentUrl(real ? t.audio : placeholderPath(t)))
    this.update({ usingPlaceholder: results.some(([, real]) => !real), durations: this.album.tracks.map(() => 0) })
    this.load(this.snap.track)
    this.probeDurations()
  }

  /** Reads every track's length (headers only) so records can lay out their grooves. */
  private probeDurations() {
    for (const t of this.album.tracks) {
      const probe = new Audio()
      probe.preload = 'metadata'
      probe.addEventListener(
        'loadedmetadata',
        () => {
          const durations = [...this.snap.durations]
          durations[t.number - 1] = probe.duration
          this.update({ durations })
          probe.removeAttribute('src')
          probe.load()
        },
        { once: true },
      )
      probe.src = this.sources.get(t.number)!
    }
  }

  // ---- Sides (vinyl and cassette) ----

  sideOf(track: number): 'A' | 'B' {
    return this.album.sides.A.includes(track) ? 'A' : 'B'
  }

  /** Seconds into the current side at which a track starts. */
  sideOffset(track: number): number {
    const side = this.album.sides[this.sideOf(track)]
    let t = 0
    for (const n of side) {
      if (n === track) break
      t += this.snap.durations[n - 1] || 0
    }
    return t
  }

  /** Turn the record or tape over and play the other side from the top. */
  async flip() {
    const other = this.sideOf(this.snap.track) === 'A' ? 'B' : 'A'
    this.update({ awaitingFlip: false })
    await this.select(this.album.sides[other][0], true)
  }

  // ---- Subscription (for React's useSyncExternalStore) ----

  subscribe = (fn: Listener) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getSnapshot = () => this.snap

  private update(patch: Partial<EngineSnapshot>) {
    this.snap = { ...this.snap, ...patch }
    this.listeners.forEach((l) => l())
  }

  // ---- Transport ----

  get deck() {
    return this.decks[this.active]
  }

  get trackInfo(): Track {
    return this.album.tracks.find((t) => t.number === this.snap.track)!
  }

  async play() {
    this.ensureGraph()
    if (this.ctx!.state !== 'running') await this.ctx!.resume()
    if (this.snap.awaitingFlip) return this.flip()
    try {
      const era = this.snap.era
      // Vinyl spins up under the needle; tape wobbles as the capstan grabs.
      if (era === 'vinyl') this.rampRate(0.55, 1, 450)
      else if (era === 'cassette') this.rampRate(0.88, 1, 180)
      else this.setRate(1)
      await this.deck.play()
      this.chain!.setNoiseOpen(true)
      this.update({ playing: true })
      this.updateMediaSession()
    } catch (err) {
      console.warn('Playback was blocked', err)
    }
  }

  pause() {
    const deck = this.deck
    this.chain?.setNoiseOpen(false)
    this.update({ playing: false })
    const era = this.snap.era
    // A turntable winds down with a falling pitch; a tape stops with a short drag.
    if (era === 'vinyl' && !deck.paused) this.rampRate(1, 0.25, 700, () => deck.pause())
    else if (era === 'cassette' && !deck.paused) this.rampRate(1, 0.8, 120, () => deck.pause())
    else deck.pause()
  }

  private setRate(r: number) {
    cancelAnimationFrame(this.ramp)
    for (const d of this.decks) d.playbackRate = r
  }

  private rampRate(from: number, to: number, ms: number, done?: () => void) {
    cancelAnimationFrame(this.ramp)
    const deck = this.deck
    const start = performance.now()
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / ms)
      const e = to > from ? 1 - (1 - k) ** 2 : k * k
      deck.playbackRate = from + (to - from) * e
      if (k < 1) this.ramp = requestAnimationFrame(step)
      else {
        if (done) done()
        deck.playbackRate = 1
      }
    }
    deck.playbackRate = from
    this.ramp = requestAnimationFrame(step)
  }

  toggle() {
    return this.snap.playing ? this.pause() : this.play()
  }

  async select(number: number, autoplay = this.snap.playing) {
    if (this.snap.awaitingFlip) this.update({ awaitingFlip: false })
    if (number === this.snap.track && this.deck.src) {
      this.seek(0)
      if (autoplay) await this.play()
      return
    }
    this.deck.pause()
    // If the next track was preloaded on the other deck, swap to it.
    const other = this.decks[1 - this.active]
    if (other.dataset.track === String(number)) {
      this.active = 1 - this.active
      this.deck.currentTime = 0
    } else {
      this.load(number)
    }
    this.update({ track: number, duration: this.deck.duration || 0 })
    this.updateMediaSession()
    if (autoplay) await this.play()
  }

  /** Select a track and jump to a point in it (used by the tonearm). */
  async selectAt(number: number, seconds: number, autoplay = this.snap.playing) {
    if (number !== this.snap.track) await this.select(number, false)
    const d = this.deck
    const go = () => {
      this.seek(seconds)
      if (autoplay) this.play()
    }
    if (d.readyState >= 1) go()
    else d.addEventListener('loadedmetadata', go, { once: true })
  }

  next(fromEnd = false) {
    const n = this.snap.track
    // Records and tapes stop at the end of a side.
    if (fromEnd && this.snap.era !== 'cd') {
      const side = this.album.sides[this.sideOf(n)]
      if (n === side[side.length - 1]) {
        this.pause()
        this.update({ awaitingFlip: true })
        return
      }
    }
    if (n >= this.album.tracks.length) {
      if (fromEnd) {
        this.pause()
        this.select(1, false)
      }
      return
    }
    this.select(n + 1, fromEnd ? true : this.snap.playing)
  }

  previous() {
    // Like a real player: restart the track unless we're at its very start.
    if (this.time() > 3 || this.snap.track === 1) this.seek(0)
    else this.select(this.snap.track - 1)
  }

  seek(seconds: number) {
    const d = this.deck
    d.currentTime = Math.max(0, Math.min(seconds, (d.duration || 0) - 0.05))
    this.lastClock = { media: d.currentTime, perf: performance.now() }
  }

  setEra(era: Era) {
    this.chain?.setEra(era)
    this.update({ era, awaitingFlip: false })
  }

  setEffects(on: boolean) {
    this.chain?.setEnabled(on)
    this.update({ effects: on })
  }

  /**
   * Current playback position in seconds, smoothed between the element's
   * coarse clock updates so per-frame visuals move without stutter.
   */
  time(): number {
    const d = this.deck
    const now = performance.now()
    if (d.currentTime !== this.lastClock.media) this.lastClock = { media: d.currentTime, perf: now }
    if (!this.snap.playing || d.paused) return d.currentTime
    const predicted = this.lastClock.media + (now - this.lastClock.perf) / 1000
    return Math.min(predicted, this.lastClock.media + 0.3)
  }

  /** Smoothed bass/mid/treble energy, 0..1, for audio-reactive visuals. */
  readLevels(): Levels {
    const a = this.analyser
    if (!a || !this.snap.playing) {
      const l = this.levels
      l.bass *= 0.9
      l.mid *= 0.9
      l.treble *= 0.9
      l.overall *= 0.9
      return l
    }
    a.getByteFrequencyData(this.freq)
    const binHz = this.ctx!.sampleRate / a.fftSize
    const band = (lo: number, hi: number) => {
      const a0 = Math.max(1, Math.floor(lo / binHz))
      const a1 = Math.max(a0 + 1, Math.floor(hi / binHz))
      let sum = 0
      for (let i = a0; i < a1; i++) sum += this.freq[i]
      return sum / (a1 - a0) / 255
    }
    const k = 0.35
    const l = this.levels
    l.bass += (band(30, 180) - l.bass) * k
    l.mid += (band(180, 2500) - l.mid) * k
    l.treble += (band(2500, 12000) - l.treble) * k
    l.overall = (l.bass + l.mid + l.treble) / 3
    return l
  }

  // ---- Internals ----

  private load(number: number) {
    const src = this.sources.get(number)
    if (!src) return
    this.deck.src = src
    this.deck.dataset.track = String(number)
    this.deck.load()
    this.lastClock = { media: 0, perf: performance.now() }
  }

  private maybePreloadNext() {
    const d = this.deck
    const nextNumber = this.snap.track + 1
    if (!d.duration || d.duration - d.currentTime > 25 || nextNumber > this.album.tracks.length) return
    const other = this.decks[1 - this.active]
    if (other.dataset.track === String(nextNumber)) return
    const src = this.sources.get(nextNumber)
    if (!src) return
    other.src = src
    other.dataset.track = String(nextNumber)
    other.preload = 'auto'
    other.load()
  }

  /** The Web Audio graph is built on first play (browsers require a tap first). */
  private ensureGraph() {
    if (this.ctx) return
    // iOS: play through the silent switch like a music app.
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    if (nav.audioSession) nav.audioSession.type = 'playback'

    const ctx = new AudioContext({ latencyHint: 'playback' })
    this.ctx = ctx
    this.chain = new EraChain(ctx)
    this.chain.setEra(this.snap.era)
    this.chain.setEnabled(this.snap.effects)
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.6
    this.freq = new Uint8Array(this.analyser.frequencyBinCount)

    const master = ctx.createGain()
    for (const deck of this.decks) ctx.createMediaElementSource(deck).connect(this.chain.input)
    this.chain.output.connect(master).connect(this.analyser).connect(ctx.destination)
  }

  private setupMediaSession() {
    const ms = navigator.mediaSession
    if (!ms) return
    ms.setActionHandler('play', () => this.play())
    ms.setActionHandler('pause', () => this.pause())
    ms.setActionHandler('previoustrack', () => this.previous())
    ms.setActionHandler('nexttrack', () => this.next())
    ms.setActionHandler('seekto', (e) => e.seekTime != null && this.seek(e.seekTime))
  }

  private updateMediaSession() {
    const ms = navigator.mediaSession
    if (!ms || typeof MediaMetadata === 'undefined') return
    const t = this.trackInfo
    ms.metadata = new MediaMetadata({
      title: t.title,
      artist: this.album.artist,
      album: this.album.title,
      artwork: [{ src: contentUrl(this.album.cover), sizes: '1024x1024', type: 'image/jpeg' }],
    })
  }
}

function makeDeck() {
  const el = new Audio() as HTMLAudioElement & { webkitPreservesPitch?: boolean }
  el.preload = 'metadata'
  el.crossOrigin = 'anonymous'
  // Speed changes bend the pitch, like a real motor.
  el.preservesPitch = false
  el.webkitPreservesPitch = false
  return el
}

function placeholderPath(t: Track) {
  return `placeholder/audio/${String(t.number).padStart(2, '0')}.m4a`
}
