import { useSyncExternalStore } from 'react'

// Which part of an edition the camera is looking at. A tiny store so both the
// 3D scene and the HTML overlay can read and change it.

export type View = 'case' | 'open' | 'booklet' | 'player'

type Listener = () => void
let view: View = 'case'
const listeners = new Set<Listener>()

export const viewStore = {
  get: () => view,
  set(next: View) {
    if (next === view) return
    view = next
    listeners.forEach((l) => l())
  },
  subscribe(fn: Listener) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useView(): View {
  return useSyncExternalStore(viewStore.subscribe, viewStore.get)
}
