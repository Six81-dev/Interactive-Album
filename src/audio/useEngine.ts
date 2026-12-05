import { createContext, useContext, useSyncExternalStore } from 'react'
import type { AudioEngine } from './engine'

export const EngineContext = createContext<AudioEngine | null>(null)

export function useEngine(): AudioEngine {
  const engine = useContext(EngineContext)
  if (!engine) throw new Error('useEngine must be used inside EngineContext')
  return engine
}

/** Re-renders when transport state changes (not every frame). */
export function useEngineState() {
  const engine = useEngine()
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot)
}
