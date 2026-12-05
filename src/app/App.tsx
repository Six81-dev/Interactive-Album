import { useMachine } from '@xstate/react'
import { useMemo, useState } from 'react'
import { Stage, type RendererInfo } from '../scene/Stage'
import { detectTier, qualityFor } from '../scene/quality'
import { Overlay } from '../ui/Overlay'
import { appMachine } from './machine'

export function App() {
  const [state, send] = useMachine(appMachine)
  const quality = useMemo(() => qualityFor(detectTier()), [])
  const [renderer, setRenderer] = useState<RendererInfo | null>(null)
  const { album, selected, error } = state.context

  if (state.matches('loading')) {
    return <div className="splash">Loading…</div>
  }
  if (state.matches('failed') || !album) {
    return (
      <div className="splash">
        <p>Something went wrong loading the album.</p>
        <p className="muted">{error}</p>
        <button onClick={() => send({ type: 'RETRY' })}>Try again</button>
      </div>
    )
  }

  const track = album.tracks.find((t) => t.number === selected) ?? album.tracks[0]
  const p = track.palette

  return (
    <div
      className="app"
      style={
        {
          '--primary': p.primary,
          '--secondary': p.secondary,
          '--shadow': p.shadow,
        } as React.CSSProperties
      }
    >
      <Stage album={album} palette={p} quality={quality} onRendererReady={setRenderer} />
      <Overlay
        album={album}
        selected={selected}
        onSelect={(number) => send({ type: 'SELECT_TRACK', number })}
        debug={{ tier: quality.tier, backend: renderer?.backend ?? '…' }}
      />
    </div>
  )
}
