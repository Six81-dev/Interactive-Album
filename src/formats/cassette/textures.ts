import * as THREE from 'three/webgpu'
import { FONTS } from '../../booklet/fonts'
import { drawPage, type PageSpec } from '../../booklet/pages'
import type { Album } from '../../content/album'

// Printed surfaces for the cassette edition: the shell's paper labels, the
// fold-out J-card's panels and the 80s deck's faceplate and meters.

/** Cassette shell, 100 × 63 × 12 mm. */
export const SHELL = { w: 1.0, h: 0.63, d: 0.12 }
/** Clear window through the shell, centred a little above the middle. */
export const WINDOW = { w: 0.6, h: 0.17, y: 0.045 }
export const HUB_X = 0.21
export const HUB_R = 0.11
export const PACK_MAX = 0.205

/** J-card panel, 64 × 102 mm, held upright. */
export const PANEL = { w: 0.64, h: 1.02 }

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

export function tex(c: HTMLCanvasElement, color = true) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

const NEON = ['#ff3da6', '#ffb13d', '#7ff3ff', '#8a5cff']

/** Paper label for one face of the shell, with the window cut out. */
export function makeShellLabel(album: Album, side: 'A' | 'B', res = 1024) {
  const W = res
  const H = Math.round((res * SHELL.h) / SHELL.w)
  const c = canvas(W, H)
  const g = c.getContext('2d')!
  const px = (x: number) => (x / SHELL.w) * W
  // Label covers the upper part; the lower band is bare shell.
  const top = px(0.04)
  const bottom = px(0.47)
  const left = px(0.05)
  const right = W - px(0.05)
  g.fillStyle = '#f2efe8'
  g.beginPath()
  g.roundRect(left, top, right - left, bottom - top, px(0.02))
  g.fill()
  // Stripes in neon across the label.
  const stripeY = top + (bottom - top) * 0.62
  NEON.forEach((col, i) => {
    g.fillStyle = col
    g.fillRect(left, stripeY + i * px(0.018), right - left, px(0.016))
  })
  g.fillStyle = '#16131f'
  g.font = `900 ${px(0.05)}px ${FONTS.chrome}`
  g.textBaseline = 'middle'
  g.fillText(side, left + px(0.03), top + px(0.05))
  g.font = `400 ${px(0.04)}px ${FONTS.wide}`
  g.textAlign = 'center'
  g.fillText(album.artist.toUpperCase(), W / 2, top + px(0.05))
  g.font = `700 ${px(0.03)}px ${FONTS.label}`
  g.textAlign = 'right'
  g.fillText('C-60', right - px(0.03), top + px(0.05))
  g.textAlign = 'center'
  g.font = `italic 600 ${px(0.028)}px ${FONTS.label}`
  g.fillStyle = '#3a3550'
  g.fillText(album.title.toUpperCase(), W / 2, stripeY - px(0.022))
  g.font = `600 ${px(0.022)}px ${FONTS.label}`
  g.fillText('HIGH BIAS · CHROME POSITION · 70μs', W / 2, bottom - px(0.02))

  // Window cut-out (and the ruler marks printed round it).
  const wx = W / 2 - px(WINDOW.w / 2) - px(0.01)
  const wy = H / 2 - px(WINDOW.y) - px(WINDOW.h / 2) - px(0.01)
  const ww = px(WINDOW.w) + px(0.02)
  const wh = px(WINDOW.h) + px(0.02)
  g.fillStyle = '#16131f'
  g.beginPath()
  g.roundRect(wx - px(0.012), wy - px(0.012), ww + px(0.024), wh + px(0.024), px(0.02))
  g.fill()
  g.globalCompositeOperation = 'destination-out'
  g.beginPath()
  g.roundRect(wx, wy, ww, wh, px(0.014))
  g.fill()
  g.globalCompositeOperation = 'source-over'
  return tex(c)
}

/** Rounded rectangle with a window hole, extruded into the shell body. */
export function shellGeometry() {
  const { w, h, d } = SHELL
  const r = 0.03
  const s = new THREE.Shape()
  s.moveTo(-w / 2 + r, -h / 2)
  s.lineTo(w / 2 - r, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r)
  s.lineTo(w / 2, h / 2 - r)
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2)
  s.lineTo(-w / 2 + r, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r)
  s.lineTo(-w / 2, -h / 2 + r)
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2)
  const hole = new THREE.Path()
  const hw = WINDOW.w / 2
  const hh = WINDOW.h / 2
  const cy = WINDOW.y
  hole.moveTo(-hw, cy - hh)
  hole.lineTo(-hw, cy + hh)
  hole.lineTo(hw, cy + hh)
  hole.lineTo(hw, cy - hh)
  hole.lineTo(-hw, cy - hh)
  s.holes.push(hole)
  const bevel = 0.006
  const geo = new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 })
  geo.translate(0, 0, -d / 2 + bevel)
  geo.computeVertexNormals()
  return geo
}

