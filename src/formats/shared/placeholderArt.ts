import * as THREE from 'three/webgpu'
import type { Palette } from '../../content/album'

// Clearly marked stand-in artwork, drawn in the album's palette, used until
// the real art is uploaded to content/art/.
export function makePlaceholderCover(opts: {
  title: string
  artist: string
  subtitle?: string
  palette: Palette
  size?: number
}): THREE.CanvasTexture {
  const size = opts.size ?? 1024
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')!
  const { primary, secondary, shadow } = opts.palette

  // Sky-to-earth gradient with a sun glow, in the spirit of the art direction.
  const sky = g.createLinearGradient(0, 0, 0, size)
  sky.addColorStop(0, shadow)
  sky.addColorStop(0.55, secondary)
  sky.addColorStop(0.62, primary)
  sky.addColorStop(1, shadow)
  g.fillStyle = sky
  g.fillRect(0, 0, size, size)

  const glow = g.createRadialGradient(size * 0.5, size * 0.6, 0, size * 0.5, size * 0.6, size * 0.5)
  glow.addColorStop(0, 'rgba(255,240,200,0.85)')
  glow.addColorStop(0.25, 'rgba(255,200,120,0.35)')
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = glow
  g.fillRect(0, 0, size, size)

  // Distant hills.
  g.fillStyle = shadow
  g.beginPath()
  g.moveTo(0, size * 0.72)
  for (let x = 0; x <= size; x += size / 16) {
    g.lineTo(x, size * (0.68 + 0.05 * Math.sin(x * 0.011) + 0.02 * Math.sin(x * 0.037)))
  }
  g.lineTo(size, size)
  g.lineTo(0, size)
  g.fill()

  // Light film grain so it reads as print, not flat colour.
  const img = g.getImageData(0, 0, size, size)
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18
    img.data[i] += n
    img.data[i + 1] += n
    img.data[i + 2] += n
  }
  g.putImageData(img, 0, 0)

  g.textAlign = 'center'
  g.fillStyle = '#f6ecd6'
  g.shadowColor = 'rgba(0,0,0,0.6)'
  g.shadowBlur = size * 0.02
  g.font = `700 ${size * 0.075}px Georgia, 'Times New Roman', serif`
  g.fillText(opts.title.toUpperCase(), size / 2, size * 0.17)
  g.font = `600 ${size * 0.04}px Georgia, serif`
  g.fillText(opts.artist, size / 2, size * 0.235)
  if (opts.subtitle) {
    g.font = `italic ${size * 0.035}px Georgia, serif`
    g.fillText(opts.subtitle, size / 2, size * 0.9)
  }

  // Placeholder stamp.
  g.shadowBlur = 0
  g.save()
  g.translate(size * 0.82, size * 0.08)
  g.rotate(Math.PI / 4)
  g.fillStyle = 'rgba(200,30,30,0.85)'
  g.fillRect(-size * 0.3, -size * 0.025, size * 0.6, size * 0.05)
  g.fillStyle = '#fff'
  g.font = `700 ${size * 0.026}px system-ui, sans-serif`
  g.fillText('PLACEHOLDER ART', 0, size * 0.009)
  g.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
