import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useEngine } from '../audio/useEngine'
import type { LyricLine, Lyrics } from '../content/lyrics'
import { useLyricsState } from '../content/lyricsStore'

// Lyrics that arrive with the singing: each word lands in turn across the
// line, in a style that follows the song's shape. Verses settle softly into
// the lower third; pre-choruses rise; choruses slam in large and catch the
// light; chants and the bridge write themselves letter by letter.

type Kind = 'verse' | 'rise' | 'chorus' | 'chant' | 'solemn'

function kindOf(l: LyricLine): Kind {
  if (/chazak|ve'ematz/i.test(l.text)) return 'chant'
  const s = l.section.toLowerCase()
  if (s.startsWith('pre')) return 'rise'
  if (s.includes('chorus')) return 'chorus'
  if (s.startsWith('bridge') || s.startsWith('outro') || s.startsWith('key')) return 'solemn'
  if (s.startsWith('intro')) return 'chant'
  return 'verse'
}

/** When a line should leave: at the next line, or after it has had its moment. */
function endOf(lyrics: Lyrics, i: number) {
  const l = lyrics.lines[i]
  const next = lyrics.lines[i + 1]
  const hold = Math.max(4, l.text.split(/\s+/).length * 0.6 + 3)
  return next ? Math.min(next.start, l.start + hold) : l.start + hold
}

export function VisualLyrics() {
  const engine = useEngine()
  const { lyrics, line, track } = useLyricsState()
  const [expired, setExpired] = useState(-1)
  const [prev, setPrev] = useState<{ i: number } | null>(null)
  const [last, setLast] = useState(line)

  // Remember the line that just finished so it can drift away.
  if (line !== last) {
    // Only the line just sung drifts away; a seek or a line already gone does not.
    setPrev(last >= 0 && line === last + 1 && expired !== last ? { i: last } : null)
    setLast(line)
  }

  // Let a line go once its moment has passed (long instrumental stretches).
  useEffect(() => {
    if (!lyrics || line < 0) return
    let raf = 0
    const end = endOf(lyrics, line)
    const tick = () => {
      if (engine.time() >= end) setExpired(line)
      else raf = requestAnimationFrame(tick)
    }
    setExpired(-1)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [engine, lyrics, line])

  if (!lyrics) return <div className="vlyrics" />
  const showCur = line >= 0 && expired !== line
  // Arriving (by a seek) long after a line's moment: show nothing.
  const stale = line >= 0 && engine.time() > endOf(lyrics, line) + 1
  return (
    <div className="vlyrics" aria-live="polite">
      {prev && prev.i >= 0 && lyrics.lines[prev.i] && (
        <Line key={`${track}-${prev.i}-out`} lyrics={lyrics} i={prev.i} leaving />
      )}
      {line >= 0 && !stale && <Line key={`${track}-${line}`} lyrics={lyrics} i={line} leaving={!showCur} />}
    </div>
  )
}

function Line({ lyrics, i, leaving }: { lyrics: Lyrics; i: number; leaving?: boolean }) {
  const engine = useEngine()
  const l = lyrics.lines[i]
  const kind = kindOf(l)
  // How far into the line we already are (after a seek or reopening).
  const since = useMemo(() => Math.max(0, engine.time() - l.start), [engine, l])
  const next = lyrics.lines[i + 1]
  const span = Math.min(6, Math.max(1, (next ? next.start : l.start + 4) - l.start))

  // "Be strong! (Be strong!)": the bracketed part is the choir's echo.
  const m = l.text.match(/^(.*?)\s*\(([^)]*)\)\s*$/)
  const main = (m ? m[1] : l.text).trim()
  const echo = m ? m[2] : ''
  const words = main ? main.split(/\s+/) : []
  const perLetter = kind === 'chant' || kind === 'solemn'
  const step = Math.min(perLetter ? 0.6 : 0.42, (span * (kind === 'chorus' ? 0.45 : 0.62)) / Math.max(1, words.length))
  // Big chorus lines wait a beat for the last one to clear.
  const lead = kind === 'chorus' ? 0.25 : 0
  const delay = (k: number) => `${(lead + k * step - since).toFixed(2)}s`

  let letterIndex = 0
  const letters = main.replace(/\s+/g, '').length
  const letterStep = Math.min(0.09, (span * 0.6) / Math.max(1, letters))
  return (
    <p className={`vline ${kind}${leaving ? ' leaving' : ''}${main.length > 34 ? ' long' : ''}`} style={{ '--n': words.length } as CSSProperties}>
      {main && (
        <span className="main">
          {words.map((w, k) => [
            k > 0 && ' ',
            <span key={k} className="w" style={{ '--d': delay(k), '--k': k } as CSSProperties}>
              {perLetter
                ? [...w].map((c, j) => (
                    <span key={j} className="c" style={{ '--d': `${((letterIndex++) * letterStep - since).toFixed(2)}s` } as CSSProperties}>
                      {c}
                    </span>
                  ))
                : w}
            </span>,
          ])}
        </span>
      )}
      {echo && (
        <span className="echo" style={{ '--d': `${(Math.max(words.length * step, span * 0.45) - since).toFixed(2)}s` } as CSSProperties}>
          {echo}
        </span>
      )}
    </p>
  )
}