// ---------------------------------------------------------------- J-card

/**
 * The J-card's panels: the front cover, then the booklet's pages printed two
 * to a panel down the fold-out.
 */
export function jcardPanels(pages: PageSpec[]): PageSpec[][] {
  const panels: PageSpec[][] = [[pages[0]]]
  for (let i = 1; i < pages.length; i += 2) panels.push(pages.slice(i, i + 2))
  return panels
}

/** Panel showing a song's lyrics (to open the card at that song). */
export function panelForTrack(panels: PageSpec[][], n: number) {
  return Math.max(0, panels.findIndex((p) => p.some((s) => (s.kind === 'trackArt' || s.kind === 'trackLyrics') && s.track.number === n)))
}

/** Print one panel: the cover fills it; content panels hold two pages. */
export async function drawPanel(target: HTMLCanvasElement, specs: PageSpec[], album: Album, highlightLine = -1) {
  const W = target.width
  const H = target.height
  const g = target.getContext('2d')!
  g.fillStyle = '#0b0a16'
  g.fillRect(0, 0, W, H)
  const size = specs.length === 1 && specs[0].kind === 'cover' ? W : Math.min(W, H / 2)
  const scratch = canvas(size, size)
  const sg = scratch.getContext('2d')!
  if (specs[0].kind === 'cover') {
    await drawPage(sg, specs[0], { album, style: 'cassette' })
    g.drawImage(scratch, 0, 0)
    // Below the square cover, the classic title band.
    const y = W
    const band = g.createLinearGradient(0, y, 0, H)
    band.addColorStop(0, '#16132a')
    band.addColorStop(1, '#07060e')
    g.fillStyle = band
    g.fillRect(0, y, W, H - y)
    NEON.forEach((col, i) => {
      g.fillStyle = col
      g.fillRect(0, y + i * W * 0.018, W, W * 0.012)
    })
    g.fillStyle = '#eef0ff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `900 ${W * 0.075}px ${FONTS.chrome}`
    g.fillText(album.artist.toUpperCase(), W / 2, y + (H - y) * 0.42)
    g.font = `400 ${W * 0.05}px ${FONTS.wide}`
    g.fillStyle = '#7ff3ff'
    g.fillText(album.title.toUpperCase(), W / 2, y + (H - y) * 0.68)
    g.font = `600 ${W * 0.035}px ${FONTS.label}`
    g.fillStyle = 'rgba(214,220,255,0.6)'
    g.fillText('STEREO · CHROME · DIGITALLY MASTERED', W / 2, y + (H - y) * 0.88)
    return
  }
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    await drawPage(sg, spec, { album, style: 'cassette', highlightLine: spec.kind === 'trackLyrics' ? highlightLine : -1 })
    g.drawImage(scratch, (W - size) / 2, i * (H / 2) + (H / 2 - size) / 2)
  }
  // Fold crease shadow along the panel edges.
  const edge = g.createLinearGradient(0, 0, W, 0)
  edge.addColorStop(0, 'rgba(0,0,0,0.35)')
  edge.addColorStop(0.04, 'rgba(0,0,0,0)')
  edge.addColorStop(0.96, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(0,0,0,0.35)')
  g.fillStyle = edge
  g.fillRect(0, 0, W, H)
}

/** Inside face of the card stock. */
export function makeCardBack() {
  const c = canvas(256, 408)
  const g = c.getContext('2d')!
  g.fillStyle = '#e9e6ee'
  g.fillRect(0, 0, 256, 408)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(90,80,120,${Math.random() * 0.05})`
    g.fillRect(Math.random() * 256, Math.random() * 408, 1.5, 1.5)
  }
  return tex(c)
}

// ---------------------------------------------------------------- deck

export const DECK = { w: 2.3, h: 1.25 }

/** Hairline-brushed faceplate with printed legends. */
export function makeFaceplate(album: Album) {
  const W = 2048
  const H = Math.round((W * DECK.h) / DECK.w)
  const c = canvas(W, H)
  const g = c.getContext('2d')!
  const px = (x: number) => (x / DECK.w) * W
  // Brushed aluminium: horizontal hairlines over a soft gradient.
  const base = g.createLinearGradient(0, 0, 0, H)
  base.addColorStop(0, '#c9ccd1')
  base.addColorStop(0.5, '#b4b7bd')
  base.addColorStop(1, '#a3a6ad')
  g.fillStyle = base
  g.fillRect(0, 0, W, H)
  for (let y = 0; y < H; y++) {
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`
    g.fillRect(0, y, W, 1)
  }
  // Black trim strip along the top with the model name.
  g.fillStyle = '#17171b'
  g.fillRect(0, 0, W, px(0.13))
  g.fillStyle = '#eef0ff'
  g.textBaseline = 'middle'
  g.font = `900 ${px(0.06)}px ${FONTS.chrome}`
  g.fillText(album.artist.toUpperCase(), px(0.08), px(0.065))
  g.font = `600 ${px(0.04)}px ${FONTS.label}`
  g.fillStyle = '#ff3da6'
  g.textAlign = 'right'
  g.fillText('STEREO CASSETTE DECK  KTN-86', W - px(0.08), px(0.065))
  g.textAlign = 'left'

  // Legends.
  g.fillStyle = '#25252b'
  g.font = `600 ${px(0.032)}px ${FONTS.label}`
  g.fillText('PEAK LEVEL METER   dB', px(1.27), px(0.21))
  g.fillText('TAPE COUNTER', px(1.27), px(0.86))
  g.fillText('TAPE  ▸ NORMAL  ▸ CrO₂  ▸ METAL', px(1.27), px(1.12))
  g.textAlign = 'center'
  g.fillText('AUTO REVERSE OFF', px(0.62), px(0.97))
  // Power LED ring.
  g.fillStyle = '#25252b'
  g.font = `600 ${px(0.028)}px ${FONTS.label}`
  g.fillText('POWER', px(2.12), px(1.12))
  return tex(c)
}

