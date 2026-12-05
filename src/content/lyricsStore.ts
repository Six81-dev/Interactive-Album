import { useSyncExternalStore } from 'react'
import type { Lyrics } from './lyrics'

// The current track's lyrics and the line being sung, shared by the lyrics
// panel and the booklet's printed lyric pages.

export interface LyricsState {
  track: number
  lyrics: Lyrics | null
  line: number
}

let state: LyricsState = { track: 0, lyrics: null, line: -1 }
const listeners = new Set<() => void>()

export const lyricsStore = {
  get: () => state,
  set(patch: Partial<LyricsState>) {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useLyricsState() {
  return useSyncExternalStore(lyricsStore.subscribe, lyricsStore.get)
}
