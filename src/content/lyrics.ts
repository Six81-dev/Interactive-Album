import { contentExists, contentUrl, type Track } from './album'

// Lyrics model. Lines come from content/lyrics/NN-*.txt (copied from the
// album doc). Timing comes from a matching .lrc file if one exists;
// otherwise it is estimated so highlighting works before real timings exist.

export interface LyricLine {
  text: string
  section: string
  /** Start time in seconds. */
  start: number
  /** True if the time is an estimate rather than from an .lrc file. */
  estimated: boolean
}

export interface Lyrics {
  lines: LyricLine[]
  sections: { name: string; lines: LyricLine[] }[]
  timed: boolean
}

// Section tags that are instrumental, so the estimate leaves time for them.
const INSTRUMENTAL = /solo|intro|outro|break|interlude|silence|pause|instrumental|shofar|swell|drums|march|build/i

const rawCache = new Map<string, Promise<string>>()

function fetchRaw(path: string) {
  let p = rawCache.get(path)
  if (!p) {
    p = fetch(contentUrl(path)).then((r) => (r.ok ? r.text() : ''))
    rawCache.set(path, p)
  }
  return p
}

export async function loadLyrics(track: Track, duration: number): Promise<Lyrics> {
  const raw = await fetchRaw(track.lyrics)
  const parsed = parse(raw)
  const lrcPath = track.lyrics.replace(/\.txt$/, '.lrc')
  if (await contentExists(lrcPath)) {
    const lrc = await fetchRaw(lrcPath)
    applyLrc(parsed, lrc)
  } else {
    estimate(parsed, duration)
  }
  return group(parsed)
}

interface Parsed {
  lines: LyricLine[]
  gaps: { before: number; weight: number }[]
}

function parse(raw: string): Parsed {
  const lines: LyricLine[] = []
  const gaps: Parsed['gaps'] = []
  let section = ''
  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const tag = line.match(/^\[(.+)\]$/)
    if (tag) {
      const name = tag[1]
      // Performance cues like [Choir] or [Female Vocal] modify the section
      // rather than start a new one; a structural tag starts a new section.
      if (/^(intro|verse|pre-chorus|chorus|bridge|outro|final chorus|guitar solo|key change|interlude|break|end)/i.test(name)) {
        // Keep the structural name; drop production cues after a colon.
        section = name.split(':')[0].trim()
      }
      if (INSTRUMENTAL.test(name)) gaps.push({ before: lines.length, weight: /solo/i.test(name) ? 6 : 2 })
      continue
    }
    lines.push({ text: line, section: section || 'Intro', start: 0, estimated: true })
  }
  return { lines, gaps }
}

/** Spread lines through the song, weighted by length, leaving gaps for instrumental sections. */
function estimate(p: Parsed, duration: number) {
  if (!p.lines.length) return
  const d = duration > 0 ? duration : 240
  const units = p.lines.map((l) => 1.5 + l.text.length / 14)
  const gapUnits = new Map<number, number>()
  for (const g of p.gaps) gapUnits.set(g.before, (gapUnits.get(g.before) ?? 0) + g.weight)
  const total = units.reduce((a, b) => a + b, 0) + [...gapUnits.values()].reduce((a, b) => a + b, 0)
  const start = Math.min(8, d * 0.05)
  const scale = (d * 0.95 - start) / total
  let t = start
  p.lines.forEach((l, i) => {
    t += (gapUnits.get(i) ?? 0) * scale
    l.start = t
    t += units[i] * scale
  })
}

function applyLrc(p: Parsed, lrc: string) {
  const times: number[] = []
  for (const m of lrc.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]\s*(.+)/g)) {
    times.push(Number(m[1]) * 60 + Number(m[2]))
  }
  p.lines.forEach((l, i) => {
    if (times[i] != null) {
      l.start = times[i]
      l.estimated = false
    }
  })
}

function group(p: Parsed): Lyrics {
  const sections: Lyrics['sections'] = []
  for (const l of p.lines) {
    const last = sections[sections.length - 1]
    if (last && last.name === l.section) last.lines.push(l)
    else sections.push({ name: l.section, lines: [l] })
  }
  return { lines: p.lines, sections, timed: p.lines.every((l) => !l.estimated) }
}

/** Index of the line being sung at time t (or -1 before the first line). */
export function lineAt(lyrics: Lyrics, t: number): number {
  const lines = lyrics.lines
  let lo = 0
  let hi = lines.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].start <= t) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}
