import { useEffect, useMemo, useState } from 'react'
import { viewStore, useView, type View } from '../app/view'
import { useEngine, useEngineState } from '../audio/useEngine'
import { bookletStore, useBooklet } from '../booklet/bookletStore'
import type { Album } from '../content/album'
import { formatStore, useFormat, type Format } from '../app/format'
import { jcardStore, useJCard } from '../booklet/jcardStore'
import { useZoomed } from '../booklet/zoomStore'
import { bookletPages } from '../booklet/pages'
import { jcardPanels, panelForTrack } from '../formats/cassette/textures'
import { isTv } from '../scene/quality'
import { LyricsView } from './LyricsView'
import { PlayerBar } from './PlayerBar'
import { Visuals } from '../visuals/Visuals'
import { visualsStore, useVisuals } from '../visuals/visualsStore'

interface OverlayProps {
  album: Album
  debug: { tier: string; backend: string }
}

// What each edition's pieces are called.
const WORDS: Record<Format, { holder: string; insert: string; media: string }> = {
  cd: { holder: 'case', insert: 'booklet', media: 'disc' },
  vinyl: { holder: 'sleeve', insert: 'booklet', media: 'record' },
  cassette: { holder: 'case', insert: 'inlay card', media: 'tape' },
}

function backFor(view: View, f: Format): { to: View; label: string } | undefined {
  const w = WORDS[f]
  switch (view) {
    case 'case':
      return { to: 'shelf', label: 'Back to the shelf' }
    case 'open':
      return { to: 'case', label: `Close ${w.holder}` }
    case 'booklet':
      return { to: 'open', label: `Put ${w.insert} back` }
    case 'player':
      return { to: 'open', label: `Back to ${w.holder}` }
  }
}

function hintFor(view: View, f: Format): string | undefined {
  const w = WORDS[f]
  switch (view) {
    case 'shelf':
      return 'Choose a format: tap an album to take it off the shelf'
    case 'case':
      return `Tap the ${w.holder} to open it`
    case 'open':
      return `Tap the ${w.insert} to read it · tap the ${w.media} to play it`
    case 'booklet':
      return f === 'cassette' ? 'Swipe or tap to unfold the card · double-tap or pinch to zoom' : 'Drag or tap a page to turn it · double-tap or pinch to zoom'
    case 'player':
      return f === 'vinyl' ? 'Lift the tonearm and drop it anywhere on the record' : undefined
  }
}

