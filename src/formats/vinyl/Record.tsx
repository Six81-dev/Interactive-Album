import { forwardRef, useEffect, useMemo, useState } from 'react'
import * as THREE from 'three/webgpu'
import { useEngineState } from '../../audio/useEngine'
import type { Album } from '../../content/album'
import type { QualitySettings } from '../../scene/quality'
import { makeGrooveMaps, makeRecordLabel, REC } from './textures'

// A 12" LP. Side A faces +z, side B faces −z; each face has grooves cut from
// that side's real song lengths, so the gaps between songs are where the
// songs really change.

export const Record = forwardRef<THREE.Group, { album: Album; quality: QualitySettings }>(function Record({ album, quality }, ref) {
  const { durations } = useEngineState()
  const size = quality.tier === 'ultra' || quality.tier === 'high' ? 2048 : 1024
  const sideTracks = (side: 'A' | 'B') => album.sides[side].map((n) => album.tracks[n - 1])
  // Durations arrive one by one as files are probed: recut once they settle.
  const durKey = useSettled(durations.map((d) => Math.round(d)).join(','), 500)

  const geo = useMemo(() => {
    const face = new THREE.CircleGeometry(REC.r, 160)
    face.computeTangents()
    const label = new THREE.CircleGeometry(REC.label, 96)
    const edge = new THREE.CylinderGeometry(REC.r, REC.r, REC.thickness, 160, 1, true).rotateX(Math.PI / 2)
    return { face, label, edge }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])

  const faces = useMemo(() => {
    const make = (side: 'A' | 'B') => {
      const d = album.sides[side].map((n) => durations[n - 1] || 0)
      const maps = makeGrooveMaps(d, size)
      const vinyl = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: maps.map,
        roughness: 1,
        roughnessMap: maps.roughnessMap,
        metalness: 0,
        anisotropy: 1,
        anisotropyMap: maps.anisotropyMap,
        clearcoat: 0.2,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.35,
      })
      const label = new THREE.MeshStandardMaterial({
        map: makeRecordLabel(album, side, sideTracks(side), size >= 2048 ? 1024 : 512),
        roughness: 0.85,
      })
      return { vinyl, label }
    }
    return { A: make('A'), B: make('B') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, durKey, size])
  useEffect(
    () => () =>
      Object.values(faces).forEach((f) => {
        f.vinyl.map?.dispose()
        f.vinyl.roughnessMap?.dispose()
        f.vinyl.anisotropyMap?.dispose()
        f.vinyl.dispose()
        f.label.map?.dispose()
        f.label.dispose()
      }),
    [faces],
  )

  const edge = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#0a0a0b', roughness: 0.35, clearcoat: 0.3 }), [])
  const h = REC.thickness / 2

  return (
    <group ref={ref}>
      <mesh geometry={geo.face} material={faces.A.vinyl} position={[0, 0, h]} castShadow={quality.shadows} />
      <mesh geometry={geo.label} material={faces.A.label} position={[0, 0, h + 0.0006]} />
      <mesh geometry={geo.face} material={faces.B.vinyl} position={[0, 0, -h]} rotation={[0, Math.PI, 0]} />
      <mesh geometry={geo.label} material={faces.B.label} position={[0, 0, -h - 0.0006]} rotation={[0, Math.PI, 0]} />
      <mesh geometry={geo.edge} material={edge} />
    </group>
  )
})

function useSettled<T>(value: T, ms: number) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return settled
}
