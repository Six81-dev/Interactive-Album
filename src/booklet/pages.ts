import type { Album, Palette, Track } from '../content/album'
import { loadContentImage } from '../content/images'
import { loadLyrics, type Lyrics } from '../content/lyrics'
import { FONTS, fontsReady } from './fonts'

// The CD booklet: 32 square pages (a real stapled booklet needs a multiple
// of four). Each song gets a spread: artwork on the left, lyrics on the right.

export type PageSpec =
  | { kind: 'cover' }
  | { kind: 'intro' }
  | { kind: 'contents' }
  | { kind: 'trackArt'; track: Track }
  | { kind: 'trackLyrics'; track: Track }
  | { kind: 'credits' }
  | { kind: 'photos'; index: number }
  | { kind: 'dedication' }
  | { kind: 'back' }

export function bookletPages(album: Album): PageSpec[] {
  const pages: PageSpec[] = [{ kind: 'cover' }, { kind: 'intro' }, { kind: 'contents' }]
  for (const track of album.tracks) pages.push({ kind: 'trackArt', track }, { kind: 'trackLyrics', track })
  pages.push({ kind: 'credits' }, { kind: 'photos', index: 0 }, { kind: 'photos', index: 1 }, { kind: 'dedication' }, { kind: 'back' })
  while (pages.length % 4) pages.splice(pages.length - 1, 0, { kind: 'photos', index: pages.length })
  return pages
}

export interface DrawOptions {
  album: Album
  style?: PageStyle
  /** Line being sung, if this page shows the currently playing track. */
  highlightLine?: number
}

// ---------------------------------------------------------------- era styles

export type PageStyle = 'cd' | 'vinyl' | 'cassette'

interface Theme {
  /** Light card stock (vinyl) or dark print (CD, cassette). */
  light: boolean
  paper: string
  ink: string
  inkSoft: string
  accent: string
  /** Text colour of the line being sung. */
  lit: string
  display: string
  body: string
  label: string
  upper: boolean
}

const THEMES: Record<PageStyle, Theme> = {
  // 1990s CD: dark gloss, engraved serif capitals.
  cd: {
    light: false,
    paper: '#141110',
    ink: '#efe4cc',
    inkSoft: 'rgba(239,228,204,0.62)',
    accent: '#c9a55a',
    lit: '#fff6e0',
    display: FONTS.display,
    body: FONTS.body,
    label: FONTS.label,
    upper: true,
  },
  // 1970s vinyl: cream card, blackletter, letterpress ink.
  vinyl: {
    light: true,
    paper: '#e8dcc0',
    ink: '#2b1e14',
    inkSoft: 'rgba(43,30,20,0.66)',
    accent: '#8a2a18',
    lit: '#8a2a18',
    display: FONTS.blackletter,
    body: FONTS.fell,
    label: FONTS.fell,
    upper: false,
  },
  // 1980s cassette: black and chrome with neon.
  cassette: {
    light: false,
    paper: '#0b0a16',
    ink: '#eef0ff',
    inkSoft: 'rgba(214,220,255,0.6)',
    accent: '#ff3da6',
    lit: '#7ff3ff',
    display: FONTS.chrome,
    body: FONTS.label,
    label: FONTS.wide,
    upper: true,
  },
}

const themeOf = new WeakMap<CanvasRenderingContext2D, Theme>()
const T = (ctx: CanvasRenderingContext2D) => themeOf.get(ctx) ?? THEMES.cd
const cap = (ctx: CanvasRenderingContext2D, s: string) => (T(ctx).upper ? s.toUpperCase() : s)

