import { useSyncExternalStore } from 'react'

// Reading zoom, shared by the gesture layer, the camera and the page printer.
// `scale` 1 shows the whole spread (or card panel); `x`/`y` is how far the
// view has moved from its centre, in scene units.

export interface ZoomState {
  scale: number
  x: number
  y: number
  /** A pinch or pan is in progress: the camera follows tightly. */
  live: boolean
}

export const MAX_ZOOM = 5
export const DOUBLE_TAP_ZOOM = 2.8

let state: ZoomState = { scale: 1, x: 0, y: 0, live: false }
const listeners = new Set<() => void>()

function set(patch: Partial<ZoomState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

// Single taps (turn the page, unfold the card) wait briefly in case a second
// tap follows: a double tap zooms instead.
let pending: number | null = null
let doubleAt = -1e9
const TAP_WAIT = 320

export const zoomStore = {
  get: () => state,
  set,
  reset: () => {
    if (state.scale !== 1 || state.x || state.y) set({ scale: 1, x: 0, y: 0, live: false })
  },
  zoomed: () => state.scale > 1.02,
  /** Run a single-tap action unless a double tap arrives first. */
  deferTap(action: () => void) {
    // The second tap of a double tap is not a single tap.
    if (performance.now() - doubleAt < 400) return
    if (pending) clearTimeout(pending)
    pending = window.setTimeout(() => {
      pending = null
      action()
    }, TAP_WAIT)
  },
  markDoubleTap() {
    doubleAt = performance.now()
  },
  cancelTap() {
    if (pending) clearTimeout(pending)
    pending = null
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useZoom() {
  return useSyncExternalStore(zoomStore.subscribe, zoomStore.get)
}

/** Just whether the reader is zoomed in (re-renders only when that flips). */
export function useZoomed() {
  return useSyncExternalStore(zoomStore.subscribe, zoomStore.zoomed)
}
