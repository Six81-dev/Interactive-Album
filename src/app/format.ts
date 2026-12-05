import { useSyncExternalStore } from 'react'
import type { Era } from '../audio/eraChain'
import { viewStore } from './view'

// Which edition is out of the shelf: vinyl (1970s), cassette (1980s) or
// CD (1990s/2000s). The audio engine's era colouring follows it.

export type Format = Era

const KEY = 'ktn-format'
const saved = (typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) as Format | null
let format: Format = saved === 'vinyl' || saved === 'cassette' || saved === 'cd' ? saved : 'cd'
const listeners = new Set<() => void>()

export const formatStore = {
  get: () => format,
  set(next: Format) {
    if (next === format) return
    format = next
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* private mode */
    }
    viewStore.set('case')
    listeners.forEach((l) => l())
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

export function useFormat(): Format {
  return useSyncExternalStore(formatStore.subscribe, formatStore.get)
}
