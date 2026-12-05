import * as THREE from 'three/webgpu'
import { FONTS } from '../../booklet/fonts'
import type { Album, Track } from '../../content/album'
import { arcText } from '../cd/labels'

// Printed and pressed surfaces for the vinyl edition: groove maps cut from the
// real track lengths, side labels, walnut veneer and the platter's strobe.

/** Record dimensions (1 unit = 10 cm): a 12" LP. */
export const REC = {
  r: 1.5,
  /** Where the lead-in ends and music starts. */
  outer: 1.44,
  /** Where the last song ends and the run-out begins. */
  inner: 0.68,
  label: 0.5,
  thickness: 0.018,
}

/** Fractions of the side (0 = outer edge) at which each track starts. */
export function sideLayout(durations: number[]) {
  const safe = durations.map((d) => (d > 0 ? d : 40))
  const total = safe.reduce((a, b) => a + b, 0)
  let acc = 0
  const starts = safe.map((d) => {
    const s = acc / total
    acc += d
    return s
  })
  return { starts, total, safe }
}

/** Radius of the stylus at a fraction of the way through a side. */
export const radiusAt = (progress: number) => REC.outer - (REC.outer - REC.inner) * Math.min(1, Math.max(0, progress))
export const progressAt = (r: number) => (REC.outer - r) / (REC.outer - REC.inner)

function canvas(w: number, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function texture(c: HTMLCanvasElement, color = true) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  return t
}

// A tiny deterministic noise so every pressing looks the same.
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * The pressed face of one side: colour, roughness and the anisotropy map that
 * makes light run round the grooves. Gaps between songs are glossy bands, as
 * on a real record, so you can drop the needle between tracks.
 */
export function makeGrooveMaps(durations: number[], size: number) {
  const { starts } = sideLayout(durations)
  const S = size
  const c = S / 2
  const px = (r: number) => (r / REC.r) * c
  const rand = rng(durations.length * 977 + Math.round(durations.reduce((a, b) => a + b, 0)))

  // Roughness lives in the green channel (three reads .g).
  const rough = canvas(S)
  const g = rough.getContext('2d')!
  g.fillStyle = 'rgb(0,70,0)'
  g.fillRect(0, 0, S, S)
  const ring = (r0: number, r1: number, v: number) => {
    g.strokeStyle = `rgb(0,${Math.round(v * 255)},0)`
    g.lineWidth = Math.max(1, px(r1 - r0))
    g.beginPath()
    g.arc(c, c, px((r0 + r1) / 2), 0, Math.PI * 2)
    g.stroke()
  }
  // Rim and lead-in.
  ring(REC.outer, REC.r, 0.32)
  // Grooves: fine rings of slightly varying roughness.
  const step = (REC.r / c) * 1.5
  for (let r = REC.inner; r < REC.outer; r += step) ring(r, r + step, 0.22 + rand() * 0.1)
  // Gaps between songs: glossy land.
  const gapW = 0.012
  starts.slice(1).forEach((s) => {
    const r = radiusAt(s)
    ring(r - gapW / 2, r + gapW / 2, 0.08)
  })
  // Run-out: wide-pitch spiral, mostly smooth.
  ring(REC.label, REC.inner, 0.16)
  for (let r = REC.label + 0.03; r < REC.inner - 0.01; r += 0.025) ring(r, r + 0.003, 0.32)

  // Colour: black with a faint sheen difference between grooves and land.
  const col = canvas(S)
  const k = col.getContext('2d')!
  k.fillStyle = '#09090a'
  k.fillRect(0, 0, S, S)
  const band = (r0: number, r1: number, fill: string) => {
    k.strokeStyle = fill
    k.lineWidth = Math.max(1, px(r1 - r0))
    k.beginPath()
    k.arc(c, c, px((r0 + r1) / 2), 0, Math.PI * 2)
    k.stroke()
  }
  band(REC.inner, REC.outer, '#0e0e10')
  starts.slice(1).forEach((s) => {
    const r = radiusAt(s)
    band(r - gapW / 2, r + gapW / 2, '#070708')
  })
  // Matrix number etched in the run-out.
  k.save()
  k.translate(c, c)
  k.rotate(-0.6)
  k.font = `${S * 0.011}px ${FONTS.label}`
  k.fillStyle = '#2a2a2c'
  k.textAlign = 'center'
  k.fillText('JJN-1976-A  ✝  KTN', 0, px(REC.label + 0.07))
  k.restore()

  // Anisotropy: direction (R, G) is the groove's tangent, strength in blue.
  const A = Math.min(1024, S)
  const an = canvas(A)
  const a = an.getContext('2d')!
  const img = a.createImageData(A, A)
  const ac = A / 2
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < A; x++) {
      const dx = x + 0.5 - ac
      const dy = y + 0.5 - ac
      const rr = Math.hypot(dx, dy) || 1
      const r = (rr / ac) * REC.r
      const i = (y * A + x) * 4
      // Canvas y runs down while texture v runs up, so the tangent in UV space
      // is (dy, dx) here; only its axis matters.
      img.data[i] = Math.round((dy / rr) * 127.5 + 127.5)
      img.data[i + 1] = Math.round((dx / rr) * 127.5 + 127.5)
      img.data[i + 2] = r > REC.label && r < REC.r ? (r < REC.inner ? 90 : 255) : 0
      img.data[i + 3] = 255
    }
  }
  a.putImageData(img, 0, 0)

  return { map: texture(col), roughnessMap: texture(rough, false), anisotropyMap: texture(an, false) }
}