/** Backlit meter face; the needle is a separate mesh. */
export function makeMeterFace(label: string) {
  const W = 512
  const H = 320
  const c = canvas(W, H)
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(W / 2, H * 0.9, 20, W / 2, H * 0.9, W * 0.8)
  grad.addColorStop(0, '#fff2c4')
  grad.addColorStop(1, '#e2b85c')
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)
  const cx = W / 2
  const cy = H * 1.02
  const R = H * 0.8
  g.lineWidth = 3
  // Scale from −20 to +3 dB.
  const marks = [-20, -10, -7, -5, -3, -1, 0, 1, 2, 3]
  const angle = (db: number) => -0.75 + ((db + 20) / 23) * 1.5
  g.strokeStyle = '#2a2018'
  g.beginPath()
  g.arc(cx, cy, R, -Math.PI / 2 - 0.75, -Math.PI / 2 + angle(0))
  g.stroke()
  g.strokeStyle = '#c41a1a'
  g.lineWidth = 8
  g.beginPath()
  g.arc(cx, cy, R, -Math.PI / 2 + angle(0), -Math.PI / 2 + 0.75)
  g.stroke()
  g.font = `600 24px ${FONTS.label}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  marks.forEach((db) => {
    const a = angle(db) - Math.PI / 2
    g.strokeStyle = db > 0 ? '#c41a1a' : '#2a2018'
    g.lineWidth = 3
    g.beginPath()
    g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
    g.lineTo(cx + Math.cos(a) * (R + 16), cy + Math.sin(a) * (R + 16))
    g.stroke()
    g.fillStyle = db > 0 ? '#c41a1a' : '#2a2018'
    g.fillText(String(Math.abs(db)), cx + Math.cos(a) * (R + 38), cy + Math.sin(a) * (R + 38))
  })
  g.fillStyle = '#2a2018'
  g.font = `700 40px ${FONTS.label}`
  g.fillText('VU', cx, H * 0.62)
  g.font = `600 26px ${FONTS.label}`
  g.fillText(label, W * 0.12, H * 0.85)
  return tex(c)
}

/** Key cap legend. */
export function makeKeyLegend(symbol: string, label: string, red = false) {
  const c = canvas(192, 96)
  const g = c.getContext('2d')!
  g.fillStyle = '#1c1c21'
  g.fillRect(0, 0, 192, 96)
  g.fillStyle = red ? '#ff4d4d' : '#eef0ff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `700 44px ${FONTS.label}`
  g.fillText(symbol, 96, 40)
  g.font = `600 18px ${FONTS.label}`
  g.fillStyle = 'rgba(238,240,255,0.6)'
  g.fillText(label, 96, 78)
  return tex(c)
}

/** Three-digit mechanical tape counter. */
export class Counter {
  readonly canvas = canvas(256, 96)
  readonly texture = tex(this.canvas)
  private last = -1

  draw(n: number) {
    n = ((Math.floor(n) % 1000) + 1000) % 1000
    if (n === this.last) return
    this.last = n
    const g = this.canvas.getContext('2d')!
    g.fillStyle = '#0d0d10'
    g.fillRect(0, 0, 256, 96)
    const digits = String(n).padStart(3, '0')
    for (let i = 0; i < 3; i++) {
      const x = 14 + i * 80
      const drum = g.createLinearGradient(0, 8, 0, 88)
      drum.addColorStop(0, '#8d8d95')
      drum.addColorStop(0.25, '#f4f4f6')
      drum.addColorStop(0.75, '#f4f4f6')
      drum.addColorStop(1, '#8d8d95')
      g.fillStyle = drum
      g.fillRect(x, 8, 68, 80)
      g.fillStyle = '#111'
      g.font = `700 64px ${FONTS.label}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(digits[i], x + 34, 50)
    }
    this.texture.needsUpdate = true
  }
}
