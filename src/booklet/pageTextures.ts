import * as THREE from 'three/webgpu'
import type { Album } from '../content/album'
import { drawPage, type PageSpec, type PageStyle } from './pages'

// Page textures. Every page has a small version so the booklet always looks
// complete; only pages near the open spread are printed at full resolution,
// keeping memory low on phones.

const LOW = 256

interface Entry {
  canvas: HTMLCanvasElement
  texture: THREE.CanvasTexture
  res: number
  version: number
  highlight: number
}

export class PageTextures {
  private entries: Entry[] = []
  private listeners = new Set<(page: number, tex: THREE.Texture) => void>()

  constructor(
    private album: Album,
    private pages: PageSpec[],
    private hiRes: number,
    private style: PageStyle = 'cd',
  ) {
    pages.forEach((_, i) => {
      this.entries[i] = this.make(i, LOW)
      this.draw(i, -1)
    })
  }

  texture(page: number) {
    return this.entries[page].texture
  }

  /** Called when a page's texture object is replaced (resolution change). */
  onSwap(fn: (page: number, tex: THREE.Texture) => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  /**
   * Print the given pages at full resolution and drop others back to low.
   * `sharp` pages (the ones being read up close) get `sharpRes` instead.
   */
  focus(pages: Set<number>, sharp?: Set<number>, sharpRes = this.hiRes) {
    this.entries.forEach((e, i) => {
      const want = sharp?.has(i) ? Math.max(sharpRes, this.hiRes) : pages.has(i) ? this.hiRes : LOW
      if (e.res === want) return
      const next = this.make(i, want)
      next.highlight = e.highlight
      this.entries[i] = next
      this.draw(i, e.highlight).then(() => {
        if (this.entries[i] !== next) return
        this.listeners.forEach((l) => l(i, next.texture))
        e.texture.dispose()
      })
    })
  }

  /** Re-print a lyrics page with a line lit (or -1 for none). */
  highlight(page: number, line: number) {
    const e = this.entries[page]
    if (!e || e.highlight === line) return
    e.highlight = line
    if (e.res > LOW) this.draw(page, line)
  }

  dispose() {
    this.entries.forEach((e) => e.texture.dispose())
    this.listeners.clear()
  }

  private make(page: number, res: number): Entry {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = res
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    // Odd pages are the backs of sheets and are seen mirrored.
    if (page % 2 === 1) {
      texture.repeat.x = -1
      texture.offset.x = 1
    }
    return { canvas, texture, res, version: 0, highlight: -1 }
  }

  private async draw(page: number, highlight: number) {
    const e = this.entries[page]
    const version = ++e.version
    // Draw off-screen first so a half-printed page never shows.
    const scratch = document.createElement('canvas')
    scratch.width = scratch.height = e.res
    await drawPage(scratch.getContext('2d')!, this.pages[page], { album: this.album, highlightLine: highlight, style: this.style })
    if (version !== e.version || this.entries[page] !== e) return
    const ctx = e.canvas.getContext('2d')!
    ctx.drawImage(scratch, 0, 0)
    e.texture.needsUpdate = true
  }
}
