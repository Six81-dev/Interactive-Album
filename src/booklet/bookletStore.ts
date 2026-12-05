import { useSyncExternalStore } from 'react'

// Booklet navigation shared by the 3D booklet, on-screen buttons and keys.
// `turned` is how many sheets lie on the left; `target` is where the
// booklet is heading (buttons can queue several turns).

export type Zoom = 'spread' | 'left' | 'right'

export interface BookletState {
  turned: number
  target: number
  sheets: number
  zoom: Zoom
}

let state: BookletState = { turned: 0, target: 0, sheets: 1, zoom: 'spread' }
const listeners = new Set<() => void>()

function set(patch: Partial<BookletState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const bookletStore = {
  get: () => state,
  set,
  next: () => set({ target: Math.min(state.sheets, state.target + 1) }),
  prev: () => set({ target: Math.max(0, state.target - 1) }),
  goTo: (turned: number) => set({ target: Math.max(0, Math.min(state.sheets, turned)) }),
  cycleZoom() {
    const order: Zoom[] = ['spread', 'left', 'right']
    set({ zoom: order[(order.indexOf(state.zoom) + 1) % order.length] })
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useBooklet() {
  return useSyncExternalStore(bookletStore.subscribe, bookletStore.get)
}
