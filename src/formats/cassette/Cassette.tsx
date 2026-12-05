import { useFrame } from '@react-three/fiber'
import { forwardRef, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three/webgpu'
import type { Album } from '../../content/album'
import type { QualitySettings } from '../../scene/quality'
import { HUB_R, HUB_X, makeShellLabel, PACK_MAX, SHELL, shellGeometry, WINDOW } from './textures'

// A C-60 compact cassette. Through the window you see the two reels: tape
// winds from one pack to the other as the side plays, so how full each reel
// is tells you how far through the side you are.

/** Driven by the edition: how far through the side, and the hubs' turn. */
export interface ReelState {
  progress: number
  angle: number
}

/** Pack radius on the supply (left) and take-up (right) reels. */
export function packRadii(progress: number) {
  const h2 = HUB_R * HUB_R
  const span = PACK_MAX * PACK_MAX - h2
  const p = Math.min(1, Math.max(0, progress))
  return [Math.sqrt(h2 + span * (1 - p)), Math.sqrt(h2 + span * p)] as const
}

interface CassetteProps {
  album: Album
  quality: QualitySettings
  reels: React.RefObject<ReelState>
}

export const Cassette = forwardRef<THREE.Group, CassetteProps>(function Cassette({ album, quality, reels }, ref) {
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const packL = useRef<THREE.Mesh>(null)
  const packR = useRef<THREE.Mesh>(null)

  const geo = useMemo(() => {
    const hub = new THREE.RingGeometry(0.035, HUB_R, 48)
    const teeth = new THREE.BoxGeometry(0.012, 0.03, 0.03)
    // Unit pack scaled to the current radius each frame.
    const pack = new THREE.CylinderGeometry(1, 1, 0.07, 72).rotateX(Math.PI / 2)
    return {
      shell: shellGeometry(),
      label: new THREE.PlaneGeometry(SHELL.w * 0.995, SHELL.h * 0.995),
      window: new THREE.PlaneGeometry(WINDOW.w, WINDOW.h),
      back: new THREE.PlaneGeometry(WINDOW.w + 0.1, WINDOW.h + 0.06),
      hub,
      teeth,
      pack,
      screw: new THREE.CylinderGeometry(0.012, 0.012, 0.004, 12).rotateX(Math.PI / 2),
    }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const mats = useMemo(() => {
    const labelA = makeShellLabel(album, 'A')
    const labelB = makeShellLabel(album, 'B')
    return {
      shell: new THREE.MeshPhysicalMaterial({ color: '#141318', roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
      labelA: new THREE.MeshStandardMaterial({ map: labelA, transparent: true, roughness: 0.7 }),
      labelB: new THREE.MeshStandardMaterial({ map: labelB, transparent: true, roughness: 0.7 }),
      window: new THREE.MeshPhysicalMaterial({
        color: '#cfd6e6',
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        clearcoat: 1,
        depthWrite: false,
      }),
      inner: new THREE.MeshStandardMaterial({ color: '#2a2833', roughness: 0.6, side: THREE.DoubleSide }),
      hub: new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.45, side: THREE.DoubleSide }),
      tape: new THREE.MeshPhysicalMaterial({ color: '#3a2518', roughness: 0.35, sheen: 0.6, sheenColor: '#a0704a' }),
      screw: new THREE.MeshStandardMaterial({ color: '#9a9aa2', metalness: 1, roughness: 0.3 }),
    }
  }, [album])
  useEffect(
    () => () =>
      Object.values(mats).forEach((m) => {
        ;(m as THREE.MeshStandardMaterial).map?.dispose()
        m.dispose()
      }),
    [mats],
  )

  useFrame(() => {
    const s = reels.current
    if (!s) return
    const [rl, rr] = packRadii(s.progress)
    packL.current?.scale.set(rl, rl, 1)
    packR.current?.scale.set(rr, rr, 1)
    // Same tape speed on both reels: the fuller reel turns slower.
    if (left.current) left.current.rotation.z = -s.angle * (HUB_R / rl)
    if (right.current) right.current.rotation.z = -s.angle * (HUB_R / rr)
  })

  const z = SHELL.d / 2
  const shadow = quality.shadows
  const reel = (x: number, hubRef: React.RefObject<THREE.Group | null>, packRef: React.RefObject<THREE.Mesh | null>) => (
    <group position={[x, WINDOW.y, 0]}>
      <mesh ref={packRef} geometry={geo.pack} material={mats.tape} />
      <group ref={hubRef}>
        <mesh geometry={geo.hub} material={mats.hub} position={[0, 0, 0.036]} />
        <mesh geometry={geo.hub} material={mats.hub} position={[0, 0, -0.036]} rotation={[0, Math.PI, 0]} />
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} geometry={geo.teeth} material={mats.hub} rotation={[0, 0, (i / 6) * Math.PI * 2]} position={[Math.cos((i / 6) * Math.PI * 2) * 0.03, Math.sin((i / 6) * Math.PI * 2) * 0.03, 0]} />
        ))}
      </group>
    </group>
  )

  return (
    <group ref={ref}>
      <mesh geometry={geo.shell} material={mats.shell} castShadow={shadow} receiveShadow={shadow} />
      {/* Inside the window: a dark backing wall between the two faces. */}
      <mesh geometry={geo.back} material={mats.inner} position={[0, WINDOW.y, 0]} />
      {reel(-HUB_X, left, packL)}
      {reel(HUB_X, right, packR)}
      {/* Side A label and window on the front, side B on the back. */}
      <mesh geometry={geo.label} material={mats.labelA} position={[0, 0, z + 0.0008]} />
      <mesh geometry={geo.label} material={mats.labelB} position={[0, 0, -z - 0.0008]} rotation={[0, Math.PI, 0]} />
      <mesh geometry={geo.window} material={mats.window} position={[0, WINDOW.y, z - 0.004]} />
      <mesh geometry={geo.window} material={mats.window} position={[0, WINDOW.y, -z + 0.004]} rotation={[0, Math.PI, 0]} />
      {[
        [-0.44, -0.25],
        [0.44, -0.25],
        [-0.44, 0.25],
        [0.44, 0.25],
        [0, -0.24],
      ].map(([x, y], i) => (
        <mesh key={i} geometry={geo.screw} material={mats.screw} position={[x, y, z + 0.002]} />
      ))}
    </group>
  )
})
