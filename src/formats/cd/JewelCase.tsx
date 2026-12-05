import { forwardRef, useEffect, useMemo, type ReactNode } from 'react'
import * as THREE from 'three/webgpu'
import type { QualitySettings } from '../../scene/quality'

// A jewel case: 142 × 125 × 10 mm (1 unit = 10 cm). The base tray holds the
// disc; the clear lid holds the booklet and swings open on its hinge.
export const CASE_W = 1.42
export const CASE_H = 1.25
export const HINGE_X = -CASE_W / 2
const TRAY_D = 0.055
const LID_D = 0.015

export function roundedSlab(w: number, h: number, depth: number, r: number, bevel: number) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 6,
  })
  geo.translate(0, 0, -depth / 2 + bevel)
  geo.computeVertexNormals()
  return geo
}

interface JewelCaseProps {
  quality: QualitySettings
  /** Ref to the hinged lid group; its rotation.y opens the case (0 shut, −π open). */
  lidRef: React.Ref<THREE.Group>
  /** Contents of the lid (the booklet anchor). */
  lidContents?: ReactNode
  /** Contents of the tray (the disc anchor). */
  trayContents?: ReactNode
  onPress?: () => void
}

export const JewelCase = forwardRef<THREE.Group, JewelCaseProps>(function JewelCase(
  { quality, lidRef, lidContents, trayContents, onPress },
  ref,
) {
  const geo = useMemo(
    () => ({
      tray: roundedSlab(CASE_W, CASE_H, TRAY_D, 0.012, 0.006),
      lid: roundedSlab(CASE_W, CASE_H, LID_D, 0.012, 0.005),
      hinge: new THREE.CylinderGeometry(0.02, 0.02, CASE_H * 0.98, 24),
      hub: new THREE.CylinderGeometry(0.11, 0.11, 0.012, 48).rotateX(Math.PI / 2),
      teeth: new THREE.TorusGeometry(0.095, 0.012, 8, 24),
    }),
    [],
  )

  const mats = useMemo(
    () => ({
      tray: new THREE.MeshPhysicalMaterial({ color: '#0b0b0d', roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
      lid: quality.transmission
        ? new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            transmission: 1,
            thickness: 0.015,
            ior: 1.49,
            roughness: 0,
            specularIntensity: 0.55,
            envMapIntensity: 0.35,
          })
        : new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            transparent: true,
            opacity: 0.07,
            roughness: 0,
            specularIntensity: 0.55,
            envMapIntensity: 0.35,
            depthWrite: false,
          }),
      hinge: new THREE.MeshPhysicalMaterial({ color: '#16161a', roughness: 0.3, clearcoat: 0.5 }),
    }),
    [quality.transmission],
  )

  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    },
    [geo, mats],
  )

  return (
    <group ref={ref} onClick={(e) => (e.stopPropagation(), onPress?.())}>
      <mesh geometry={geo.tray} material={mats.tray} position={[0, 0, -TRAY_D / 2 + 0.006]} castShadow={quality.shadows} receiveShadow />
      <mesh geometry={geo.hub} material={mats.tray} position={[0, 0, 0.008]} />
      <mesh geometry={geo.teeth} material={mats.hinge} position={[0, 0, 0.014]} />
      <group position={[0, 0, 0.007]}>{trayContents}</group>
      <mesh geometry={geo.hinge} material={mats.hinge} position={[HINGE_X + 0.012, 0, 0.02]} castShadow={quality.shadows} />
      {/* The lid pivots on the hinge at the left edge. */}
      <group position={[HINGE_X, 0, 0.02]}>
        <group ref={lidRef}>
          <group position={[-HINGE_X, 0, -0.02]}>
            <mesh geometry={geo.lid} material={mats.lid} position={[0, 0, 0.0425]} castShadow={quality.shadows} renderOrder={3} />
            {/* The booklet rests just behind the clear lid (inner face at 0.035),
                with its full thickness of pages clear of the plastic. */}
            <group position={[0, 0, 0.019]}>{lidContents}</group>
          </group>
        </group>
      </group>
    </group>
  )
})