/** Paper label for one side, in a 70s pressing plant's style. */
export function makeRecordLabel(album: Album, side: 'A' | 'B', tracks: Track[], size: number) {
  const S = size
  const c = canvas(S)
  const g = c.getContext('2d')!
  const cx = S / 2
  const R = S / 2
  const pal = tracks[0]?.palette
  const base = side === 'A' ? '#7a1f14' : '#1f2f4a'
  const ink = '#f0e2c0'

  g.fillStyle = base
  g.beginPath()
  g.arc(cx, cx, R, 0, Math.PI * 2)
  g.fill()
  // Ink density varies, like old offset printing.
  const grad = g.createRadialGradient(cx * 0.8, cx * 0.7, 0, cx, cx, R)
  grad.addColorStop(0, 'rgba(255,240,210,0.12)')
  grad.addColorStop(1, 'rgba(0,0,0,0.25)')
  g.fillStyle = grad
  g.fill()
  if (pal) {
    g.strokeStyle = pal.secondary
    g.globalAlpha = 0.5
    g.lineWidth = S * 0.006
    g.beginPath()
    g.arc(cx, cx, R * 0.93, 0, Math.PI * 2)
    g.stroke()
    g.globalAlpha = 1
  }
  g.strokeStyle = ink
  g.lineWidth = S * 0.003
  g.beginPath()
  g.arc(cx, cx, R * 0.9, 0, Math.PI * 2)
  g.stroke()

  arcText(g, album.artist, cx, R * 0.76, -Math.PI / 2, `700 ${S * 0.085}px ${FONTS.blackletter}`, ink, 0.12)

  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = ink
  g.font = `italic ${S * 0.05}px ${FONTS.fell}`
  g.fillText(album.title, cx, cx - R * 0.42)

  // Side and speed either side of the spindle.
  g.font = `${S * 0.06}px ${FONTS.fell}`
  g.fillText(`SIDE ${side}`, cx - R * 0.5, cx - R * 0.06)
  g.font = `${S * 0.04}px ${FONTS.fell}`
  g.fillText('33⅓ R.P.M.', cx + R * 0.5, cx - R * 0.08)
  g.fillText('STEREO', cx + R * 0.5, cx + R * 0.02)
  g.fillText(`℗ ${album.year}`, cx - R * 0.5, cx + R * 0.04)

  // Track listing.
  g.font = `${S * 0.034}px ${FONTS.fell}`
  const y0 = cx + R * 0.2
  const lh = S * 0.042
  tracks.forEach((t, i) => {
    g.fillText(`${i + 1}. ${t.title}`, cx, y0 + i * lh)
  })

  // Spindle hole.
  g.fillStyle = '#050505'
  g.beginPath()
  g.arc(cx, cx, R * 0.075, 0, Math.PI * 2)
  g.fill()
  return texture(c)
}

/** Walnut veneer for the plinth. */
export function makeWalnut(size: number) {
  const W = size
  const H = size / 2
  const c = canvas(W, H)
  const g = c.getContext('2d')!
  const rand = rng(7)
  g.fillStyle = '#3d2414'
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 260; i++) {
    const y = rand() * H
    const amp = 4 + rand() * 18
    const freq = 0.002 + rand() * 0.006
    const phase = rand() * 10
    const light = rand() > 0.5
    g.strokeStyle = light ? `rgba(140,86,48,${0.05 + rand() * 0.12})` : `rgba(18,9,4,${0.08 + rand() * 0.18})`
    g.lineWidth = 0.6 + rand() * 2.6
    g.beginPath()
    for (let x = 0; x <= W; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 2) * amp * 0.25
      if (x === 0) g.moveTo(x, yy)
      else g.lineTo(x, yy)
    }
    g.stroke()
  }
  return texture(c)
}

/** Strobe dots round the platter rim (they appear to stand still at speed). */
export function makeStrobe() {
  const W = 2048
  const H = 64
  const c = canvas(W, H)
  const g = c.getContext('2d')!
  g.fillStyle = '#b9bcc2'
  g.fillRect(0, 0, W, H)
  const rows = [180, 167, 133, 120]
  rows.forEach((n, row) => {
    const y = (row + 0.5) * (H / rows.length)
    for (let i = 0; i < n; i++) {
      g.fillStyle = '#2c2d31'
      g.fillRect((i / n) * W, y - 3, (W / n) * 0.5, 6)
    }
  })
  const t = texture(c)
  t.wrapS = THREE.RepeatWrapping
  return t
}

/** Small printed badge on the top plate. */
export function makeBadge(album: Album) {
  const c = canvas(512, 128)
  const g = c.getContext('2d')!
  g.fillStyle = '#16120e'
  g.fillRect(0, 0, 512, 128)
  g.strokeStyle = '#c7a764'
  g.lineWidth = 3
  g.strokeRect(6, 6, 500, 116)
  g.fillStyle = '#e8d6a8'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `700 44px ${FONTS.blackletter}`
  g.fillText(album.artist, 256, 54)
  g.font = `22px ${FONTS.fell}`
  g.fillText('Direct Drive · Stereo · 33⅓', 256, 98)
  return texture(c)
}

/** Paper inner sleeve, die-cut so the label shows. */
export function makeInnerSleeve(size: number) {
  const S = size
  const c = canvas(S)
  const g = c.getContext('2d')!
  g.fillStyle = '#ece6d6'
  g.fillRect(0, 0, S, S)
  const rand = rng(3)
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = `rgba(120,100,70,${rand() * 0.05})`
    g.fillRect(rand() * S, rand() * S, 2, 2)
  }
  g.globalCompositeOperation = 'destination-out'
  g.beginPath()
  g.arc(S / 2, S / 2, S * 0.17, 0, Math.PI * 2)
  g.fill()
  return texture(c)
}
