import { useEffect, useRef } from 'react'
import { useEngine } from '../audio/useEngine'
import { useLyricsState } from '../content/lyricsStore'

// Live lyrics: the line being sung lights up and the view follows it.

export function LyricsView({ compact }: { compact: boolean }) {
  const engine = useEngine()
  const { lyrics, line: current } = useLyricsState()
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (compact || current < 0) return
    const el = list.current?.querySelector<HTMLElement>(`[data-i="${current}"]`)
    el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [current, compact])

  if (!lyrics) return <div className="lyrics" />

  if (compact) {
    const line = lyrics.lines[current]
    const next = current < 0 ? lyrics.lines[0] : lyrics.lines[current + 1]
    return (
      <div className="lyrics compact" aria-live="polite">
        <p className="sung">{line ? line.text : ' '}</p>
        <p className="upcoming">{next ? next.text : ' '}</p>
      </div>
    )
  }

  let i = -1
  return (
    <div className="lyrics full" ref={list}>
      {lyrics.sections.map((sec, si) => (
        <section key={si}>
          <h3>{sec.name}</h3>
          {sec.lines.map((l) => {
            i++
            const idx = i
            return (
              <p
                key={idx}
                data-i={idx}
                className={idx === current ? 'sung' : idx < current ? 'past' : undefined}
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
