import { forwardRef, useEffect, useMemo } from 'react'
import * as THREE from 'three/webgpu'
import {
  abs,
  cameraPosition,
  clamp,
  cross,
  dot,
  float,
  fract,
  length,
  mix,
  modelWorldMatrix,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl'
import type { Album } from '../../content/album'
import { makeDiscLabel } from './labels'

// A 120 mm compact disc (1 unit = 10 cm), lying in its local XY plane,
// label side facing +Z.
export const DISC_R = 0.6
const HOLE_R = 0.075
const THICK = 0.012

/**
 * Diffraction: the pits form tightly packed circular tracks, which split
 * light into a rainbow. The colour at a point depends on how the light/view
 * half-vector lines up with the groove direction there, so the rainbow
 * streak stays put relative to the light while the disc spins.
 */
function diffractionMaterial(label: THREE.Texture | null, lightDir: THREE.Vector3) {
  const mat = new THREE.MeshPhysicalNodeMaterial()
  const L = uniform(lightDir.clone().normalize())

  const centre = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz
  const n = normalize(normalWorld)
  const radial = normalize(positionWorld.sub(centre))
  const groove = normalize(cross(n, radial))
  const V = normalize(cameraPosition.sub(positionWorld))
  const H = normalize(V.add(L))
  const d = dot(groove, H)

  const r = length(positionLocal.xy)
  const dataArea = smoothstep(0.205, 0.225, r).mul(float(1).sub(smoothstep(0.585, 0.598, r)))

  // Spectrum: hue from the alignment, brightest where it is strongest.
  const hue = fract(abs(d).mul(2.6).add(r.mul(0.35)))
  const rainbow = clamp(abs(fract(vec3(hue, hue.add(2 / 3), hue.add(1 / 3))).mul(6).sub(3)).sub(1), 0, 1)
  const strength = smoothstep(0.08, 0.5, abs(d)).mul(float(1).sub(smoothstep(0.75, 1, abs(d))))
  const sheen = rainbow.mul(strength).mul(dataArea).mul(0.55)

  const silver = vec3(0.86, 0.87, 0.9)
  if (label) {
    const ink = texture(label, uv())
    const a = ink.a
    mat.colorNode = mix(silver, ink.rgb, a)
    mat.metalnessNode = mix(float(1), float(0.05), a)
    mat.roughnessNode = mix(float(0.14), float(0.45), a)
    mat.emissiveNode = sheen.mul(float(1).sub(a))
  } else {
    mat.colorNode = silver
    mat.metalnessNode = float(1)
    mat.roughnessNode = float(0.12)
    mat.emissiveNode = sheen
  }
  return mat
}

export const Disc = forwardRef<THREE.Group, { album: Album; castShadow: boolean }>(function Disc({ album, castShadow }, ref) {
  const label = useMemo(() => makeDiscLabel(album), [album])
  const geo = useMemo(
    () => ({
      top: new THREE.RingGeometry(HOLE_R, DISC_R, 128, 1),
      edge: new THREE.CylinderGeometry(DISC_R, DISC_R, THICK, 128, 1, true).rotateX(Math.PI / 2),
      hole: new THREE.CylinderGeometry(HOLE_R, HOLE_R, THICK, 48, 1, true).rotateX(Math.PI / 2),
    }),
    [],
  )
  const mats = useMemo(() => {
    const light = new THREE.Vector3(2.2, 2.6, 3)
    return {
      top: diffractionMaterial(label, light),
      bottom: diffractionMaterial(null, light),
      edge: new THREE.MeshPhysicalMaterial({ color: '#d8dce4', roughness: 0.1, transmission: 0.6, thickness: 0.01 }),
    }
  }, [label])

  useEffect(
    () => () => {
      label.dispose()
      Object.values(geo).forEach((g) => g.dispose())
      Object.values(mats).forEach((m) => m.dispose())
    },
    [label, geo, mats],
  )

  return (
    <group ref={ref}>
      <mesh geometry={geo.top} material={mats.top} position={[0, 0, THICK / 2]} castShadow={castShadow} receiveShadow />
      <mesh geometry={geo.top} material={mats.bottom} position={[0, 0, -THICK / 2]} rotation={[Math.PI, 0, 0]} />
      <mesh geometry={geo.edge} material={mats.edge} />
      <mesh geometry={geo.hole} material={mats.edge} />
    </group>
  )
})
