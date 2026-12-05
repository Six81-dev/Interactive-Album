import { useMachine } from '@xstate/react'
import { useEffect, useMemo, useState } from 'react'
import { AudioEngine } from '../audio/engine'
import { EngineContext, useEngine, useEngineState } from '../audio/useEngine'
import { useFormat } from './format'
import type { Album } from '../content/album'
import { Stage, type RendererInfo } from '../scene/Stage'
import { detectTier, qualityFor, type QualitySettings } from '../scene/quality'
import { Foley } from '../ui/Foley'
import { LyricsClock } from '../ui/LyricsClock'
import { Overlay } from '../ui/Overlay'
import { appMachine } from './machine'

export function App() {
  const [state, send] = useMachine(appMachine)
  const { album, error } = state.context

  if (state.matches('loading')) return <div className="splash">Loading…</div>
  if (state.matches('failed') || !album) {
    return (
      <div className="splash">
        <p>Something went wrong loading the album.</p>
        <p className="muted">{error}</p>
        <button onClick={() => send({ type: 'RETRY' })}>Try again</button>
      </div>
    )
  }
  return <Player album={album} />
}

function Player({ album }: { album: Album }) {
  const engine = useMemo(() => new AudioEngine(album), [album])
  const quality = useMemo<QualitySettings>(() => qualityFor(detectTier()), [])
  useEffect(() => {
    engine.init()
  }, [engine])

  return (
    <EngineContext.Provider value={engine}>
      <Shell album={album} quality={quality} />
    </EngineContext.Provider>
  )
}

function Shell({ album, quality }: { album: Album; quality: QualitySettings }) {
  const { track: number } = useEngineState()
  const engine = useEngine()
  const format = useFormat()
  // The chosen edition sets the sound: vinyl crackle, tape hiss, clean CD.
  useEffect(() => {
    engine.setEra(format)
  }, [engine, format])
  const [renderer, setRenderer] = useState<RendererInfo | null>(null)
  const track = album.tracks.find((t) => t.number === number) ?? album.tracks[0]
  const p = track.palette

  return (
    <div
      className="app"
      style={{ '--primary': p.primary, '--secondary': p.secondary, '--shadow': p.shadow } as React.CSSProperties}
    >
      <LyricsClock />
      <Foley />
      <Stage album={album} palette={p} quality={quality} onRendererReady={setRenderer} />
      <Overlay album={album} debug={{ tier: quality.tier, backend: renderer?.backend ?? '…' }} />
    </div>
  )
}
