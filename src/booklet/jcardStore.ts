import { useSyncExternalStore } from 'react'

// Cassette J-card reading state: an accordion of panels that unfolds one
// panel at a time. `panel` is the panel being read (0 = front cover).

export interface JCardState {
  panel: number
  panels: number
}

let state: JCardState = { panel: 0, panels: 1 }
const listeners = new Set<() => void>()

function set(patch: Partial<JCardState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

/** Panel width in scene units (kept in sync with the cassette layout). */
const PANEL_W = 0.64

export const jcardStore = {
  get: () => state,
  set,
  next: () => set({ panel: Math.min(state.panels - 1, state.panel + 1) }),
  prev: () => set({ panel: Math.max(0, state.panel - 1) }),
  /** x of a panel's centre once unfolded, with panel 0 at the origin. */
  centreX: (panel: number) => panel * PANEL_W,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useJCard() {
  return useSyncExternalStore(jcardStore.subscribe, jcardStore.get)
}
