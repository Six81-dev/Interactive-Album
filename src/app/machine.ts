import { assign, fromPromise, setup } from 'xstate'
import { loadAlbum, type Album } from '../content/album'

// Top-level app state. Later phases add the shelf, unboxing, booklet and
// player states described in ARCHITECTURE.md §9; the shape is set up here.
export const appMachine = setup({
  types: {
    context: {} as { album: Album | null; selected: number; error: string | null },
    events: {} as { type: 'SELECT_TRACK'; number: number } | { type: 'RETRY' },
  },
  actors: {
    loadAlbum: fromPromise(() => loadAlbum()),
  },
}).createMachine({
  id: 'app',
  context: { album: null, selected: 1, error: null },
  initial: 'loading',
  states: {
    loading: {
      invoke: {
        src: 'loadAlbum',
        onDone: { target: 'ready', actions: assign({ album: ({ event }) => event.output }) },
        onError: {
          target: 'failed',
          actions: assign({ error: ({ event }) => String((event.error as Error)?.message ?? event.error) }),
        },
      },
    },
    ready: {
      on: {
        SELECT_TRACK: { actions: assign({ selected: ({ event }) => event.number }) },
      },
    },
    failed: {
      on: { RETRY: 'loading' },
    },
  },
})
