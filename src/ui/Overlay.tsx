import { useEffect, useState } from 'react'
import { useEngine, useEngineState } from '../audio/useEngine'
import type { Album } from '../content/album'
import { LyricsView } from './LyricsView'
import { PlayerBar } from './PlayerBar'

interface OverlayProps {
  album: Album
  debug: { tier: string; backend: string }
}

export function Overlay({ album, debug }: OverlayProps) {
  const engine = useEngine()
  const s = useEngineState()
  const track = album.tracks.find((t) => t.number === s.track) ?? album.tracks[0]
  const showDebug = new URLSearchParams(location.search).has('debug')
  const compact = useCompact()

  return (
    <>
      <header className="masthead">
        <p className="artist">{album.artist}</p>
        <h1>{album.title}</h1>
      </header>

      {!compact && (
        <aside className="lyrics-panel" aria-label="Lyrics">
          <LyricsView compact={false} />
        </aside>
      )}

      <aside className="tracklist" aria-label="Track list">
        <ol>
          {album.tracks.map((t) => (
            <li key={t.number}>
              <button
                className={t.number === s.track ? 'active' : undefined}
                aria-current={t.number === s.track}
                onClick={() => engine.select(t.number, true)}
                style={{ '--swatch': t.palette.primary } as React.CSSProperties}
              >
                <span className="num">{String(t.number).padStart(2, '0')}</span>
                <span className="title">{t.title}</span>
                <span className="ref">{t.scripture}</span>
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <section className="now" aria-live="polite">
        <p className="label">
          Track {track.number} · {track.scripture}
        </p>
        <h2>{track.title}</h2>
        {compact ? <LyricsView compact /> : <p className="story">{track.story}</p>}
      </section>

      <PlayerBar />

      {s.usingPlaceholder && <p className="badge">Preview · placeholder art and audio</p>}

      {showDebug && (
        <pre className="debug">
          renderer {debug.backend}
          {'\n'}tier {debug.tier}
        </pre>
      )}
    </>
  )
}

function useCompact() {
  const query = '(max-width: 760px)'
  const [compact, setCompact] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setCompact(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return compact
}
