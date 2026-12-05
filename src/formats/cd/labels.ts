import * as THREE from 'three/webgpu'
import { FONTS } from '../../booklet/fonts'
import type { Album } from '../../content/album'

// Printed artwork for the disc and the CD player's LCD.

/**
 * Silkscreen disc label. Transparent areas let the mirror surface (and its
 * rainbow) show through, as on many real pressings.
 */
export function makeDiscLabel(album: Album) {
  const S = 1024
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const cx = S / 2
  const R = S / 2 // disc outer radius on the canvas
  const gold = '#d6ac55'
  const ink = '#1b1410'

  // Outer printed band.
  g.fillStyle = ink
  g.beginPath()
  g.arc(cx, cx, R * 0.985, 0, Math.PI * 2)
  g.arc(cx, cx, R * 0.62, 0, Math.PI * 2, true)
  g.fill('evenodd')

  // Thin gold rings.
  g.strokeStyle = gold
  for (const [r, w] of [
    [0.95, 4],
    [0.64, 3],
    [0.4, 2],
  ] as const) {
    g.lineWidth = w
    g.beginPath()
    g.arc(cx, cx, R * r, 0, Math.PI * 2)
    g.stroke()
  }

  // Sunburst between the inner rings, over bare mirror.
  g.strokeStyle = 'rgba(214,172,85,0.55)'
  g.lineWidth = 2
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2
    g.beginPath()
    g.moveTo(cx + Math.cos(a) * R * 0.42, cx + Math.sin(a) * R * 0.42)
    g.lineTo(cx + Math.cos(a) * R * (i % 2 ? 0.55 : 0.6), cx + Math.sin(a) * R * (i % 2 ? 0.55 : 0.6))
    g.stroke()
  }

  arcText(g, album.title.toUpperCase(), cx, R * 0.79, -Math.PI / 2, `700 ${S * 0.052}px ${FONTS.display}`, gold, 0.11)
  arcText(g, album.artist.toUpperCase(), cx, R * 0.8, Math.PI / 2, `600 ${S * 0.04}px ${FONTS.label}`, '#efe4cc', 0.075, true)

  g.font = `500 ${S * 0.022}px ${FONTS.label}`
  g.fillStyle = 'rgba(239,228,204,0.7)'
  g.textAlign = 'center'
  g.fillText('DIGITAL AUDIO', cx - R * 0.8, cx + S * 0.008)
  g.fillText(`℗ ${album.year}`, cx + R * 0.8, cx + S * 0.008)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

export function arcText(
  g: CanvasRenderingContext2D,
  str: string,
  cx: number,
  radius: number,
  centreAngle: number,
  font: string,
  color: string,
  spacing: number,
  bottom = false,
) {
  g.save()
  g.font = font
  g.fillStyle = color
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const chars = [...str]
  const total = (chars.length - 1) * spacing
  chars.forEach((ch, i) => {
    const offset = -total / 2 + i * spacing
    const a = bottom ? centreAngle - offset : centreAngle + offset
    g.save()
    g.translate(cx + Math.cos(a) * radius, cx + Math.sin(a) * radius)
    g.rotate(bottom ? a - Math.PI / 2 : a + Math.PI / 2)
    g.fillText(ch, 0, 0)
    g.restore()
  })
  g.restore()
}

/** The CD player's segment-style LCD, redrawn when the track or time changes. */
export class Lcd {
  readonly canvas = document.createElement('canvas')
  readonly texture: THREE.CanvasTexture
  private last = ''

  constructor() {
    this.canvas.width = 512
    this.canvas.height = 160
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.draw(1, 0, false, 'cd')
  }

  draw(track: number, seconds: number, playing: boolean, mode: string) {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    const key = `${track}|${m}|${s}|${playing}|${mode}`
    if (key === this.last) return
    this.last = key
    const g = this.canvas.getContext('2d')!
    const W = this.canvas.width
    const H = this.canvas.height
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#9fb59a')
    bg.addColorStop(1, '#7f9a7c')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    // Unlit segments ghost behind lit ones, like a real LCD.
    g.font = `700 92px ui-monospace, 'Courier New', monospace`
    g.textBaseline = 'middle'
    g.fillStyle = 'rgba(30,45,30,0.12)'
    g.fillText('88 88:88', 36, H * 0.58)
    g.fillStyle = '#1e2b1e'
    g.fillText(`${String(track).padStart(2, '0')} ${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, 36, H * 0.58)
    g.font = `700 26px ui-monospace, monospace`
    g.fillText(playing ? '▶ PLAY' : '❙❙ PAUSE', 36, 26)
    g.fillText('ESP', W - 90, 26)
    g.fillText(mode.toUpperCase(), W - 90, H - 22)
    this.texture.needsUpdate = true
  }

  dispose() {
    this.texture.dispose()
  }
}