export function Overlay({ album, debug }: OverlayProps) {
  const engine = useEngine()
  const s = useEngineState()
  const view = useView()
  const format = useFormat()
  const zoomed = useZoomed()
  const hint = view === 'booklet' && zoomed ? 'Drag to look around · double-tap to zoom out' : hintFor(view, format)
  const track = album.tracks.find((t) => t.number === s.track) ?? album.tracks[0]
  const showDebug = new URLSearchParams(location.search).has('debug')
  const compact = useCompact()
  const reading = view === 'booklet'
  const browsing = view === 'shelf'
  useKeys()
  const tv = useMemo(isTv, [])
  const visuals = useVisuals()
  const idle = useIdle(visuals || (tv && (view === 'player' || view === 'case')), visuals ? 3500 : 7000)

  // Seven times round, like Jericho, and the hidden page opens.
  const [secret, setSecret] = useState(false)
  const taps = useMemo(() => ({ n: 0, t: 0 }), [])
  const onTitleTap = () => {
    const now = performance.now()
    taps.n = now - taps.t < 1500 ? taps.n + 1 : 1
    taps.t = now
    if (taps.n >= 7) {
      taps.n = 0
      setSecret(true)
    }
  }

  return (
    <div className={`overlay view-${view}${tv ? ' tv' : ''}${idle ? ' idle' : ''}${visuals ? ' visuals-on' : ''}`}>
      {secret && <Namesake onClose={() => setSecret(false)} />}
      <header className="masthead">
        <p className="artist">{album.artist}</p>
        <h1 onClick={onTitleTap}>{album.title}</h1>
      </header>

      {backFor(view, format) && (
        <button className="back" onClick={() => viewStore.set(backFor(view, format)!.to)}>
          <span aria-hidden="true">‹</span> {backFor(view, format)!.label}
        </button>
      )}

      {!compact && !reading && !browsing && (
        <aside className="lyrics-panel" aria-label="Lyrics">
          <LyricsView compact={false} />
        </aside>
      )}

      {!reading && !browsing && (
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

      {!reading && !browsing && (
        <section className="now" aria-live="polite">
          <p className="label">
            Track {track.number} · {track.scripture}
          </p>
          <h2>{track.title}</h2>
          {compact ? <LyricsView compact /> : <p className="story">{track.story}</p>}
        </section>
      )}

      {reading && (format === 'cassette' ? <JCardControls album={album} /> : <BookletControls album={album} />)}

      {hint && <p className="hint">{hint}</p>}

      {visuals && <Visuals album={album} />}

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

function JCardControls({ album }: { album: Album }) {
  const j = useJCard()
  const panels = useMemo(() => jcardPanels(bookletPages(album)), [album])
  const label = j.panel === 0 ? 'Front cover' : `Panel ${j.panel + 1} of ${j.panels}`
  return (
    <div className="booklet-controls">
      <button className="icon" onClick={jcardStore.prev} disabled={j.panel <= 0} aria-label="Fold back">
        ‹
      </button>
      <span className="pages" aria-live="polite">
        {label}
      </span>
      <button className="icon" onClick={jcardStore.next} disabled={j.panel >= j.panels - 1} aria-label="Unfold next panel">
        ›
      </button>
      <select
        className="chip"
        aria-label="Go to song"
        value=""
        onChange={(e) => e.target.value && jcardStore.set({ panel: panelForTrack(panels, Number(e.target.value)) })}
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

/** The hidden page: what the album's title means. */
function Namesake({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Enter') && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="namesake" role="dialog" aria-modal="true" aria-label="Know thy namesake" onClick={onClose}>
      <article onClick={(e) => e.stopPropagation()}>
        <p className="label">Hidden track · the name</p>
        <h2>
          <span lang="he" dir="rtl">
            יְהוֹשֻׁעַ
          </span>
          Yehoshua
        </h2>
        <p className="gloss">“The LORD saves”</p>
        <p>
          Moses renamed his servant Hoshea son of Nun: <em>Yehoshua</em> (Numbers 13:16). After the exile the name was
          spoken <em>Yeshua</em> (Nehemiah 8:17). In Greek it became <em>Iēsous</em>, and in English, Jesus. Hebrews 4:8
          uses that same name for Joshua himself.
        </p>
        <p>
          Twelve songs follow the first man to carry the name across the Jordan. The title points to the one who carried it
          after him.
        </p>
        <button className="chip" onClick={onClose} autoFocus>
          Close
        </button>
      </article>
    </div>
  )
}

/** True after `ms` without input, while `active`. */
function useIdle(active: boolean, ms: number) {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!active) {
      setIdle(false)
      return
    }
    let id = 0
    const wake = () => {
      setIdle(false)
      clearTimeout(id)
      id = window.setTimeout(() => setIdle(true), ms)
    }
    wake()
    const evs = ['keydown', 'pointermove', 'pointerdown', 'wheel']
    evs.forEach((e) => addEventListener(e, wake, { passive: true }))
    return () => {
      clearTimeout(id)
      evs.forEach((e) => removeEventListener(e, wake))
    }
  }, [active, ms])
  return idle
}

/** Keyboard and TV-remote shortcuts. */
function useKeys() {
  const engine = useEngine()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const view = viewStore.get()
      if (e.key === 'v' || e.key === 'V') visualsStore.toggle()
      else if (visualsStore.get() && (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack')) visualsStore.set(false)
      else if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault()
        engine.toggle()
      } else if (view === 'booklet' && e.key === 'ArrowRight') (formatStore.get() === 'cassette' ? jcardStore.next : bookletStore.next)()
      else if (view === 'booklet' && e.key === 'ArrowLeft') (formatStore.get() === 'cassette' ? jcardStore.prev : bookletStore.prev)()
      else if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        const back = backFor(view, formatStore.get())
        if (back) viewStore.set(back.to)
      } else if (view === 'shelf' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const order = ['vinyl', 'cd', 'cassette'] as const
        const i = order.indexOf(formatStore.get())
        formatStore.set(order[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3])
      } else if (e.key === 'Enter' && view === 'shelf') viewStore.set('case')
      else if (e.key === 'Enter' && view === 'case') viewStore.set('open')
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
