import { useEffect } from 'react'
import { useEngine, useEngineState } from '../audio/useEngine'
import { lineAt, loadLyrics } from '../content/lyrics'
import { lyricsStore } from '../content/lyricsStore'

/** Headless: keeps the shared lyrics store in step with playback. */
export function LyricsClock() {
  const engine = useEngine()
  const { track, duration } = useEngineState()

  useEffect(() => {
    let cancelled = false
    let raf = 0
    lyricsStore.set({ track, lyrics: null, line: -1 })
    loadLyrics(engine.trackInfo, duration || engine.deck.duration).then((lyrics) => {
      if (cancelled) return
      lyricsStore.set({ track, lyrics, line: -1 })
      const tick = () => {
        const line = lineAt(lyrics, engine.time())
        if (line !== lyricsStore.get().line) lyricsStore.set({ line })
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
    }
  }, [engine, track, duration])

  return null
}
