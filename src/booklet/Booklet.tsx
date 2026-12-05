import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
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
  /** Folding shut after being put away: each sheet's progress at the start and now. */
  const closing = useRef<{ t: number; from: number[]; now: number[] } | null>(null)
  /** Fingers (or the mouse) down on the page right now. */
  const pointers = useRef(new Set<number>())
  const drag = useRef<{ id: number; clientX: number; x: number; perPx: number } | null>(null)
  const { camera, size: view } = useThree()
  if (import.meta.env.DEV || location.search.includes('debug')) {
    ;(window as unknown as Record<string, unknown>).__booklet = { anim, turned, store: bookletStore, zoom: zoomStore, pointers }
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

  // Put away, the booklet folds shut and is read from the cover next time.
  useEffect(() => {
    if (interactive) return
    const a = anim.current
    const from = Array.from({ length: sheetCount }, (_, k) => (a && a.sheet === k ? a.p : k < turned.current ? 1 : 0))
    anim.current = null
    pointers.current.clear()
    if (from.some((p) => p > 0)) closing.current = { t: 0, from, now: [...from] }
    turned.current = 0
    const s = bookletStore.get()
    if (s.turned || s.target) bookletStore.set({ turned: 0, target: 0 })
  }, [interactive, sheetCount])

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

    // Closing: the turned sheets swing back over together, the innermost
    // first so they land in order.
    const c = closing.current
    if (c) {
      c.t = Math.min(1, c.t + dt / 0.6)
      const last = c.from.reduce((m, p, k) => (p > 0 ? k : m), 0)
      c.from.forEach((p0, k) => {
        if (p0 <= 0) return
        const delay = ((last - k) / Math.max(1, last)) * 0.25
        const u = Math.min(1, Math.max(0, (c.t - delay) / (1 - 0.25)))
        const e = u * u * (3 - 2 * u)
        c.now[k] = p0 * (1 - e)
        curlSheet(sheets[k].geo, PAGE, { progress: c.now[k], grabV: 0.5, lead: 0, bend: 0.3 })
      })
      if (c.t >= 1) {
        c.from.forEach((p0, k) => p0 > 0 && flattenSheet(sheets[k].geo, PAGE, false))
        closing.current = null
      }
    }

    // Queue the next button/keyboard turn once the previous one has settled.
    if (!closing.current && !anim.current && store.target !== turned.current) {
      anim.current = startTurn(store.target > turned.current)
    }

    const a = anim.current
    if (a && !a.dragging) {
      // Critically damped spring toward the target side, solved exactly so
      // it behaves the same at any frame rate.
      // Jumping several pages riffles through them faster.
      const ahead = Math.abs(store.target - turned.current)
      const w = 11 * Math.min(2.6, 1 + 0.4 * Math.max(0, ahead - 1))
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
      const prog = (k: number) => (closing.current ? closing.current.now[k] : cur && cur.sheet === k ? cur.p : k < turned.current ? 1 : 0)
      // Only the pages that can be seen are drawn: the one turning, the top
      // page of each pile, and the bottom one where the pile is thick enough
      // to show an edge. Pages buried under others are skipped, so they can
      // never flicker through the page on top.
      let rTop = n, rBot = -1, lTop = -1, lBot = n
      for (let k = 0; k < n; k++) {
        const p = prog(k)
        if (p <= 0) {
          rTop = Math.min(rTop, k)
          rBot = Math.max(rBot, k)
        } else if (p >= 1) {
          lTop = Math.max(lTop, k)
          lBot = Math.min(lBot, k)
        }
      }
      g.children.forEach((child, k) => {
        if (k >= n) return
        const p = prog(k)
        child.visible =
          (p > 0 && p < 1) || k === rTop || k === lTop || (k === rBot && rBot - rTop >= 4) || (k === lBot && lTop - lBot >= 4)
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

  /** A second finger landed: this is a pinch, so the page lies back down. */
  const cancelDrag = () => {
    const a = anim.current
    if (!a || !a.dragging) return
    a.dragging = false
    a.moved = false
    a.vel = 0
    a.target = a.startP === 0 ? 0 : 1
  }

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive || closing.current) return
    pointers.current.add(e.pointerId)
    if (pointers.current.size > 1) return cancelDrag()
    // Zoomed in, a drag moves the view instead (see ReaderGestures).
    if (zoomStore.zoomed()) return
    e.stopPropagation()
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
    // Follow the finger in screen space from here on (see the window
    // listeners), however far it strays from the page.
    const o = inner.current!.localToWorld(new THREE.Vector3(0, 0, 0)).project(camera)
    const r = inner.current!.localToWorld(new THREE.Vector3(PAGE, 0, 0)).project(camera)
    drag.current = { id: e.pointerId, clientX: e.clientX, x, perPx: PAGE / Math.max(1, (Math.abs(r.x - o.x) / 2) * view.width) }
    a.startX = a.lastX = x
    a.downT = a.lastT = performance.now()
    anim.current = a
  }

  const onMove = (e: PointerEvent) => {
    const a = anim.current
    const d = drag.current
    if (!a || !a.dragging || !d || e.pointerId !== d.id) return
    // A second finger means a pinch: let the page fall back.
    if (zoomStore.get().live || pointers.current.size > 1) return cancelDrag()
    const x = d.x + (e.clientX - d.clientX) * d.perPx
    // The page only lifts once the finger has clearly set off, so the
    // first finger of a pinch does not tug at it.
    if (!a.moved) {
      if (Math.abs(x - a.startX) < PAGE * 0.04) return
      a.moved = true
      a.startX = x
    }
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
    const end = (e: PointerEvent) => {
      onUpRef.current()
      pointers.current.delete(e.pointerId)
    }
    const move = (e: PointerEvent) => onMoveRef.current(e)
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
  }, [])

  const onUp = () => {
    const a = anim.current
    if (!a || !a.dragging) return
    // Lifting one finger of two is not a tap.
    if (pointers.current.size > 1) return cancelDrag()
    a.dragging = false
    if (!a.moved) {
      // Pressed and held without moving: not a tap, the page settles back.
      if (performance.now() - a.downT > 350) {
        a.target = a.startP === 0 ? 0 : 1
        return
      }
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
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove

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
        >
          <planeGeometry args={[PAGE * 2.6, PAGE * 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}
