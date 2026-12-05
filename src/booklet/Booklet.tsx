import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import type { Album } from '../content/album'
import { lyricsStore } from '../content/lyricsStore'
import type { QualitySettings } from '../scene/quality'
import { bookletStore } from './bookletStore'
import { zoomStore } from './zoomStore'
import { createSheetGeometry, curlSheet, flattenSheet } from './curl'
import { PageTextures } from './pageTextures'
import { printMaterial } from './print'
import { bookletPages, type PageStyle } from './pages'

// The stapled CD booklet: 120 × 120 mm pages, spine on the left.
export const PAGE = 1.2
const EPS = 0.0009 // paper thickness, keeps stacked sheets from flickering

interface Anim {
  sheet: number
  p: number
  vel: number
  target: 0 | 1
  grabV: number
  lead: number
  dragging: boolean
  // Drag bookkeeping
  startX: number
  startP: number
  lastX: number
  lastT: number
  downT: number
  moved: boolean
}

interface BookletProps {
  album: Album
  quality: QualitySettings
  /** Reading mode: turnable, and shifted so the visible part is centred. */
  interactive: boolean
  /** Era print style of the pages. */
  style?: PageStyle
  /** Page width/height in scene units. */
  size?: number
}

export function Booklet({ album, quality, interactive, style = 'cd', size = PAGE }: BookletProps) {
  const PAGE = size
  const pages = useMemo(() => bookletPages(album), [album])
  const sheetCount = pages.length / 2
  const hiRes = quality.tier === 'ultra' ? 2048 : quality.tier === 'high' ? 1536 : 1024
  const textures = useMemo(() => new PageTextures(album, pages, hiRes, style), [album, pages, hiRes, style])
  useEffect(() => () => textures.dispose(), [textures])

  const inner = useRef<THREE.Group>(null)
  const anim = useRef<Anim | null>(null)
  const turned = useRef(bookletStore.get().turned)
  const offset = useRef(0)
  if (import.meta.env.DEV || location.search.includes('debug')) {
    ;(window as unknown as Record<string, unknown>).__booklet = { anim, turned, store: bookletStore }
  }

  const sheets = useMemo(
    () =>
      Array.from({ length: sheetCount }, (_, k) => {
        const geo = createSheetGeometry(PAGE, PAGE)
        // Vinyl-era booklets are printed on uncoated card; CD booklets are satin.
        const finish = style === 'vinyl' ? 'matte' : 'satin'
        flattenSheet(geo, PAGE, k < turned.current)
        const front = printMaterial(textures.texture(k * 2), finish, THREE.FrontSide)
        const back = printMaterial(textures.texture(k * 2 + 1), finish, THREE.BackSide)
        return { geo, front, back }
      }),
    [sheetCount, textures, PAGE, style],
  )

  useEffect(() => {
    bookletStore.set({ sheets: sheetCount })
    return textures.onSwap((page, tex) => {
      const s = sheets[page >> 1]
      const mat = page % 2 ? s.back : s.front
      mat.map = tex
      mat.needsUpdate = true
    })
  }, [sheets, sheetCount, textures])

  useEffect(
    () => () =>
      sheets.forEach((s) => {
        s.geo.dispose()
        s.front.dispose()
        s.back.dispose()
      }),
    [sheets],
  )

  // Print the open spread (and the pages either side of it) at full
  // resolution; zoomed in, the open spread prints sharper still.
  const zoomRes = quality.tier === 'ultra' ? 3072 : quality.tier === 'high' ? 2560 : 2048
  useEffect(() => {
    const focus = () => {
      const t = bookletStore.get().turned
      const set = new Set<number>()
      for (let p = 2 * t - 3; p <= 2 * t + 2; p++) if (p >= 0 && p < pages.length) set.add(p)
      const sharp = zoomStore.zoomed() ? new Set([2 * t - 1, 2 * t].filter((p) => p >= 0 && p < pages.length)) : undefined
      textures.focus(set, sharp, zoomRes)
    }
    focus()
    let zoomed = zoomStore.zoomed()
    const a = bookletStore.subscribe(focus)
    const b = zoomStore.subscribe(() => {
      if (zoomStore.zoomed() === zoomed) return
      zoomed = zoomStore.zoomed()
      focus()
    })
    return () => {
      a()
      b()
    }
  }, [pages, textures, zoomRes])

  // Light the line being sung on the playing song's lyrics page.
  useEffect(() => {
    let lit = -1
    const update = () => {
      const { track, line } = lyricsStore.get()
      const page = pages.findIndex((p) => p.kind === 'trackLyrics' && p.track.number === track)
      if (lit >= 0 && lit !== page) textures.highlight(lit, -1)
      if (page >= 0) textures.highlight(page, line)
      lit = page
    }
    update()
    return lyricsStore.subscribe(update)
  }, [pages, textures])

  const startTurn = (forward: boolean, grabV = 0.5, lead = 0.25): Anim | null => {
    const t = turned.current
    if (forward ? t >= sheetCount : t <= 0) return null
    const sheet = forward ? t : t - 1
    return {
      sheet,
      p: forward ? 0 : 1,
      vel: 0,
      target: forward ? 1 : 0,
      grabV,
      lead,
      dragging: false,
      startX: 0,
      startP: forward ? 0 : 1,
      lastX: 0,
      lastT: 0,
      downT: 0,
      moved: false,
    }
  }

  const finish = (a: Anim) => {
    const forward = a.startP === 0
    if (forward && a.target === 1) turned.current = a.sheet + 1
    if (!forward && a.target === 0) turned.current = a.sheet
    flattenSheet(sheets[a.sheet].geo, PAGE, a.target === 1)
    anim.current = null
    const s = bookletStore.get()
    const dragged = a.moved
    bookletStore.set({ turned: turned.current, target: dragged ? turned.current : s.target })
  }

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const store = bookletStore.get()

    // Queue the next button/keyboard turn once the previous one has settled.
    if (!anim.current && store.target !== turned.current) {
      anim.current = startTurn(store.target > turned.current)
    }

    const a = anim.current
    if (a && !a.dragging) {
      // Critically damped spring toward the target side, solved exactly so
      // it behaves the same at any frame rate.
      const w = 11
      const x = a.p - a.target
      const decay = Math.exp(-w * dt)
      const c = a.vel + w * x
      a.p = a.target + (x + c * dt) * decay
      a.vel = (a.vel - w * c * dt) * decay
      if (Math.abs(a.target - a.p) < 0.002 && Math.abs(a.vel) < 0.02) {
        a.p = a.target
        finish(a)
      }
    }

    const cur = anim.current
    if (cur) curlSheet(sheets[cur.sheet].geo, PAGE, { progress: cur.p, grabV: cur.grabV, lead: cur.lead, bend: 0.55 })

    // Stack heights and centring.
    const n = sheetCount
    let progress = turned.current
    if (cur) progress = cur.startP === 0 ? cur.sheet + cur.p : cur.sheet + cur.p
    const g = inner.current
    if (g) {
      g.children.forEach((child, k) => {
        if (k >= n) return
        const p = cur && cur.sheet === k ? cur.p : k < turned.current ? 1 : 0
        const right = (n - k) * EPS
        const left = k * EPS
        child.position.z = right * (1 - p) + left * p + (cur && cur.sheet === k ? 0.004 : 0)
      })
      const target = interactive ? (progress < 1 ? (-PAGE / 2) * (1 - progress) : progress > n - 1 ? (PAGE / 2) * (progress - (n - 1)) : 0) : 0
      offset.current += (target - offset.current) * (1 - Math.exp(-dt * 8))
      g.position.x = offset.current
    }
  })

  const toLocal = (e: ThreeEvent<PointerEvent>) => {
    const p = inner.current!.worldToLocal(e.point.clone())
    return { x: p.x, v: p.y / PAGE + 0.5 }
  }

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    // Zoomed in, a drag moves the view instead (see ReaderGestures).
    if (!interactive || zoomStore.zoomed()) return
    e.stopPropagation()
    ;(e.target as Element | null)?.setPointerCapture?.(e.pointerId)
    // A page still settling is snapped into place so the new gesture wins.
    if (anim.current) {
      anim.current.p = anim.current.target
      finish(anim.current)
    }
    const { x, v } = toLocal(e)
    const forward = x >= 0
    const grabV = Math.min(1, Math.max(0, v))
    const lead = Math.abs(grabV - 0.5) * 0.7
    const a = startTurn(forward, grabV, lead)
    if (!a) return
    a.dragging = true
    a.startX = a.lastX = x
    a.downT = a.lastT = performance.now()
    anim.current = a
  }

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const a = anim.current
    if (!a || !a.dragging) return
    // A second finger means a pinch: let the page fall back.
    if (zoomStore.get().live) {
      a.dragging = false
      a.target = a.startP === 0 ? 0 : 1
      return
    }
    const { x } = toLocal(e)
    if (Math.abs(x - a.startX) > 0.02) a.moved = true
    const p = Math.min(1, Math.max(0, a.startP + (a.startX - x) / (PAGE * 1.6)))
    const now = performance.now()
    const dtS = Math.max(0.001, (now - a.lastT) / 1000)
    a.vel = a.vel * 0.6 + ((p - a.p) / dtS) * 0.4
    a.p = p
    a.lastX = x
    a.lastT = now
  }

  // Ending a drag must never depend on where the finger is released.
  useEffect(() => {
    const end = () => onUpRef.current()
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    return () => {
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
  }, [])

  const onUp = () => {
    const a = anim.current
    if (!a || !a.dragging) return
    a.dragging = false
    if (!a.moved) {
      // A tap turns the page toward the side tapped, unless it turns out to
      // be the first half of a double tap (which zooms instead).
      const forward = a.startP === 0
      a.target = forward ? 0 : 1
      zoomStore.deferTap(() => (forward ? bookletStore.next() : bookletStore.prev()))
      return
    }
    if (a.vel > 1.2) a.target = 1
    else if (a.vel < -1.2) a.target = 0
    else a.target = a.p > 0.5 ? 1 : 0
  }
  const onUpRef = useRef(onUp)
  onUpRef.current = onUp

  return (
    <group>
      <group ref={inner}>
        {sheets.map((s, k) => (
          <group key={k}>
            <mesh geometry={s.geo} material={s.front} castShadow={quality.shadows} receiveShadow={quality.shadows} />
            <mesh geometry={s.geo} material={s.back} castShadow={quality.shadows} receiveShadow={quality.shadows} />
          </group>
        ))}
      </group>
      {interactive && (
        <mesh
          position={[0, 0, 0.6]}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <planeGeometry args={[PAGE * 2.6, PAGE * 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}
