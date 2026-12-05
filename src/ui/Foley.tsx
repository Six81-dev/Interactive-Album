import { useEffect } from 'react'
import { formatStore } from '../app/format'
import { viewStore, type View } from '../app/view'
import { play, type Sound } from '../audio/foley'
import { bookletStore } from '../booklet/bookletStore'
import { jcardStore } from '../booklet/jcardStore'

// Listens to what the hands are doing and plays the matching handling sound.

const OPEN: Record<string, Sound> = { cd: 'snap', vinyl: 'slide', cassette: 'snap' }

export function Foley() {
  useEffect(() => {
    let view: View = viewStore.get()
    let turned = bookletStore.get().turned
    let panel = jcardStore.get().panel
    const timers: number[] = []
    const later = (s: Sound, ms: number) => timers.push(window.setTimeout(() => play(s), ms))

    const offView = viewStore.subscribe(() => {
      const next = viewStore.get()
      const f = formatStore.get()
      if (next === 'shelf' || view === 'shelf') play('whoosh')
      else if ((view === 'case' && next === 'open') || (view === 'open' && next === 'case')) play(OPEN[f])
      else if (next === 'booklet' || view === 'booklet') play(f === 'cassette' ? 'page' : 'slide')
      else if (next === 'player') {
        play('whoosh')
        if (f === 'cassette') later('clunk', 900)
        if (f === 'cd') later('snap', 1000)
      } else if (view === 'player') play('whoosh')
      view = next
    })
    const offBook = bookletStore.subscribe(() => {
      const t = bookletStore.get().turned
      if (t !== turned) play('page')
      turned = t
    })
    const offCard = jcardStore.subscribe(() => {
      const p = jcardStore.get().panel
      if (p !== panel) play('page')
      panel = p
    })
    return () => {
      offView()
      offBook()
      offCard()
      timers.forEach(clearTimeout)
    }
  }, [])
  return null
}
