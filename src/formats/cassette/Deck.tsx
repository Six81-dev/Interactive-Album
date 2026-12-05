import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { forwardRef, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { viewStore } from '../../app/view'
import { useEngine } from '../../audio/useEngine'
import type { Album } from '../../content/album'
import { ease } from '../../scene/pose'
import { play } from '../../audio/foley'
import { roundedSlab } from '../cd/JewelCase'
import { Counter, DECK, makeFaceplate, makeKeyLegend, makeMeterFace } from './textures'

// A mid-80s front-loading cassette deck: brushed faceplate, smoked door, piano
// keys, a mechanical counter and two backlit VU meters that read the music.

export const DOOR = { x: -0.55, y: 0.08, w: 1.1, h: 0.66 }
const KEY_Y = -0.43

/** Tape transport state shared with the edition (it spins the reels). */
export interface Transport {
  /** −1 rewinding, 0 normal, 1 fast-forwarding. */
  wind: -1 | 0 | 1
}

interface DeckProps {
  album: Album
  castShadow: boolean
  transport: React.RefObject<Transport>
}

type KeyId = 'eject' | 'rew' | 'play' | 'ff' | 'stop' | 'pause'
const KEYS: { id: KeyId; symbol: string; label: string }[] = [
  { id: 'eject', symbol: '⏏', label: 'EJECT' },
  { id: 'rew', symbol: '◀◀', label: 'REW' },
  { id: 'play', symbol: '▶', label: 'PLAY' },
  { id: 'ff', symbol: '▶▶', label: 'FF' },
  { id: 'stop', symbol: '■', label: 'STOP' },
  { id: 'pause', symbol: '❙❙', label: 'PAUSE' },
]

export const Deck = forwardRef<THREE.Object3D, DeckProps>(function Deck({ album, castShadow, transport }, cassetteAnchor) {
  const engine = useEngine()
  const keys = useRef<(THREE.Mesh | null)[]>([])
  const needles = useRef<(THREE.Group | null)[]>([])
  const press = useRef<Record<string, number>>({})
  const hold = useRef<{ dir: -1 | 1; t: number } | null>(null)
  const vu = useRef([0, 0])
  const counter = useMemo(() => new Counter(), [])
  useEffect(() => () => counter.texture.dispose(), [counter])

  const geo = useMemo(
    () => ({
      body: roundedSlab(DECK.w, DECK.h, 0.5, 0.04, 0.015),
      face: new THREE.PlaneGeometry(DECK.w - 0.02, DECK.h - 0.02),
      well: new THREE.PlaneGeometry(DOOR.w, DOOR.h),
      door: roundedSlab(DOOR.w + 0.04, DOOR.h + 0.04, 0.03, 0.02, 0.008),
      key: new THREE.BoxGeometry(0.16, 0.12, 0.06),
      meter: new THREE.PlaneGeometry(0.42, 0.26),
      bezel: new THREE.PlaneGeometry(0.46, 0.3),
      needle: new THREE.PlaneGeometry(0.006, 0.24).translate(0, 0.12, 0),
      counter: new THREE.PlaneGeometry(0.26, 0.1),
      knob: new THREE.CylinderGeometry(0.07, 0.075, 0.06, 40).rotateX(Math.PI / 2),
      led: new THREE.SphereGeometry(0.018, 16, 12),
    }),
    [],
  )
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: '#141417', roughness: 0.5, metalness: 0.4 }),
      face: new THREE.MeshPhysicalMaterial({ map: makeFaceplate(album), metalness: 0.75, roughness: 0.38 }),
      well: new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 0.7 }),
      door: new THREE.MeshPhysicalMaterial({
        color: '#5a5a66',
        transparent: true,
        opacity: 0.28,
        roughness: 0.04,
        clearcoat: 1,
        depthWrite: false,
      }),
      meterL: new THREE.MeshBasicMaterial({ map: makeMeterFace('L') }),
      meterR: new THREE.MeshBasicMaterial({ map: makeMeterFace('R') }),
      bezel: new THREE.MeshStandardMaterial({ color: '#0d0d10', roughness: 0.4 }),
      needle: new THREE.MeshBasicMaterial({ color: '#1a1410' }),
      counter: new THREE.MeshBasicMaterial({ map: counter.texture }),
      knob: new THREE.MeshStandardMaterial({ color: '#d6d8de', metalness: 1, roughness: 0.25 }),
      led: new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff2a2a', emissiveIntensity: 2 }),
      keys: KEYS.map((k) => new THREE.MeshStandardMaterial({ map: makeKeyLegend(k.symbol, k.label, k.id === 'stop'), roughness: 0.45 })),
      keySide: new THREE.MeshStandardMaterial({ color: '#1c1c21', roughness: 0.45 }),
    }),
    [album, counter],
  )
  useEffect(
    () => () => {
      const all = [...Object.values(mats).filter((m) => !Array.isArray(m)), ...mats.keys] as THREE.MeshStandardMaterial[]
      all.forEach((m) => {
        if (m.map !== counter.texture) m.map?.dispose()
        m.dispose()
      })
    },
    [mats, counter],
  )

  const act = (id: KeyId) => {
    switch (id) {
      case 'eject':
        engine.pause()
        viewStore.set('open')
        break
      case 'play':
        engine.play()
        break
      case 'stop':
        engine.pause()
        break
      case 'pause':
        engine.toggle()
        break
      case 'ff':
        engine.next()
        break
      case 'rew':
        engine.previous()
        break
    }
  }

  // Tap FF/REW to skip a song; hold to wind through it (cue and review).
  const onKeyDown = (id: KeyId) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    press.current[id] = 1
    play('clunk')
    if (id !== 'ff' && id !== 'rew') {
      act(id)
      return
    }
    hold.current = { dir: id === 'ff' ? 1 : -1, t: performance.now() }
    const up = () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      const h = hold.current
      hold.current = null
      transport.current!.wind = 0
      if (h && performance.now() - h.t < 300) act(id)
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const s = engine.getSnapshot()

    // Winding.
    const h = hold.current
    if (h && performance.now() - h.t > 300) {
      transport.current!.wind = h.dir
      const d = engine.deck.duration || 0
      const t = engine.time() + h.dir * dt * 12
      if (t >= d - 0.5 && h.dir > 0) {
        engine.next()
      } else if (t <= 0 && h.dir < 0) {
        engine.seek(0)
      } else engine.seek(Math.max(0, t))
    }

    // Keys: PLAY latches down while playing, the rest spring back.
    KEYS.forEach((k, i) => {
      const m = keys.current[i]
      if (!m) return
      const held = (k.id === 'play' && s.playing) || (h && ((k.id === 'ff' && h.dir > 0) || (k.id === 'rew' && h.dir < 0)))
      const p = (press.current[k.id] = ease(press.current[k.id] ?? 0, held ? 1 : 0, dt, 14))
      m.position.z = 0.03 - p * 0.022
    })

    // Meters: quick attack, slow fall, like real needle ballistics.
    const lv = engine.readLevels()
    const targets = [lv.overall * 1.25 + lv.bass * 0.35, lv.overall * 1.25 + lv.treble * 0.5]
    targets.forEach((tv, i) => {
      vu.current[i] = ease(vu.current[i], Math.min(1.05, tv), dt, tv > vu.current[i] ? 18 : 4)
      const n = needles.current[i]
      if (n) n.rotation.z = 0.75 - vu.current[i] * 1.5
    })

    // Counter: about one count per reel turn.
    const sideT = engine.sideOffset(s.track) + engine.time()
    counter.draw(sideT * 1.1)
  })

  const shadow = castShadow
  return (
    <group>
      <mesh geometry={geo.body} material={mats.body} position={[0, 0, -0.25]} castShadow={shadow} receiveShadow={shadow} />
      <mesh geometry={geo.face} material={mats.face} position={[0, 0, 0.001]} receiveShadow={shadow} />

      {/* Cassette well and its smoked door; the cassette sits between. */}
      <mesh geometry={geo.well} material={mats.well} position={[DOOR.x, DOOR.y, 0.003]} />
      <object3D ref={cassetteAnchor} position={[DOOR.x, DOOR.y, 0.075]} />
      <mesh geometry={geo.door} material={mats.door} position={[DOOR.x, DOOR.y, 0.17]} />

      {/* Piano keys. */}
      {KEYS.map((k, i) => (
        <mesh
          key={k.id}
          ref={(m) => {
            keys.current[i] = m
          }}
          geometry={geo.key}
          material={[mats.keySide, mats.keySide, mats.keySide, mats.keySide, mats.keys[i], mats.keySide]}
          position={[-1.0 + i * 0.18, KEY_Y, 0.03]}
          castShadow={shadow}
          onPointerDown={onKeyDown(k.id)}
        />
      ))}

      {/* VU meters. */}
      {[0.38, 0.84].map((x, i) => (
        <group key={i} position={[x, 0.2, 0.004]}>
          <mesh geometry={geo.bezel} material={mats.bezel} />
          <mesh geometry={geo.meter} material={i ? mats.meterR : mats.meterL} position={[0, 0, 0.002]} />
          <group
            ref={(g) => {
              needles.current[i] = g
            }}
            position={[0, -0.125, 0.004]}
            rotation={[0, 0, 0.75]}
          >
            <mesh geometry={geo.needle} material={mats.needle} />
          </group>
        </group>
      ))}

      <mesh geometry={geo.counter} material={mats.counter} position={[0.28, -0.32, 0.004]} />
      <mesh geometry={geo.knob} material={mats.knob} position={[0.64, -0.33, 0.03]} castShadow={shadow} />
      <mesh geometry={geo.knob} material={mats.knob} position={[0.84, -0.33, 0.03]} castShadow={shadow} />
      <mesh geometry={geo.led} material={mats.led} position={[0.97, -0.42, 0.01]} />
    </group>
  )
})
