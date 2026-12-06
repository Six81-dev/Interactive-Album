import { contentExists, contentUrl, type Track } from '../content/album'

// A track's slideshow: content/visuals/track-NN/shots.json lists the images,
// when each one starts, how the camera moves over it and which effects play.
// Tracks without one get their cover art with gentle motion.

export type Transition = 'black' | 'fade' | 'burn' | 'dissolve' | 'zoom'

export interface Shot {
  image: string
  start: number
  in: Transition
  inTime: number
  /** [centre x, centre y, zoom] in image fractions. */
  from: [number, number, number]
  to: [number, number, number]
  light: [number, number]
  rays: number
  mist: number
  mistY: number
  dust: number
  embers: number
  pulse: number
  shake: number
  warm: number
  sat: number
  flicker: [number, number, number] | null
  water: [number, number, number, number] | null
  /** Fade to black over the last seconds of the song. */
  outTime: number
}

const DEFAULTS: Omit<Shot, 'image' | 'start'> = {
  in: 'fade',
  inTime: 2,
  from: [0.5, 0.5, 1],
  to: [0.5, 0.45, 1.25],
  light: [0.5, 0.05],
  rays: 0.4,
  mist: 0,
  mistY: 0.5,
  dust: 0.4,
  embers: 0,
  pulse: 0.5,
  shake: 0,
  warm: 0,
  sat: 1,
  flicker: null,
  water: null,
  outTime: 6,
}

const dir = (n: number) => `visuals/track-${String(n).padStart(2, '0')}/`
const cache = new Map<number, Promise<Shot[]>>()

export function loadShots(track: Track): Promise<Shot[]> {
  let p = cache.get(track.number)
  if (!p) {
    p = (async () => {
      const path = dir(track.number) + 'shots.json'
      if (await contentExists(path)) {
        try {
          const json = (await (await fetch(contentUrl(path))).json()) as { shots: Partial<Shot>[] }
          const shots = json.shots
            .filter((s) => s.image && typeof s.start === 'number')
            .map((s) => ({ ...DEFAULTS, ...s, image: contentUrl(dir(track.number) + s.image) }) as Shot)
            .sort((a, b) => a.start - b.start)
          if (shots.length) return shots
        } catch {
          // Fall through to the cover art.
        }
      }
      return [{ ...DEFAULTS, image: contentUrl(track.art), start: 0, in: 'black', inTime: 4 } as Shot]
    })()
    cache.set(track.number, p)
  }
  return p
}

/** The shot showing at time t. */
export function shotAt(shots: Shot[], t: number): number {
  let i = 0
  while (i + 1 < shots.length && shots[i + 1].start <= t) i++
  return i
}
