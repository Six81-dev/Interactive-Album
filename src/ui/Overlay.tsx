import type { Album } from '../content/album'

interface OverlayProps {
  album: Album
  selected: number
  onSelect: (n: number) => void
  debug: { tier: string; backend: string }
}

export function Overlay({ album, selected, onSelect, debug }: OverlayProps) {
  const track = album.tracks.find((t) => t.number === selected) ?? album.tracks[0]
  const showDebug = new URLSearchParams(location.search).has('debug')

  return (
    <>
      <header className="masthead">
        <p className="artist">{album.artist}</p>
        <h1>{album.title}</h1>
        <p className="genre">{album.genre}</p>
      </header>

      <aside className="tracklist" aria-label="Track list">
        <ol>
          {album.tracks.map((t) => (
            <li key={t.number}>
              <button
                className={t.number === selected ? 'active' : undefined}
                aria-pressed={t.number === selected}
                onClick={() => onSelect(t.number)}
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
          Track {track.number} · {track.palette.name}
        </p>
        <h2>{track.title}</h2>
        <p className="story">
          {track.story} <span className="muted">— {track.scripture}</span>
        </p>
        <p className="muted">
          {track.mood} · {track.bpm} bpm
        </p>
      </section>

      <p className="badge">Phase 0 preview · placeholder art · the full experience is in progress</p>

      {showDebug && (
        <pre className="debug">
          renderer {debug.backend}
          {'\n'}tier {debug.tier}
        </pre>
      )}
    </>
  )
}
