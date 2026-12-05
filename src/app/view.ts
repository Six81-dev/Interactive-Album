import { useSyncExternalStore } from 'react'

// Which part of an edition the camera is looking at. A tiny store so both the
// 3D scene and the HTML overlay can read and change it.

export type View = 'shelf' | 'case' | 'open' | 'booklet' | 'player'

type Listener = () => void
// First visit: start at the shelf to choose a format. After that, the
// edition chosen last time is already out.
const returning = typeof localStorage !== 'undefined' && !!localStorage.getItem('ktn-format')
let view: View = returning ? 'case' : 'shelf'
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