/** Prints one page onto a square canvas. */
export async function drawPage(ctx: CanvasRenderingContext2D, page: PageSpec, opts: DrawOptions) {
  await fontsReady()
  themeOf.set(ctx, THEMES[opts.style ?? 'cd'])
  const S = ctx.canvas.width
  ctx.save()
  ctx.clearRect(0, 0, S, S)
  switch (page.kind) {
    case 'cover':
      await drawCover(ctx, S, opts.album)
      break
    case 'intro':
      drawIntro(ctx, S, opts.album)
      break
    case 'contents':
      drawContents(ctx, S, opts.album)
      break
    case 'trackArt':
      await drawTrackArt(ctx, S, page.track, opts.album)
      break
    case 'trackLyrics':
      await drawTrackLyrics(ctx, S, page.track, opts.highlightLine ?? -1)
      break
    case 'credits':
      drawCredits(ctx, S, opts.album)
      break
    case 'photos':
      await drawPhotos(ctx, S, page.index, opts.album)
      break
    case 'dedication':
      drawDedication(ctx, S, opts.album)
      break
    case 'back':
      drawBack(ctx, S, opts.album)
      break
  }
  printFinish(ctx, S)
  ctx.restore()
}

// ---------------------------------------------------------------- helpers

const ALBUM_PALETTE: Palette = { name: 'Album', primary: '#e2b04a', secondary: '#6f8fae', shadow: '#1d140b' }

function paper(ctx: CanvasRenderingContext2D, S: number, tint = '#2a2018') {
  const th = T(ctx)
  ctx.fillStyle = th.paper
  ctx.fillRect(0, 0, S, S)
  if (th.light) {
    // Card stock: brighter centre, edges yellowed with age.
    const g = ctx.createRadialGradient(S * 0.5, S * 0.45, S * 0.1, S * 0.5, S * 0.5, S * 0.78)
    g.addColorStop(0, '#f1e7cf')
    g.addColorStop(1, '#d6c39a')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, S, S)
    return
  }
  const g = ctx.createRadialGradient(S * 0.5, S * 0.42, S * 0.05, S * 0.5, S * 0.5, S * 0.8)
  g.addColorStop(0, th === THEMES.cassette ? '#1c1638' : tint)
  g.addColorStop(1, th.paper)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  if (th === THEMES.cassette) {
    // Neon horizon grid along the bottom.
    ctx.save()
    ctx.strokeStyle = 'rgba(255,61,166,0.22)'
    ctx.lineWidth = Math.max(1, S * 0.0015)
    const horizon = S * 0.78
    for (let i = 0; i <= 8; i++) {
      const y = horizon + (S - horizon) * (i / 8) ** 1.8
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(S, y)
      ctx.stroke()
    }
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath()
      ctx.moveTo(S / 2 + i * S * 0.02, horizon)
      ctx.lineTo(S / 2 + i * S * 0.14, S)
      ctx.stroke()
    }
    ctx.restore()
  }
}

/** Colour for small accents that stays legible on light card. */
function accentOn(ctx: CanvasRenderingContext2D, color: string) {
  return T(ctx).light ? `color-mix(in srgb, ${color} 45%, #2b1e14)` : color
}

/** Ink grain and a soft vignette so pages read as printed card, not screens. */
function printFinish(ctx: CanvasRenderingContext2D, S: number) {
  const n = Math.max(64, Math.round(S / 8))
  const grain = document.createElement('canvas')
  grain.width = grain.height = n
  const g = grain.getContext('2d')!
  const img = g.createImageData(n, n)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 70
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 22
  }
  g.putImageData(img, 0, 0)
  ctx.globalCompositeOperation = 'overlay'
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')!
  ctx.fillRect(0, 0, S, S)
  ctx.globalCompositeOperation = 'source-over'
  const v = ctx.createRadialGradient(S / 2, S / 2, S * 0.45, S / 2, S / 2, S * 0.75)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, T(ctx).light ? 'rgba(90,60,20,0.18)' : 'rgba(0,0,0,0.28)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, S, S)
  if (T(ctx).light) {
    // Ring wear: the record pressing a faint circle into the card over the years.
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.strokeStyle = 'rgba(120,90,50,0.10)'
    ctx.lineWidth = S * 0.035
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S * 0.455, 0.2, Math.PI * 1.7)
    ctx.stroke()
    ctx.restore()
  }
}

