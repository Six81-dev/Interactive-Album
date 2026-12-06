import { useEffect, useRef, useState } from 'react'
import '../booklet/fonts'
import { useEngine, useEngineState } from '../audio/useEngine'
import type { Album } from '../content/album'
import { VisualRenderer } from './renderer'
import { loadShots } from './shots'
import { VisualLyrics } from './VisualLyrics'
import { visualsStore } from './visualsStore'
import './visuals.css'

/** Full-screen visual player: moving paintings with the lyrics over them. */
export function Visuals({ album }: { album: Album }) {
  const engine = useEngine()
  const { track, duration, playing } = useEngineState()
  const canvas = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<VisualRenderer | null>(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const info = album.tracks.find((t) => t.number === track) ?? album.tracks[0]
  // Read the song length through a ref so a new song never rebuilds the renderer.
  const durationRef = useRef(duration)
  durationRef.current = duration

  useEffect(() => {
    try {
      const r = new VisualRenderer(canvas.current!)
      if (!r.ok) throw new Error('no webgl2')
      renderer.current = r
    } catch (e) {
      console.warn('Visuals unavailable', e)
      setFailed(true)
      return
    }
    let raf = 0
    let shown = false
    const tick = () => {
      const r = renderer.current!
      const t = engine.time()
      r.frame(t, engine.deck.duration || durationRef.current, engine.readLevels())
      if (!shown && r.ready(t)) {
        shown = true
        setReady(true)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      renderer.current?.dispose()
      renderer.current = null
    }
  }, [engine])

  useEffect(() => {
    let live = true
    loadShots(info).then((s) => live && renderer.current?.setShots(s))
    return () => {
      live = false
    }
  }, [info])

  return (
    <div className={`visuals${ready ? ' ready' : ''}`} role="region" aria-label="Visual player">
      {failed ? (
        <img className="still" src={`${import.meta.env.BASE_URL}${info.art}`} alt="" />
      ) : (
        <canvas ref={canvas} aria-hidden="true" />
      )}
      <TitleCard key={track} number={info.number} title={info.title} scripture={info.scripture} />
      <VisualLyrics />
      {!playing && (
        <button className="vplay" onClick={() => engine.toggle()} aria-label="Play">
          <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        </button>
      )}
      <button className="vclose" onClick={() => visualsStore.set(false)} aria-label="Close visuals">
        <span aria-hidden="true">×</span> Close visuals
      </button>
    </div>
  )
}

/** The song's name, shown as it opens, then gone. */
function TitleCard({ number, title, scripture }: { number: number; title: string; scripture: string }) {
  return (
    <div className="vtitle" aria-hidden="true">
      <p className="num">Track {String(number).padStart(2, '0')}</p>
      <h2>{title}</h2>
      <p className="ref">{scripture}</p>
    </div>
  )
}
