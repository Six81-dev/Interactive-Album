import { useEffect, useRef } from 'react'
import type { Era } from '../audio/eraChain'
import { useEngine, useEngineState } from '../audio/useEngine'
import { formatStore, useFormat } from '../app/format'
import { visualsStore, useVisuals } from '../visuals/visualsStore'

// On-screen transport. The physical players arrive with each format; this bar
// stays as the accessible control layer (and the TV-remote target).

const FORMATS: { id: Era; label: string }[] = [
  { id: 'vinyl', label: 'Vinyl' },
  { id: 'cassette', label: 'Cassette' },
  { id: 'cd', label: 'CD' },
]

export function PlayerBar() {
  const engine = useEngine()
  const s = useEngineState()
  const format = useFormat()
  const visuals = useVisuals()

  return (
    <div className="player" role="group" aria-label="Player">
      <div className="transport">
        <button className="icon" onClick={() => engine.previous()} aria-label="Previous track">
          <Icon d="M6 5h2v14H6zM20 5v14L9 12z" />
        </button>
        <button className="icon play" onClick={() => engine.toggle()} aria-label={s.playing ? 'Pause' : 'Play'}>
          {s.playing ? <Icon d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <Icon d="M8 5v14l11-7z" />}
        </button>
        <button className="icon" onClick={() => engine.next()} aria-label="Next track">
          <Icon d="M16 5h2v14h-2zM4 5v14l11-7z" />
        </button>
      </div>
      {s.awaitingFlip ? (
        <button className="flip" onClick={() => engine.play()}>
          {format === 'vinyl' ? 'Turn the record over' : 'Flip the tape'} · Side {engine.sideOf(s.track) === 'A' ? 'B' : 'A'}
        </button>
      ) : (
        <Scrubber />
      )}
      <div className="options">
        <div className="segmented" role="radiogroup" aria-label="Format">
          {FORMATS.map((f) => (
            <button
              key={f.id}
              role="radio"
              aria-checked={format === f.id}
              className={format === f.id ? 'on' : undefined}
              onClick={() => formatStore.set(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button className={`chip ${visuals ? 'on' : ''}`} aria-pressed={visuals} onClick={visualsStore.toggle}>
          Visuals {visuals ? 'on' : 'off'}
        </button>
        {s.era !== 'cd' && (
          <button
            className={`chip ${s.effects ? 'on' : ''}`}
            aria-pressed={s.effects}
            onClick={() => engine.setEffects(!s.effects)}
          >
            {s.era === 'vinyl' ? 'Crackle' : 'Hiss'} {s.effects ? 'on' : 'off'}
          </button>
        )}
      </div>
    </div>
  )
}

function Scrubber() {
  const engine = useEngine()
  const { duration, track } = useEngineState()
  const fill = useRef<HTMLDivElement>(null)
  const now = useRef<HTMLSpanElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const dragging = useRef(false)

  // Updated per frame without React re-renders.
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const t = engine.time()
      const d = engine.deck.duration || duration || 0
      if (!dragging.current) {
        if (fill.current) fill.current.style.transform = `scaleX(${d ? t / d : 0})`
        if (now.current) now.current.textContent = fmt(t)
        if (input.current) input.current.value = String(d ? t / d : 0)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [engine, duration, track])

  return (
    <div className="scrubber">
      <span ref={now} className="time">0:00</span>
      <div className="bar">
        <div className="track-bg" />
        <div ref={fill} className="fill" />
        <input
          ref={input}
          type="range"
          min={0}
          max={1}
          step={0.001}
          defaultValue={0}
          aria-label="Seek"
          onPointerDown={() => (dragging.current = true)}
          onPointerUp={() => (dragging.current = false)}
          onChange={(e) => {
            const d = engine.deck.duration || 0
            const v = Number(e.target.value)
            engine.seek(v * d)
            if (fill.current) fill.current.style.transform = `scaleX(${v})`
          }}
        />
      </div>
      <span className="time">{fmt(duration)}</span>
    </div>
  )
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  )
}

export function fmt(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