function text(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  font: string,
  color: string,
  align: CanvasTextAlign = 'left',
  tracking = 0,
) {
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ;(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tracking}px`
  ctx.fillText(str, x, y)
  ;(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px'
}

/** Largest size (up to max) at which str fits within width. */
function fitSize(ctx: CanvasRenderingContext2D, str: string, weightFamily: (size: number) => string, max: number, width: number, tracking = 0) {
  let size = max
  for (; size > max * 0.4; size *= 0.96) {
    ctx.font = weightFamily(size)
    if (ctx.measureText(str).width + str.length * tracking * (size / max) <= width) break
  }
  return size
}

function wrap(ctx: CanvasRenderingContext2D, str: string, maxWidth: number): string[] {
  const words = str.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

function paragraph(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  font: string,
  color: string,
  lineHeight = 1.35,
  align: CanvasTextAlign = 'left',
) {
  ctx.font = font
  const lines = wrap(ctx, str, maxWidth)
  lines.forEach((l, i) => text(ctx, l, x, y + i * size * lineHeight, font, color, align))
  return y + lines.length * size * lineHeight
}

function rule(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string, w: number) {
  ctx.strokeStyle = color
  ctx.lineWidth = w
  ctx.beginPath()
  ctx.moveTo(x0, y)
  ctx.lineTo(x1, y)
  ctx.stroke()
}

/** A shofar silhouette: the album's recurring motif. */
function shofar(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.beginPath()
  const steps = 40
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = (t - 0.5) * size
    const y = -Math.sin(t * Math.PI * 0.9) * size * 0.22 + t * t * size * 0.1
    ctx.lineWidth = size * (0.02 + t * 0.07)
    if (i === 0) ctx.moveTo(x, y)
    else {
      ctx.lineTo(x, y)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(x, y)
    }
  }
  ctx.restore()
}

/** Placeholder painting in a track's palette until the real artwork arrives. */
function placeholderPainting(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: Palette, seed: number) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  const sky = ctx.createLinearGradient(0, y, 0, y + h)
  sky.addColorStop(0, p.shadow)
  sky.addColorStop(0.5, p.secondary)
  sky.addColorStop(0.64, p.primary)
  sky.addColorStop(1, p.shadow)
  ctx.fillStyle = sky
  ctx.fillRect(x, y, w, h)
  const glow = ctx.createRadialGradient(x + w * 0.55, y + h * 0.62, 0, x + w * 0.55, y + h * 0.62, w * 0.55)
  glow.addColorStop(0, 'rgba(255,240,205,0.8)')
  glow.addColorStop(0.3, 'rgba(255,200,120,0.25)')
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(x, y, w, h)
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = layer === 2 ? p.shadow : `color-mix(in srgb, ${p.shadow} ${55 + layer * 20}%, ${p.secondary})`
    ctx.beginPath()
    const base = y + h * (0.66 + layer * 0.08)
    ctx.moveTo(x, y + h)
    for (let i = 0; i <= 24; i++) {
      const px = x + (w * i) / 24
      const n = Math.sin(i * 0.9 + seed * 1.7 + layer) * 0.035 + Math.sin(i * 2.3 + seed + layer * 2) * 0.015
      ctx.lineTo(px, base + n * h)
    }
    ctx.lineTo(x + w, y + h)
    ctx.fill()
  }
  // Brush texture.
  ctx.globalAlpha = 0.07
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = i % 2 ? '#fff' : '#000'
    ctx.lineWidth = 1 + ((i * 37) % 7)
    const sx = x + ((i * 97 + seed * 31) % 1000) / 1000 * w
    const sy = y + ((i * 61 + seed * 17) % 1000) / 1000 * h
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + w * 0.04, sy + h * 0.006)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.restore()
}

function placeholderStamp(ctx: CanvasRenderingContext2D, S: number) {
  ctx.save()
  ctx.translate(S * 0.86, S * 0.09)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = 'rgba(190,30,30,0.85)'
  ctx.fillRect(-S * 0.3, -S * 0.022, S * 0.6, S * 0.044)
  text(ctx, 'PLACEHOLDER ART', 0, S * 0.009, `600 ${S * 0.024}px ${FONTS.label}`, '#fff', 'center', S * 0.003)
  ctx.restore()
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height)
  const iw = img.width * s
  const ih = img.height * s
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
}

// ---------------------------------------------------------------- pages

async function drawCover(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  const img = await loadContentImage(album.cover)
  if (img) {
    cover(ctx, img, 0, 0, S, S)
    // A soft shade behind the lettering so it reads over a bright sky.
    const g = ctx.createLinearGradient(0, 0, 0, S * 0.42)
    g.addColorStop(0, 'rgba(10,6,2,0.62)')
    g.addColorStop(0.6, 'rgba(10,6,2,0.3)')
    g.addColorStop(1, 'rgba(10,6,2,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, S, S * 0.42)
  } else {
    placeholderPainting(ctx, 0, 0, S, S, album.tracks[0]?.palette ?? ALBUM_PALETTE, 7)
    placeholderStamp(ctx, S)
  }
  // Title lettering is added here because image generators garble text.
  ctx.shadowColor = 'rgba(0,0,0,0.65)'
  ctx.shadowBlur = S * 0.02
  text(ctx, album.artist.toUpperCase(), S / 2, S * 0.1, `600 ${S * 0.034}px ${T(ctx).label}`, T(ctx).light ? '#f3ead6' : T(ctx).ink, 'center', S * 0.012)
  text(ctx, cap(ctx, 'Know Thy'), S / 2, S * 0.19, `700 ${S * 0.07}px ${T(ctx).display}`, T(ctx).light ? '#f3ead6' : T(ctx).ink, 'center', S * 0.008)
  text(ctx, cap(ctx, 'Namesake'), S / 2, S * 0.27, `700 ${S * 0.085}px ${T(ctx).display}`, T(ctx).light ? '#f3ead6' : T(ctx).ink, 'center', S * 0.01)
  ctx.shadowBlur = 0
}

function drawIntro(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  paper(ctx, S)
  const m = S * 0.12
  shofar(ctx, S / 2, S * 0.17, S * 0.22, T(ctx).accent)
  text(ctx, cap(ctx, album.title), S / 2, S * 0.32, `700 ${S * 0.05}px ${T(ctx).display}`, T(ctx).ink, 'center', S * 0.006)
  rule(ctx, S * 0.4, S * 0.6, S * 0.36, T(ctx).accent, S * 0.002)
  let y = paragraph(ctx, album.description, S / 2, S * 0.43, S - m * 2, S * 0.034, `400 ${S * 0.034}px ${T(ctx).body}`, T(ctx).ink, 1.4, 'center')
  y += S * 0.04
  text(ctx, 'THE ARC', S / 2, y, `600 ${S * 0.024}px ${T(ctx).label}`, T(ctx).accent, 'center', S * 0.008)
  paragraph(ctx, album.arc, S / 2, y + S * 0.045, S - m * 2, S * 0.03, `italic 400 ${S * 0.03}px ${T(ctx).body}`, T(ctx).inkSoft, 1.4, 'center')
}

function drawContents(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  paper(ctx, S, '#231b14')
  const m = S * 0.11
  text(ctx, 'CONTENTS', S / 2, S * 0.14, `600 ${S * 0.03}px ${T(ctx).label}`, T(ctx).accent, 'center', S * 0.014)
  const top = S * 0.22
  const row = (S * 0.68) / album.tracks.length
  album.tracks.forEach((t, i) => {
    const y = top + i * row
    text(ctx, String(t.number).padStart(2, '0'), m, y, `600 ${S * 0.03}px ${T(ctx).label}`, accentOn(ctx, t.palette.primary))
    text(ctx, t.title, m + S * 0.07, y, `600 ${S * 0.035}px ${T(ctx).body}`, T(ctx).ink)
    text(ctx, t.scripture, S - m, y, `500 ${S * 0.025}px ${T(ctx).label}`, T(ctx).inkSoft, 'right', S * 0.003)
  })
}

async function drawTrackArt(ctx: CanvasRenderingContext2D, S: number, track: Track, album: Album) {
  const img = await loadContentImage(track.art)
  if (img) cover(ctx, img, 0, 0, S, S)
  else {
    placeholderPainting(ctx, 0, 0, S, S, track.palette, track.number)
    placeholderStamp(ctx, S)
  }
  // Caption band.
  const g = ctx.createLinearGradient(0, S * 0.55, 0, S)
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(0.45, 'rgba(0,0,0,0.6)')
  g.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = g
  ctx.fillRect(0, S * 0.55, S, S * 0.45)
  const m = S * 0.08
  // Captions sit on a dark band over the art, so always print them light.
  const capInk = T(ctx).light ? '#f3ead6' : T(ctx).ink
  const capSoft = T(ctx).light ? 'rgba(243,234,214,0.7)' : T(ctx).inkSoft
  // The song's colour, lifted toward cream and shadowed so it reads on any painting.
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.8)'
  ctx.shadowBlur = S * 0.012
  text(ctx, String(track.number).padStart(2, '0'), m, S * 0.72, `700 ${S * 0.09}px ${T(ctx).display}`, `color-mix(in srgb, ${track.palette.primary} 60%, #f3ead6)`)
  ctx.restore()
  const titleSize = fitSize(ctx, cap(ctx, track.title), (z) => `700 ${z}px ${T(ctx).display}`, S * 0.045, S - m * 2, S * 0.004)
  text(ctx, cap(ctx, track.title), m, S * 0.79, `700 ${titleSize}px ${T(ctx).display}`, capInk, 'left', S * 0.004 * (titleSize / (S * 0.045)))
  text(ctx, `${track.scripture.toUpperCase()}  ·  ${album.artist.toUpperCase()}`, m, S * 0.835, `500 ${S * 0.022}px ${T(ctx).label}`, capSoft, 'left', S * 0.006)
  paragraph(ctx, track.linerNote, m, S * 0.885, S - m * 2, S * 0.027, `italic 400 ${S * 0.027}px ${T(ctx).body}`, capInk, 1.3)
}

const lyricsCache = new Map<number, Promise<Lyrics>>()

async function drawTrackLyrics(ctx: CanvasRenderingContext2D, S: number, track: Track, highlight: number) {
  let lp = lyricsCache.get(track.number)
  if (!lp) {
    lp = loadLyrics(track, 240)
    lyricsCache.set(track.number, lp)
  }
  const lyrics = await lp
  paper(ctx, S, `color-mix(in srgb, ${track.palette.shadow} 70%, #2a2018)`)

  const m = S * 0.075
  const headSize = fitSize(ctx, cap(ctx, track.title), (z) => `700 ${z}px ${T(ctx).display}`, S * 0.03, S * 0.54, S * 0.004)
  text(ctx, cap(ctx, track.title), m, m + S * 0.02, `700 ${headSize}px ${T(ctx).display}`, T(ctx).ink, 'left', S * 0.004 * (headSize / (S * 0.03)))
  text(ctx, track.scripture.toUpperCase(), S - m, m + S * 0.02, `500 ${S * 0.02}px ${T(ctx).label}`, accentOn(ctx, track.palette.primary), 'right', S * 0.006)
  rule(ctx, m, S - m, m + S * 0.04, 'rgba(239,228,204,0.25)', S * 0.0015)

  // Two columns; shrink the type until every section fits.
  const top = m + S * 0.085
  const bottom = S - m
  const gap = S * 0.05
  const colW = (S - m * 2 - gap) / 2
  let size = S * 0.026
  let layout: ReturnType<typeof layoutColumns> | null = null
  for (; size > S * 0.012; size *= 0.95) {
    layout = layoutColumns(ctx, lyrics, size, colW, bottom - top)
    if (layout) break
  }
  if (!layout) layout = layoutColumns(ctx, lyrics, size, colW, Number.MAX_SAFE_INTEGER)!

  const lh = size * 1.28
  for (const item of layout) {
    const x = m + item.col * (colW + gap)
    const y = top + item.y
    if (item.kind === 'section') {
      text(ctx, item.text.toUpperCase(), x, y + lh * 0.75, `600 ${size * 0.72}px ${T(ctx).label}`, accentOn(ctx, track.palette.primary), 'left', size * 0.12)
    } else {
      const on = item.index === highlight
      if (on) {
        ctx.shadowColor = T(ctx).light ? 'transparent' : track.palette.primary
        ctx.shadowBlur = size * 0.8
      }
      text(ctx, item.text, x + (item.cont ? size * 0.8 : 0), y + lh * 0.75, `${on ? 600 : 400} ${size}px ${T(ctx).body}`, on ? T(ctx).lit : T(ctx).ink)
      ctx.shadowBlur = 0
    }
  }
}

type LayoutItem = { kind: 'section' | 'line'; text: string; col: number; y: number; index: number; cont?: boolean }

function layoutColumns(ctx: CanvasRenderingContext2D, lyrics: Lyrics, size: number, colW: number, height: number): LayoutItem[] | null {
  const lh = size * 1.28
  ctx.font = `400 ${size}px ${T(ctx).body}`
  // Build blocks (one per section) so sections are not split across columns.
  const blocks: LayoutItem[][] = []
  let index = 0
  for (const sec of lyrics.sections) {
    const block: LayoutItem[] = [{ kind: 'section', text: sec.name, col: 0, y: 0, index: -1 }]
    for (const l of sec.lines) {
      wrap(ctx, l.text, colW).forEach((piece, k) => block.push({ kind: 'line', text: piece, col: 0, y: 0, index, cont: k > 0 }))
      index++
    }
    blocks.push(block)
  }
  const out: LayoutItem[] = []
  let col = 0
  let y = 0
  for (const block of blocks) {
    const h = block.length * lh + lh * 0.45
    if (y + h > height && y > 0) {
      col++
      y = 0
    }
    if (col > 1) return null
    block.forEach((item, k) => out.push({ ...item, col, y: y + k * lh }))
    y += h
  }
  return out
}

function drawCredits(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  paper(ctx, S)
  const m = S * 0.12
  text(ctx, 'CREDITS', S / 2, S * 0.16, `600 ${S * 0.03}px ${T(ctx).label}`, T(ctx).accent, 'center', S * 0.014)
  let y = S * 0.27
  for (const [role, who] of album.credits) {
    text(ctx, role.toUpperCase(), S / 2, y, `500 ${S * 0.022}px ${T(ctx).label}`, T(ctx).inkSoft, 'center', S * 0.006)
    text(ctx, who, S / 2, y + S * 0.048, `600 ${S * 0.036}px ${T(ctx).body}`, T(ctx).ink, 'center')
    y += S * 0.12
  }
  y += S * 0.02
  rule(ctx, S * 0.42, S * 0.58, y, T(ctx).accent, S * 0.002)
  paragraph(
    ctx,
    'Scripture paraphrased from the book of Joshua. Lyrics follow the biblical text; any errors are the artist’s own.',
    S / 2,
    y + S * 0.07,
    S - m * 2.4,
    S * 0.026,
    `italic 400 ${S * 0.026}px ${T(ctx).body}`,
    T(ctx).inkSoft,
    1.4,
    'center',
  )
}

/** Zoom and focus (0–1 across, 0–1 down) for detail crops on the photo pages. */
const DETAILS: [number, number, number][] = [
  [1.7, 0.35, 0.45],
  [1.5, 0.65, 0.6],
  [1.9, 0.5, 0.3],
  [1.6, 0.3, 0.7],
  [1.8, 0.7, 0.4],
]

/** Fill a box with a zoomed-in part of an image centred on (fx, fy). */
function crop(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom: number, fx: number, fy: number) {
  const s = Math.max(w / img.width, h / img.height) * zoom
  const iw = img.width * s
  const ih = img.height * s
  const ox = Math.min(0, Math.max(w - iw, w / 2 - fx * iw))
  const oy = Math.min(0, Math.max(h - ih, h / 2 - fy * ih))
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.drawImage(img, x + ox, y + oy, iw, ih)
  ctx.restore()
}

async function drawPhotos(ctx: CanvasRenderingContext2D, S: number, index: number, album: Album) {
  paper(ctx, S, '#1f1913')
  const frames: [number, number, number, number, number][] =
    index % 2 === 0
      ? [
          [0.1, 0.12, 0.48, 0.42, -0.04],
          [0.46, 0.46, 0.44, 0.4, 0.05],
        ]
      : [
          [0.14, 0.1, 0.72, 0.5, 0.015],
          [0.2, 0.62, 0.36, 0.28, -0.05],
        ]
  const picks = frames.map((_, k) => album.tracks[(index * 3 + k * 5) % album.tracks.length])
  const imgs = await Promise.all(picks.map((t) => loadContentImage(t.art)))
  frames.forEach(([fx, fy, fw, fh, rot], k) => {
    const t = picks[k]
    ctx.save()
    ctx.translate((fx + fw / 2) * S, (fy + fh / 2) * S)
    ctx.rotate(rot)
    const w = fw * S
    const h = fh * S
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = S * 0.02
    ctx.shadowOffsetY = S * 0.008
    ctx.fillStyle = '#ece4d4'
    ctx.fillRect(-w / 2, -h / 2, w, h)
    ctx.shadowColor = 'transparent'
    const b = S * 0.018
    const img = imgs[k]
    if (img) {
      // A close-up from the song's painting, like a detail print.
      const f = DETAILS[(t.number + k) % DETAILS.length]
      crop(ctx, img, -w / 2 + b, -h / 2 + b, w - b * 2, h - b * 4, f[0], f[1], f[2])
    } else placeholderPainting(ctx, -w / 2 + b, -h / 2 + b, w - b * 2, h - b * 4, t.palette, t.number + 20)
    text(ctx, img ? t.title : 'photo to come', 0, h / 2 - b * 1.2, `italic 400 ${S * 0.024}px ${T(ctx).body}`, '#5a4a38', 'center')
    ctx.restore()
  })
}

function drawDedication(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  paper(ctx, S, '#2b2016')
  shofar(ctx, S / 2, S * 0.36, S * 0.3, T(ctx).accent)
  paragraph(ctx, album.dedication, S / 2, S * 0.55, S * 0.7, S * 0.04, `italic 400 ${S * 0.04}px ${T(ctx).body}`, T(ctx).ink, 1.35, 'center')
}

function drawBack(ctx: CanvasRenderingContext2D, S: number, album: Album) {
  paper(ctx, S, '#1d1510')
  const m = S * 0.1
  text(ctx, album.artist.toUpperCase(), S / 2, S * 0.12, `600 ${S * 0.026}px ${T(ctx).label}`, T(ctx).inkSoft, 'center', S * 0.012)
  text(ctx, cap(ctx, album.title), S / 2, S * 0.18, `700 ${S * 0.045}px ${T(ctx).display}`, T(ctx).ink, 'center', S * 0.006)
  const top = S * 0.27
  const row = S * 0.046
  album.tracks.forEach((t, i) => {
    const y = top + i * row
    text(ctx, `${String(t.number).padStart(2, '0')}  ${t.title}`, m + S * 0.04, y, `400 ${S * 0.03}px ${T(ctx).body}`, T(ctx).ink)
  })
  // Barcode-style strip and small print, as on a real release.
  const bx = S - m - S * 0.18
  const by = S - m - S * 0.08
  ctx.fillStyle = '#efe4cc'
  ctx.fillRect(bx - S * 0.01, by - S * 0.01, S * 0.2, S * 0.1)
  ctx.fillStyle = '#111'
  for (let i = 0, x = bx; x < bx + S * 0.18; i++) {
    const w = S * (0.002 + ((i * 7) % 4) * 0.0012)
    if (i % 3 !== 1) ctx.fillRect(x, by, w, S * 0.065)
    x += w + S * 0.0018
  }
  text(ctx, `℗ & © ${album.year} ${album.artist}. All rights reserved.`, m, S - m, `500 ${S * 0.018}px ${T(ctx).label}`, T(ctx).inkSoft, 'left', S * 0.003)
}
