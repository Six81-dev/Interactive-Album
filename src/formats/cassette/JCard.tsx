import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { jcardStore } from '../../booklet/jcardStore'
import { zoomStore } from '../../booklet/zoomStore'
import { bookletPages } from '../../booklet/pages'
import type { Album } from '../../content/album'
import { lyricsStore } from '../../content/lyricsStore'
import { ease } from '../../scene/pose'
import { printMaterial } from '../../booklet/print'
import type { QualitySettings } from '../../scene/quality'
import { drawPanel, jcardPanels, makeCardBack, PANEL } from './textures'

// The fold-out J-card: an accordion of panels. Folded, it is just the front
// cover; in reading mode it unfolds one panel at a time, each hinged to the
// last, zig-zagging like the real thing.

const LOW = 192

interface JCardProps {
  album: Album
  quality: QualitySettings
  interactive: boolean
}

export function JCard({ album, quality, interactive }: JCardProps) {
  const panels = useMemo(() => jcardPanels(bookletPages(album)), [album])
  const hiW = quality.tier === 'ultra' || quality.tier === 'high' ? 1024 : 640
  const back = useMemo(() => makeCardBack(), [])

  // One canvas per panel: small until it is near the one being read.
  const prints = useMemo(
    () =>
      panels.map((specs, i) => {
        const c = document.createElement('canvas')
        c.width = LOW
        c.height = Math.round((LOW * PANEL.h) / PANEL.w)
        const t = new THREE.CanvasTexture(c)
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 8
        const p = { canvas: c, texture: t, res: LOW, line: -1, specs, busy: Promise.resolve() }
        p.busy = drawPanel(c, specs, album).then(() => {
          t.needsUpdate = true
        })
        return { ...p, index: i }
      }),
    [panels, album],
  )

  const reprint = (i: number, res: number, line: number) => {
    const p = prints[i]
    if (!p || (p.res === res && p.line === line)) return
    p.res = res
    p.line = line
    p.busy = p.busy.then(async () => {
      const c = document.createElement('canvas')
      c.width = res
      c.height = Math.round((res * PANEL.h) / PANEL.w)
      await drawPanel(c, p.specs, album, line)
      if (p.res !== res || p.line !== line) return
      // Swap in a new texture so the size change takes effect.
      const old = p.texture
      p.canvas = c
      p.texture = new THREE.CanvasTexture(c)
      p.texture.colorSpace = THREE.SRGBColorSpace
      p.texture.anisotropy = 8
      mats[i].front.map = p.texture
      mats[i].front.needsUpdate = true
      old.dispose()
    })
  }

  const geo = useMemo(() => new THREE.PlaneGeometry(PANEL.w, PANEL.h).translate(PANEL.w / 2, 0, 0), [])
  const mats = useMemo(
    () =>
      prints.map((p) => ({
        front: printMaterial(p.texture, 'satin'),
        back: new THREE.MeshStandardMaterial({ map: back, roughness: 0.85, side: THREE.BackSide }),
      })),
    [prints, back],
  )
  useEffect(
    () => () => {
      mats.forEach((m) => {
        m.front.dispose()
        m.back.dispose()
      })
      prints.forEach((p) => p.texture.dispose())
      geo.dispose()
      back.dispose()
    },
    [mats, prints, geo, back],
  )

  // Hi-res near the panel being read; light the line being sung.
  useEffect(() => {
    jcardStore.set({ panels: panels.length, panel: Math.min(jcardStore.get().panel, panels.length - 1) })
    const update = () => {
      const { panel } = jcardStore.get()
      const { track, line } = lyricsStore.get()
      const close = zoomStore.zoomed()
      prints.forEach((p, i) => {
        const near = interactive && Math.abs(i - panel) <= 1
        const lit = p.specs.some((s) => s.kind === 'trackLyrics' && s.track.number === track) ? line : -1
        // Zoomed in, the panel being read prints at twice the detail.
        const res = near ? (close && i === panel ? hiW * 2 : hiW) : LOW
        reprint(i, res, near ? lit : -1)
      })
    }
    update()
    const a = jcardStore.subscribe(update)
    const b = lyricsStore.subscribe(update)
    let zoomed = zoomStore.zoomed()
    const c = zoomStore.subscribe(() => {
      if (zoomStore.zoomed() === zoomed) return
      zoomed = zoomStore.zoomed()
      update()
    })
    return () => {
      a()
      b()
      c()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prints, panels.length, interactive, hiW])

  // Fold state: `open` panels lie flat; the rest stay folded behind.
  const hinges = useRef<(THREE.Group | null)[]>([])
  const unfold = useRef(0)
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const target = interactive ? Math.min(panels.length - 1, jcardStore.get().panel + 1) : 0
    unfold.current = ease(unfold.current, target, dt, 4)
    hinges.current.forEach((h, k) => {
      if (!h || k === 0) return
      const f = Math.min(1, Math.max(0, unfold.current - (k - 1)))
      // Alternate fold direction so the card zig-zags.
      const folded = (k % 2 ? 1 : -1) * Math.PI * 0.985
      h.rotation.y = folded * (1 - f * f * (3 - 2 * f))
      // Panels still folded flat behind the last one would lie almost on top
      // of it and flicker through, so they appear only once they start to open.
      h.visible = unfold.current > k - 1 + 0.002
    })
  })

  // Put away, the card folds up and is read from the front next time.
  useEffect(() => {
    if (!interactive && jcardStore.get().panel !== 0) jcardStore.set({ panel: 0 })
  }, [interactive])

  // Swipe or tap to unfold and fold.
  const gesture = useRef<{ x: number; t: number; id: number } | null>(null)
  const pointers = useRef(new Set<number>())
  // Releases are caught on the window so a swipe ending off the card counts.
  useEffect(() => {
    const end = (e: PointerEvent) => {
      onUpRef.current(e)
      pointers.current.delete(e.pointerId)
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    return () => {
      removeEventListener('pointerup', end)
      removeEventListener('pointercancel', end)
    }
  }, [])
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return
    pointers.current.add(e.pointerId)
    // Two fingers make a pinch, not a swipe.
    if (pointers.current.size > 1) {
      gesture.current = null
      return
    }
    // Zoomed in, a drag moves the view instead (see ReaderGestures).
    if (zoomStore.zoomed()) return
    e.stopPropagation()
    gesture.current = { x: e.clientX, t: performance.now(), id: e.pointerId }
  }
  const onUp = (e: PointerEvent) => {
    const g = gesture.current
    if (!g || e.pointerId !== g.id) return
    gesture.current = null
    if (!interactive || zoomStore.get().live || pointers.current.size > 1) return
    const dx = e.clientX - g.x
    if (Math.abs(dx) > 30) return dx < 0 ? jcardStore.next() : jcardStore.prev()
    // Pressed and held without moving is not a tap.
    if (performance.now() - g.t > 350) return
    // A tap: right of centre goes on, left goes back (unless it is the first
    // half of a double tap, which zooms).
    const forward = e.clientX > innerWidth / 2
    zoomStore.deferTap(() => (forward ? jcardStore.next() : jcardStore.prev()))
  }
  const onUpRef = useRef(onUp)
  onUpRef.current = onUp

  // Nested hinge chain: each panel hangs off the previous panel's right edge.
  const chain = (k: number): React.ReactNode =>
    k >= panels.length ? null : (
      <group
        ref={(g) => {
          hinges.current[k] = g
        }}
        position={[k === 0 ? 0 : PANEL.w, 0, 0]}
      >
        <mesh geometry={geo} material={mats[k].front} castShadow={quality.shadows} receiveShadow={quality.shadows} />
        <mesh geometry={geo} material={mats[k].back} />
        {chain(k + 1)}
      </group>
    )

  return (
    <group position={[-PANEL.w / 2, 0, 0]}>
      {chain(0)}
      {interactive && (
        <mesh position={[PANEL.w * 1.5, 0, 0.3]} onPointerDown={onDown}>
          <planeGeometry args={[PANEL.w * 40, PANEL.h * 6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}
