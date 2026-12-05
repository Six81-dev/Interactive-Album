import { useEffect, useState } from 'react'
import { viewStore, useView, type View } from '../app/view'
import { useEngine, useEngineState } from '../audio/useEngine'
import { bookletStore, useBooklet } from '../booklet/bookletStore'
import type { Album } from '../content/album'
import { LyricsView } from './LyricsView'
import { PlayerBar } from './PlayerBar'

interface OverlayProps {
  album: Album
  debug: { tier: string; backend: string }
}

const BACK: Partial<Record<View, { to: View; label: string }>> = {
  open: { to: 'case', label: 'Close case' },
  booklet: { to: 'open', label: 'Put booklet back' },
  player: { to: 'open', label: 'Back to case' },
}

const HINT: Partial<Record<View, string>> = {
  case: 'Tap the case to open it',
  open: 'Tap the booklet to read it · tap the disc to play it',
  booklet: 'Drag or tap a page to turn it',
}

export function Overlay({ album, debug }: OverlayProps) {
  const engine = useEngine()
  const s = useEngineState()
  const view = useView()
  const track = album.tracks.find((t) => t.number === s.track) ?? album.tracks[0]
  const showDebug = new URLSearchParams(location.search).has('debug')
  const compact = useCompact()
  const reading = view === 'booklet'
  useKeys()

  return (
    <div className={`overlay view-${view}`}>
      <header className="masthead">
        <p className="artist">{album.artist}</p>
        <h1>{album.title}</h1>
      </header>

      {BACK[view] && (
        <button className="back" onClick={() => viewStore.set(BACK[view]!.to)}>
          <span aria-hidden="true">‹</span> {BACK[view]!.label}
        </button>
      )}

      {!compact && !reading && (
        <aside className="lyrics-panel" aria-label="Lyrics">
          <LyricsView compact={false} />
        </aside>
      )}

      {!reading && (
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
      )}

      {!reading && (
        <section className="now" aria-live="polite">
          <p className="label">
            Track {track.number} · {track.scripture}
          </p>
          <h2>{track.title}</h2>
          {compact ? <LyricsView compact /> : <p className="story">{track.story}</p>}
        </section>
      )}

      {reading && <BookletControls album={album} />}

      {HINT[view] && <p className="hint">{HINT[view]}</p>}

      <PlayerBar />

      {s.usingPlaceholder && <p className="badge">Preview · placeholder art and audio</p>}

      {showDebug && (
        <pre className="debug">
          renderer {debug.backend}
          {'\n'}tier {debug.tier}
          {'\n'}view {view}
        </pre>
      )}
    </div>
  )
}

function BookletControls({ album }: { album: Album }) {
  const b = useBooklet()
  const pages = b.sheets * 2
  const left = b.turned * 2 - 1
  const right = b.turned * 2
  const label =
    b.turned === 0 ? 'Front cover' : b.turned === b.sheets ? 'Back cover' : `Pages ${left + 1}–${right + 1} of ${pages}`
  // Jump straight to a song's spread: its artwork page is 3 + 2(n − 1).
  const spreadFor = (n: number) => n + 1
  return (
    <div className="booklet-controls">
      <button className="icon" onClick={bookletStore.prev} disabled={b.target <= 0} aria-label="Previous page">
        ‹
      </button>
      <span className="pages" aria-live="polite">
        {label}
      </span>
      <button className="icon" onClick={bookletStore.next} disabled={b.target >= b.sheets} aria-label="Next page">
        ›
      </button>
      <button className="chip" onClick={bookletStore.cycleZoom} aria-label="Zoom">
        {b.zoom === 'spread' ? 'Zoom' : b.zoom === 'left' ? 'Left page' : 'Right page'}
      </button>
      <select
        className="chip"
        aria-label="Go to song"
        value=""
        onChange={(e) => e.target.value && bookletStore.goTo(spreadFor(Number(e.target.value)))}
      >
        <option value="">Go to song…</option>
        {album.tracks.map((t) => (
          <option key={t.number} value={t.number}>
            {t.number}. {t.title}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Keyboard and TV-remote shortcuts. */
function useKeys() {
  const engine = useEngine()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const view = viewStore.get()
      if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault()
        engine.toggle()
      } else if (view === 'booklet' && e.key === 'ArrowRight') bookletStore.next()
      else if (view === 'booklet' && e.key === 'ArrowLeft') bookletStore.prev()
      else if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        const back = BACK[view]
        if (back) viewStore.set(back.to)
      } else if (e.key === 'Enter' && view === 'case') viewStore.set('open')
      else if (e.key === 'MediaTrackNext') engine.next()
      else if (e.key === 'MediaTrackPrevious') engine.previous()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [engine])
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
