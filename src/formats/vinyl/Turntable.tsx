import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { forwardRef, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import { useEngine } from '../../audio/useEngine'
import type { Album } from '../../content/album'
import { ease } from '../../scene/pose'
import { play } from '../../audio/foley'
import { roundedSlab } from '../cd/JewelCase'
import { makeBadge, makeStrobe, makeWalnut, progressAt, radiusAt, REC, sideLayout } from './textures'

// A 1970s direct-drive turntable: walnut plinth, brushed top plate, strobed
// platter and an S-less straight tonearm you can pick up and drop anywhere on
// the record to move through the side, as on the real thing.

const PLINTH = { w: 4.7, h: 3.8, d: 0.42 }
/** Platter centre on the top plate. */
export const PLATTER = new THREE.Vector3(-0.5, 0, 0)
const PLATTER_TOP = 0.1
const MAT = 0.008
/** Height of the record's centre (resting on the mat). */
export const RECORD_Z = PLATTER_TOP + MAT + REC.thickness / 2
const RECORD_TOP = RECORD_Z + REC.thickness / 2

const PIVOT = new THREE.Vector3(PLATTER.x + 1.55, 1.3, 0)
const ARM_L = 2.1
const ARM_Z = 0.25
const D = Math.hypot(PIVOT.x - PLATTER.x, PIVOT.y - PLATTER.y)
const TO_CENTRE = Math.atan2(PLATTER.y - PIVOT.y, PLATTER.x - PIVOT.x)
const REST = -Math.PI / 2 + 0.02

/** Arm angle that puts the stylus at radius r from the spindle. */
function armAngle(r: number) {
  const c = (D * D + ARM_L * ARM_L - r * r) / (2 * D * ARM_L)
  return TO_CENTRE + Math.acos(Math.min(1, Math.max(-1, c)))
}

/** Signals from the edition about the record's whereabouts. */
export interface DeckStatus {
  /** Record is on the platter and settled (not mid-flight or mid-flip). */
  seated: boolean
}

interface TurntableProps {
  album: Album
  castShadow: boolean
  status: React.RefObject<DeckStatus>
  /** Spin of the platter (and the record on it), radians. */
  spin: React.RefObject<number>
}

const ray = new THREE.Raycaster()
const ndc = new THREE.Vector2()
const plane = new THREE.Plane()
const hit = new THREE.Vector3()
const normal = new THREE.Vector3()
const point = new THREE.Vector3()

export const Turntable = forwardRef<THREE.Object3D, TurntableProps>(function Turntable({ album, castShadow, status, spin }, recordAnchor) {
  const engine = useEngine()
  const { camera, gl } = useThree()
  const root = useRef<THREE.Group>(null)
  const platter = useRef<THREE.Group>(null)
  const arm = useRef<THREE.Group>(null)
  const lifter = useRef<THREE.Group>(null)
  const drag = useRef<{ r: number } | null>(null)
  const armState = useRef({ angle: REST, lift: 1 })

  const tex = useMemo(() => {
    const walnut = makeWalnut(1024)
    walnut.wrapS = walnut.wrapT = THREE.RepeatWrapping
    walnut.repeat.set(1 / PLINTH.w, 2 / PLINTH.h)
    walnut.offset.set(0.5, 0.5)
    return { walnut, strobe: makeStrobe(), badge: makeBadge(album) }
  }, [album])
  useEffect(() => () => Object.values(tex).forEach((t) => t.dispose()), [tex])

  const geo = useMemo(
    () => ({
      plinth: roundedSlab(PLINTH.w, PLINTH.h, PLINTH.d, 0.08, 0.03),
      plate: roundedSlab(PLINTH.w - 0.24, PLINTH.h - 0.24, 0.02, 0.05, 0.006),
      platterSide: new THREE.CylinderGeometry(1.52, 1.52, PLATTER_TOP, 160, 1, true).rotateX(Math.PI / 2),
      platterTop: new THREE.CircleGeometry(1.52, 160),
      mat: new THREE.CylinderGeometry(1.48, 1.48, MAT, 128).rotateX(Math.PI / 2),
      spindle: new THREE.CylinderGeometry(0.036, 0.036, 0.09, 24).rotateX(Math.PI / 2),
      bearing: new THREE.CylinderGeometry(0.17, 0.2, ARM_Z, 48).rotateX(Math.PI / 2),
      tube: new THREE.CylinderGeometry(0.022, 0.022, ARM_L - 0.3, 20).rotateZ(Math.PI / 2),
      weight: new THREE.CylinderGeometry(0.1, 0.1, 0.22, 36).rotateZ(Math.PI / 2),
      shell: new THREE.BoxGeometry(0.34, 0.13, 0.03),
      cart: new THREE.BoxGeometry(0.12, 0.08, 0.06),
      stylus: new THREE.ConeGeometry(0.008, 0.03, 8).rotateX(-Math.PI / 2),
      rest: new THREE.CylinderGeometry(0.03, 0.03, ARM_Z, 16).rotateX(Math.PI / 2),
      knob: new THREE.CylinderGeometry(0.16, 0.17, 0.08, 40).rotateX(Math.PI / 2),
      badge: new THREE.PlaneGeometry(0.9, 0.225),
      foot: new THREE.CylinderGeometry(0.22, 0.24, 0.12, 32).rotateX(Math.PI / 2),
    }),
    [],
  )
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const mats = useMemo(
    () => ({
      walnut: new THREE.MeshPhysicalMaterial({ map: tex.walnut, roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
      plate: new THREE.MeshPhysicalMaterial({ color: '#575a60', metalness: 1, roughness: 0.4, anisotropy: 0.7 }),
      platter: new THREE.MeshStandardMaterial({ map: tex.strobe, metalness: 0.9, roughness: 0.3 }),
      platterTop: new THREE.MeshStandardMaterial({ color: '#6a6d72', metalness: 0.9, roughness: 0.35 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#111112', roughness: 0.95 }),
      chrome: new THREE.MeshStandardMaterial({ color: '#e8eaee', metalness: 1, roughness: 0.14 }),
      black: new THREE.MeshStandardMaterial({ color: '#141416', metalness: 0.3, roughness: 0.5 }),
      badge: new THREE.MeshStandardMaterial({ map: tex.badge, roughness: 0.6 }),
      stylus: new THREE.MeshStandardMaterial({ color: '#d8b46a', metalness: 1, roughness: 0.3 }),
    }),
    [tex],
  )
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats])

  /** Where the stylus should be now: its radius, or null to rest. */
  const playRadius = () => {
    const s = engine.getSnapshot()
    if (s.awaitingFlip || !status.current?.seated) return null
    const t = engine.time()
    if (!s.playing && t < 0.05) return null
    const side = album.sides[engine.sideOf(s.track)]
    const { starts, safe, total } = sideLayout(side.map((n) => s.durations[n - 1] || 0))
    const i = side.indexOf(s.track)
    const len = s.durations[s.track - 1] || engine.deck.duration || safe[i]
    const p = starts[i] + (Math.min(t, len) / len) * (safe[i] / total)
    return radiusAt(p)
  }

  /** Drop the needle at radius r: find the song and the moment it marks. */
  const dropAt = (r: number) => {
    const s = engine.getSnapshot()
    if (r > REC.r + 0.05) {
      if (s.playing) engine.pause()
      return
    }
    const side = album.sides[engine.sideOf(s.track)]
    const { starts, safe, total } = sideLayout(side.map((n) => s.durations[n - 1] || 0))
    const p = Math.min(0.999, Math.max(0, progressAt(r)))
    let i = starts.length - 1
    while (i > 0 && starts[i] > p) i--
    const into = ((p - starts[i]) * total) / safe[i]
    // Landing in the gap just before a song starts it from the top.
    engine.selectAt(side[i], into < 1.2 ? 0 : into, true)
  }

  // Pick up the arm and follow the pointer across the record.
  const pointerRadius = (clientX: number, clientY: number) => {
    const g = root.current
    if (!g) return null
    const rect = gl.domElement.getBoundingClientRect()
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    g.updateWorldMatrix(true, false)
    normal.set(0, 0, 1).transformDirection(g.matrixWorld)
    point.set(0, 0, RECORD_TOP + 0.05).applyMatrix4(g.matrixWorld)
    plane.setFromNormalAndCoplanarPoint(normal, point)
    if (!ray.ray.intersectPlane(plane, hit)) return null
    g.worldToLocal(hit)
    return Math.hypot(hit.x - PLATTER.x, hit.y - PLATTER.y)
  }

  const onArmDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (!status.current?.seated) return
    const r = pointerRadius(e.clientX, e.clientY)
    if (r == null) return
    drag.current = { r }
    const move = (ev: PointerEvent) => {
      const rr = pointerRadius(ev.clientX, ev.clientY)
      if (rr != null && drag.current) drag.current.r = Math.min(rr, REC.r + 0.35)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (drag.current) dropAt(drag.current.r)
      drag.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const a = armState.current
    const d = drag.current
    const r = d ? d.r : playRadius()
    const target = r == null || r > REC.r + 0.1 ? REST : armAngle(Math.max(REC.inner - 0.02, Math.min(REC.r, r)))
    // Tracking a groove is a crawl; travelling is a swing.
    a.angle = Math.abs(target - a.angle) < 0.004 && !d ? target : ease(a.angle, target, dt, d ? 14 : 4.5)
    const down = !d && r != null && engine.getSnapshot().playing && Math.abs(target - a.angle) < 0.01
    const was = a.lift
    a.lift = ease(a.lift, down ? 0 : 1, dt, down ? 7 : 9)
    if (was > 0.08 && a.lift <= 0.08) play('needle')
    if (arm.current) arm.current.rotation.z = a.angle
    if (lifter.current) lifter.current.rotation.y = -0.055 * a.lift
    if (platter.current) platter.current.rotation.z = -(spin.current ?? 0)
  })

  const shadow = castShadow
  return (
    <group ref={root}>
      {/* Plinth: walnut box with a brushed plate on top. */}
      <mesh geometry={geo.plinth} material={mats.walnut} position={[0, 0, -PLINTH.d / 2]} castShadow={shadow} receiveShadow={shadow} />
      <mesh geometry={geo.plate} material={mats.plate} position={[0, 0, 0.0]} receiveShadow={shadow} />
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sy], i) => (
        <mesh key={i} geometry={geo.foot} material={mats.black} position={[sx * (PLINTH.w / 2 - 0.4), sy * (PLINTH.h / 2 - 0.4), -PLINTH.d - 0.04]} />
      ))}
      <mesh geometry={geo.badge} material={mats.badge} position={[1.5, -1.55, 0.012]} />

      {/* Platter, mat, spindle and the record anchor all turn together. */}
      <group position={PLATTER}>
        <group ref={platter}>
          <mesh geometry={geo.platterSide} material={mats.platter} position={[0, 0, PLATTER_TOP / 2]} castShadow={shadow} />
          <mesh geometry={geo.platterTop} material={mats.platterTop} position={[0, 0, PLATTER_TOP - 0.001]} />
          <mesh geometry={geo.mat} material={mats.rubber} position={[0, 0, PLATTER_TOP + MAT / 2]} receiveShadow={shadow} />
          <mesh geometry={geo.spindle} material={mats.chrome} position={[0, 0, PLATTER_TOP + 0.045]} />
        </group>
        <object3D ref={recordAnchor} position={[0, 0, RECORD_Z]} />
      </group>

      {/* Start / stop. */}
      <mesh
        geometry={geo.knob}
        material={mats.chrome}
        position={[-2.0, -1.5, 0.04]}
        onClick={(e) => {
          e.stopPropagation()
          engine.toggle()
        }}
      />

      {/* Tonearm. */}
      <mesh geometry={geo.bearing} material={mats.black} position={[PIVOT.x, PIVOT.y, ARM_Z / 2]} castShadow={shadow} />
      <mesh geometry={geo.rest} material={mats.black} position={[PIVOT.x + 0.05, PIVOT.y - ARM_L + 0.45, ARM_Z / 2]} />
      <group ref={arm} position={[PIVOT.x, PIVOT.y, ARM_Z]} onPointerDown={onArmDown}>
        <group ref={lifter}>
          <mesh geometry={geo.tube} material={mats.chrome} position={[(ARM_L - 0.3) / 2 + 0.05, 0, 0]} castShadow={shadow} />
          <mesh geometry={geo.weight} material={mats.black} position={[-0.3, 0, 0]} castShadow={shadow} />
          <group position={[ARM_L, 0, -0.035]} rotation={[0, 0, 0.38]}>
            <mesh geometry={geo.shell} material={mats.black} position={[0.06, 0, 0]} castShadow={shadow} />
            <mesh geometry={geo.cart} material={mats.stylus} position={[0, 0, -0.03]} />
            <mesh geometry={geo.stylus} material={mats.stylus} position={[0, 0, -0.07]} />
          </group>
          {/* Larger invisible grip so the arm is easy to catch on a phone. */}
          <mesh position={[ARM_L * 0.6, 0, 0]}>
            <boxGeometry args={[ARM_L * 1.0, 0.45, 0.2]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        </group>
      </group>
    </group>
  )
})
