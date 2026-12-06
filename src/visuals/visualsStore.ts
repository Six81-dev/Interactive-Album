import { useSyncExternalStore } from 'react'

// Whether the full-screen visual player is showing.

let on = false
const listeners = new Set<() => void>()

export const visualsStore = {
  get: () => on,
  set(v: boolean) {
    if (v === on) return
    on = v
    listeners.forEach((l) => l())
  },
  toggle: () => visualsStore.set(!on),
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useVisuals() {
  return useSyncExternalStore(visualsStore.subscribe, visualsStore.get)
}
