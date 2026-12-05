import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three/webgpu'
import { formatStore, useFormat, type Format } from '../app/format'
import { viewStore } from '../app/view'
import { FONTS } from '../booklet/fonts'
import { drawPage } from '../booklet/pages'
import type { Album } from '../content/album'
import { drawPanel, PANEL } from '../formats/cassette/textures'
import { makeWalnut } from '../formats/vinyl/textures'
import { SHELF_PLANK, SHELF_Y, SLOTS } from '../formats/layout'
import { ease } from './pose'
import type { QualitySettings } from './quality'

// The record shelf: all three editions standing side by side at their real
// sizes. The one in use is the live edition itself (it flies up here and back
// down); the others are lightweight stand-ins until chosen.

const ORDER: Format[] = ['vinyl', 'cd', 'cassette']
const NAMES: Record<Format, [string, string]> = {
  vinyl: ['Vinyl LP', '1970s · gatefold & turntable'],
  cd: ['Compact Disc', '1990s · jewel case & Discman'],
  cassette: ['Cassette', '1980s · J-card & tape deck'],
}
const SIZE: Record<Format, [number, number, number]> = {
  vinyl: [3.14, 3.14, 0.05],
  cd: [1.42, 1.25, 0.1],
  cassette: [0.7, 1.09, 0.155],
}

function useCover(album: Album, format: Format, res: number) {
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(null)
  useEffect(() => {
    let live = true
    const c = document.createElement('canvas')
    const done = () => {
      if (!live) return
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      setTex(t)
    }
    if (format === 'cassette') {
      c.width = res / 2
      c.height = Math.round((res / 2) * (PANEL.h / PANEL.w))
      drawPanel(c, [{ kind: 'cover' }], album).then(done)
    } else {
      c.width = c.height = res
      drawPage(c.getContext('2d')!, { kind: 'cover' }, { album, style: format }).then(done)
    }
    return () => {
      live = false
    }
  }, [album, format, res])
  useEffect(() => () => tex?.dispose(), [tex])
  return tex
}

function plaque(title: string, sub: string) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = '#c9a55a'
  g.fillRect(0, 0, 768, 160)
  const sheen = g.createLinearGradient(0, 0, 0, 160)
  sheen.addColorStop(0, 'rgba(255,255,255,0.35)')
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
  sheen.addColorStop(1, 'rgba(0,0,0,0.25)')
  g.fillStyle = sheen
  g.fillRect(0, 0, 768, 160)
  g.fillStyle = '#2b1e10'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `700 58px ${FONTS.display}`
  g.fillText(title.toUpperCase(), 384, 62)
  g.font = `italic 34px ${FONTS.body}`
  g.fillText(sub, 384, 122)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function Shelf({ album, quality }: { album: Album; quality: QualitySettings }) {
  const current = useFormat()
  const root = useRef<THREE.Group>(null)
  const res = quality.tier === 'low' ? 512 : 1024

  const walnut = useMemo(() => {
    const t = makeWalnut(1024)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1, 0.25)
    return t
  }, [])
  const mats = useMemo(
    () => ({
      plank: new THREE.MeshPhysicalMaterial({ map: walnut, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
      wall: new THREE.MeshStandardMaterial({ color: '#1b1511', roughness: 0.95 }),
      plaques: ORDER.map((f) => new THREE.MeshStandardMaterial({ map: plaque(...NAMES[f]), metalness: 0.6, roughness: 0.35 })),
    }),
    [walnut],
  )
  useEffect(
    () => () => {
      walnut.dispose()
      mats.plank.dispose()
      mats.wall.dispose()
      mats.plaques.forEach((m) => {
        m.map?.dispose()
        m.dispose()
      })
    },
    [walnut, mats],
  )

  // Only draw the shelf while it is (nearly) in view.
  useFrame((state) => {
    if (root.current) root.current.visible = state.camera.position.y > SHELF_Y - 3.5
  })

  return (
    <group ref={root}>
      <mesh position={[0, SHELF_PLANK - 0.07, 0]} material={mats.plank} castShadow={quality.shadows} receiveShadow={quality.shadows}>
        <boxGeometry args={[7.6, 0.14, 1.1]} />
      </mesh>
      <mesh position={[0, SHELF_Y + 0.3, -0.75]} material={mats.wall} receiveShadow={quality.shadows}>
        <planeGeometry args={[14, 8]} />
      </mesh>
      {ORDER.map((f, i) => (
        <group key={f}>
          <mesh position={[SLOTS[f].x, SHELF_PLANK - 0.07, 0.552]} material={mats.plaques[i]}>
            <planeGeometry args={[Math.min(1.5, SIZE[f][0] + 0.5), Math.min(1.5, SIZE[f][0] + 0.5) * (160 / 768)]} />
          </mesh>
          <StandIn album={album} format={f} res={res} hidden={f === current} shadows={quality.shadows} />
        </group>
      ))}
    </group>
  )
}

function StandIn({ album, format, res, hidden, shadows }: { album: Album; format: Format; res: number; hidden: boolean; shadows: boolean }) {
  const cover = useCover(album, format, res)
  const group = useRef<THREE.Group>(null)
  const hover = useRef(false)
  const lift = useRef(0)
  const [w, h, d] = SIZE[format]

  const mats = useMemo(() => {
    const body =
      format === 'vinyl'
        ? new THREE.MeshPhysicalMaterial({ color: '#d8ccb0', roughness: 0.8 })
        : new THREE.MeshPhysicalMaterial({ color: '#16151a', roughness: 0.25, clearcoat: 0.8 })
    const face = new THREE.MeshPhysicalMaterial({ map: cover, roughness: format === 'vinyl' ? 0.78 : 0.3, clearcoat: format === 'vinyl' ? 0 : 1 })
    return { body, face }
  }, [cover, format])
  useEffect(
    () => () => {
      mats.body.dispose()
      mats.face.dispose()
    },
    [mats],
  )

  // Leans forward a touch when pointed at, as if tipped off the shelf.
  useFrame((_, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.1)
    lift.current = ease(lift.current, hover.current && !hidden ? 1 : 0, dt, 8)
    g.position.set(SLOTS[format].x, SLOTS[format].y, 0.12 * lift.current)
    g.rotation.x = -0.12 * lift.current
  })

  // Face size: LP sleeve is all cover; the CD shows its booklet; the cassette its card.
  const face: [number, number, number] = format === 'vinyl' ? [w, h, 0] : format === 'cd' ? [1.2, 1.2, 0.05] : [PANEL.w, PANEL.h, 0]

  return (
    <group ref={group}>
      <group visible={!hidden}>
        <mesh material={mats.body} castShadow={shadows} receiveShadow={shadows}>
          <boxGeometry args={[w, h, d]} />
        </mesh>
        {cover && (
          <mesh material={mats.face} position={[face[2], 0, d / 2 + 0.002]}>
            <planeGeometry args={[face[0], face[1]]} />
          </mesh>
        )}
      </group>
      {/* Hit box in front, so the live edition can be picked here too. */}
      <mesh
        position={[0, 0, 0.6]}
        onPointerOver={() => (hover.current = true)}
        onPointerOut={() => (hover.current = false)}
        onClick={(e) => {
          if (viewStore.get() !== 'shelf') return
          e.stopPropagation()
          formatStore.set(format)
          viewStore.set('case')
        }}
      >
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  )
}
