import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three/webgpu'
import { formatStore } from '../app/format'
import { viewStore } from '../app/view'
import { bookletStore } from '../booklet/bookletStore'
import { jcardStore } from '../booklet/jcardStore'
import { DOUBLE_TAP_ZOOM, MAX_ZOOM, zoomStore } from '../booklet/zoomStore'
import { frameFor } from '../formats/layout'
import { targetFrame, viewFor } from './CameraRig'

// Zooming while reading, the way photos zoom on a phone: pinch, double-tap,
// drag to look around once zoomed, double-tap again to step back. On a
// computer, scroll or pinch the trackpad over the page, or press + and −.

export function ReaderGestures() {
  const { gl, camera, size } = useThree()

  useEffect(() => {
    const el = gl.domElement
    const reading = () => viewStore.get() === 'booklet'
    const fov = () => (camera as THREE.PerspectiveCamera).fov

    /** World point (on the reading plane) under a screen position, for the view being aimed at. */
    const worldAt = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect()
      const f = targetFrame()
      const v = viewFor(f, 'booklet', rect.width, rect.height, fov())
      const sx = (clientX - rect.left) / rect.width - 0.5
      const sy = (clientY - rect.top) / rect.height - 0.5
      return { x: v.target.x + sx * v.visibleW, y: v.target.y - sy * v.visibleH, perPx: v.visibleW / rect.width }
    }

    /** Keep the view over the page: no drifting off into the room. */
    const clamp = (scale: number, x: number, y: number) => {
      const base = frameFor(formatStore.get(), 'booklet')
      const mx = (base.w - base.w / scale) / 2
      const my = (base.h - base.h / scale) / 2
      return { scale, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
    }

    /** Zoom by k, keeping the point under (clientX, clientY) where it is. */
    const zoomAt = (k: number, clientX: number, clientY: number, live: boolean) => {
      const z = zoomStore.get()
      const scale = Math.max(1, Math.min(MAX_ZOOM, z.scale * k))
      const real = scale / z.scale
      if (real === 1 && !live) return
      const p = worldAt(clientX, clientY)
      const c = targetFrame().centre
      // The view centre moves toward the point by (1 − 1/k) of the way.
      const x = z.x + (p.x - c.x) * (1 - 1 / real)
      const y = z.y + (p.y - c.y) * (1 - 1 / real)
      zoomStore.set({ ...clamp(scale, scale === 1 ? 0 : x, scale === 1 ? 0 : y), live })
    }

    const pointers = new Map<number, { x: number; y: number }>()
    let pinch: { dist: number; midX: number; midY: number } | null = null
    let pan: { x: number; y: number; moved: boolean } | null = null
    let down: { x: number; y: number; t: number } | null = null
    let lastTap: { x: number; y: number; t: number } | null = null

    const onDown = (e: PointerEvent) => {
      if (!reading()) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 1) {
        down = { x: e.clientX, y: e.clientY, t: e.timeStamp }
        if (zoomStore.zoomed()) pan = { x: e.clientX, y: e.clientY, moved: false }
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 }
        pan = null
        down = null
        zoomStore.cancelTap()
        zoomStore.set({ live: true })
      }
    }

    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
        const midX = (a.x + b.x) / 2
        const midY = (a.y + b.y) / 2
        zoomAt(dist / pinch.dist, midX, midY, true)
        // Two fingers moving together also slide the page.
        const z = zoomStore.get()
        const per = worldAt(midX, midY).perPx
        zoomStore.set({ ...clamp(z.scale, z.x - (midX - pinch.midX) * per, z.y + (midY - pinch.midY) * per), live: true })
        pinch = { dist, midX, midY }
        return
      }
      if (pan) {
        const dx = e.clientX - pan.x
        const dy = e.clientY - pan.y
        if (!pan.moved && Math.hypot(dx, dy) < 4) return
        pan.moved = true
        const z = zoomStore.get()
        const per = worldAt(e.clientX, e.clientY).perPx
        zoomStore.set({ ...clamp(z.scale, z.x - dx * per, z.y + dy * per), live: true })
        pan.x = e.clientX
        pan.y = e.clientY
      }
    }

    const onUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      if (pinch && pointers.size < 2) {
        pinch = null
        // Snap back to no zoom if pinched nearly closed.
        if (zoomStore.get().scale < 1.08) zoomStore.set({ scale: 1, x: 0, y: 0 })
        zoomStore.set({ live: false })
        down = null
        lastTap = null
        // The finger still down carries on moving the view.
        const rest = [...pointers.values()][0]
        if (rest && zoomStore.zoomed()) pan = { x: rest.x, y: rest.y, moved: true }
        return
      }
      if (pan) {
        pan = null
        zoomStore.set({ live: false })
      }
      // Double tap: zoom in where tapped, or back out.
      const d = down
      down = null
      if (!d || !reading()) return
      // The input's own time, so a busy frame cannot split a double tap.
      const now = e.timeStamp
      if (now - d.t > 300 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return
      if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
        lastTap = null
        zoomStore.cancelTap()
        zoomStore.markDoubleTap()
        if (zoomStore.zoomed()) zoomStore.set({ scale: 1, x: 0, y: 0, live: false })
        else zoomAt(DOUBLE_TAP_ZOOM, e.clientX, e.clientY, false)
        return
      }
      lastTap = { x: e.clientX, y: e.clientY, t: now }
    }

    // Scroll wheel, or a trackpad pinch (which arrives as a ctrl+wheel).
    const onWheel = (e: WheelEvent) => {
      if (!reading()) return
      e.preventDefault()
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025))
      zoomAt(k, e.clientX, e.clientY, false)
    }

    const onKey = (e: KeyboardEvent) => {
      if (!reading() || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      if (e.key === '+' || e.key === '=') zoomAt(1.4, cx, cy, false)
      else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.4, cx, cy, false)
      else if (e.key === '0') zoomStore.reset()
    }

    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    el.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('keydown', onKey)

    // A new page, panel, format or view starts unzoomed.
    let last = { turned: bookletStore.get().target, panel: jcardStore.get().panel }
    const offs = [
      viewStore.subscribe(() => zoomStore.reset()),
      formatStore.subscribe(() => zoomStore.reset()),
      bookletStore.subscribe(() => {
        const t = bookletStore.get().target
        if (t !== last.turned) zoomStore.reset()
        last = { ...last, turned: t }
      }),
      jcardStore.subscribe(() => {
        const p = jcardStore.get().panel
        if (p !== last.panel) zoomStore.reset()
        last = { ...last, panel: p }
      }),
    ]

    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('wheel', onWheel)
      window.removeEventListener('keydown', onKey)
      offs.forEach((o) => o())
    }
  }, [gl, camera, size])

  return null
}
