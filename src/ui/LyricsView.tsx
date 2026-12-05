import { useEffect, useRef, useState } from 'react'
import { useEngine, useEngineState } from '../audio/useEngine'
import { lineAt, loadLyrics, type Lyrics } from '../content/lyrics'

// Live lyrics: the line being sung lights up and the view follows it.
// In the booklet (phase 2+) the same data drives the printed lyric pages.

export function LyricsView({ compact }: { compact: boolean }) {
  const engine = useEngine()
  const { track, duration } = useEngineState()
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [current, setCurrent] = useState(-1)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    setLyrics(null)
    setCurrent(-1)
    loadLyrics(engine.trackInfo, duration || engine.deck.duration).then((l) => !cancelled && setLyrics(l))
    return () => {
      cancelled = true
    }
  }, [engine, track, duration])

  useEffect(() => {
    if (!lyrics) return
    let raf = 0
    let last = -2
    const tick = () => {
      const i = lineAt(lyrics, engine.time())
      if (i !== last) {
        last = i
        setCurrent(i)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [engine, lyrics])

  useEffect(() => {
    if (compact || current < 0) return
    const el = list.current?.querySelector<HTMLElement>(`[data-i="${current}"]`)
    el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [current, compact])

  if (!lyrics) return <div className="lyrics" />

  if (compact) {
    const line = lyrics.lines[current]
    const next = lyrics.lines[current + 1] ?? lyrics.lines[0]
    return (
      <div className="lyrics compact" aria-live="polite">
        <p className="sung">{line ? line.text : ' '}</p>
        <p className="upcoming">{current < 0 ? next?.text : lyrics.lines[current + 1]?.text ?? ' '}</p>
      </div>
    )
  }

  return (
    <div className="lyrics full" ref={list}>
      {lyrics.sections.map((sec, si) => (
        <section key={si}>
          <h3>{sec.name}</h3>
          {sec.lines.map((l) => {
            const i = lyrics.lines.indexOf(l)
            return (
              <p
                key={i}
                data-i={i}
                className={i === current ? 'sung' : i < current ? 'past' : undefined}
                onClick={() => engine.seek(l.start)}
              >
                {l.text}
              </p>
            )
          })}
        </section>
      ))}
      {!lyrics.timed && <p className="note">Lyric timing is estimated until timed lyrics are added.</p>}
    </div>
  )
}
