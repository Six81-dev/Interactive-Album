import { useFrame } from '@react-three/fiber'
import { forwardRef, useEffect, useMemo } from 'react'
import * as THREE from 'three/webgpu'
import { useEngine } from '../../audio/useEngine'
import { Lcd } from './labels'

// A 90s portable CD player, lying face-up toward the viewer (+Z).
// The smoked lid window shows the disc spinning inside; `discAnchor` marks
// where the disc sits.

const R = 0.74
const BODY_H = 0.13

export const Discman = forwardRef<THREE.Object3D, { castShadow: boolean; onPress?: () => void }>(function Discman(
  { castShadow, onPress },
  discAnchor,
) {
  const engine = useEngine()
  const lcd = useMemo(() => new Lcd(), [])
  useEffect(() => () => lcd.dispose(), [lcd])

  const geo = useMemo(() => {
    // Body: open-sided cylinder, a top deck ring around the disc well, and a base.
    const side = new THREE.CylinderGeometry(R, R * 0.98, BODY_H, 96, 1, true).rotateX(Math.PI / 2)
    const deck = new THREE.RingGeometry(R * 0.84, R, 96, 1)
    const base = new THREE.CircleGeometry(R * 0.98, 96)
    const wellWall = new THREE.CylinderGeometry(R * 0.84, R * 0.84, 0.04, 96, 1, true).rotateX(Math.PI / 2)
    const lidRing = new THREE.TorusGeometry(R * 0.86, 0.035, 16, 96)
    const window = new THREE.CircleGeometry(R * 0.82, 96)
    const well = new THREE.CircleGeometry(R * 0.84, 96)
    const button = new THREE.CylinderGeometry(0.045, 0.045, 0.02, 24).rotateX(Math.PI / 2)
    const spindle = new THREE.CylinderGeometry(0.06, 0.07, 0.03, 32).rotateX(Math.PI / 2)
    return { side, deck, base, wellWall, lidRing, window, well, button, spindle }
  }, [])

  const mats = useMemo(
    () => ({
      // Brushed aluminium: anisotropic highlights circle the lid like real spun metal.
      body: new THREE.MeshPhysicalMaterial({ color: '#8e9198', metalness: 0.8, roughness: 0.36, anisotropy: 0.8, envMapIntensity: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.25 }),
      trim: new THREE.MeshPhysicalMaterial({ color: '#2a2b30', metalness: 0.3, roughness: 0.35, clearcoat: 0.6 }),
      well: new THREE.MeshStandardMaterial({ color: '#101114', roughness: 0.8 }),
      // Smoked plastic: dark tint, faint reflection, the disc clearly visible.
      window: new THREE.MeshPhysicalMaterial({
        color: '#1d1724',
        transparent: true,
        opacity: 0.38,
        roughness: 0.06,
        metalness: 0,
        specularIntensity: 0.35,
        envMapIntensity: 0.18,
        depthWrite: false,
      }),
      lcd: new THREE.MeshStandardMaterial({ map: lcd.texture, roughness: 0.4, emissive: '#3a4a38', emissiveIntensity: 0.25 }),
      play: new THREE.MeshPhysicalMaterial({ color: '#d9a441', metalness: 0.4, roughness: 0.3 }),
    }),
    [lcd],
  )

  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    },
    [geo, mats],
  )

  useFrame(() => {
    const s = engine.getSnapshot()
    lcd.draw(s.track, engine.time(), s.playing, s.era === 'cd' ? 'cd' : s.era)
  })

  const top = BODY_H / 2
  return (
    <group onClick={(e) => (e.stopPropagation(), onPress?.())}>
      <mesh geometry={geo.side} material={mats.body} castShadow={castShadow} receiveShadow />
      <mesh geometry={geo.deck} material={mats.body} position={[0, 0, top]} castShadow={castShadow} receiveShadow />
      <mesh geometry={geo.base} material={mats.body} position={[0, 0, -top]} rotation={[Math.PI, 0, 0]} />
      <mesh geometry={geo.wellWall} material={mats.well} position={[0, 0, top - 0.02]} />
      <mesh geometry={geo.well} material={mats.well} position={[0, 0, top - 0.035]} />
      <mesh geometry={geo.spindle} material={mats.trim} position={[0, 0, top - 0.02]} />
      <object3D ref={discAnchor} position={[0, 0, top - 0.012]} />
      <mesh geometry={geo.window} material={mats.window} position={[0, 0, top + 0.012]} renderOrder={2} />
      <mesh geometry={geo.lidRing} material={mats.trim} position={[0, 0, top + 0.01]} />
      {/* LCD and buttons on the front lip */}
      <mesh material={mats.lcd} position={[0, -R * 0.93, top - 0.005]} rotation={[-0.35, 0, 0]}>
        <planeGeometry args={[0.36, 0.11]} />
      </mesh>
      {[-0.42, -0.3, 0.3, 0.42].map((x) => (
        <mesh key={x} geometry={geo.button} material={mats.trim} position={[x, -R * 0.86, top]} />
      ))}
      <mesh geometry={geo.button} material={mats.play} position={[0.55, -R * 0.62, top]} scale={1.3} />
    </group>
  )
})
