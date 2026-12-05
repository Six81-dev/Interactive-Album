import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three/webgpu'
import { contentExists, contentUrl, type Album, type Palette } from '../../content/album'
import type { QualitySettings } from '../../scene/quality'
import { makePlaceholderCover } from './placeholderArt'

// Phase 0 stand-in for the CD edition: a physically based jewel case.
// Real dimensions: 142 × 125 × 10 mm. 1 unit = 10 cm.
const W = 1.42
const H = 1.25
const D = 0.1
const COVER = 1.2

function roundedSlab(w: number, h: number, depth: number, r: number, bevel: number) {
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
    bevelSegments: 4,
    curveSegments: 6,
  })
  geo.translate(0, 0, -depth / 2 + bevel)
  geo.computeVertexNormals()
  return geo
}

export function JewelCase({ album, palette, quality }: { album: Album; palette: Palette; quality: QualitySettings }) {
  const placeholder = useMemo(
    () =>
      makePlaceholderCover({
        title: album.title,
        artist: album.artist,
        subtitle: 'A symphonic power metal album from the book of Joshua',
        palette,
      }),
    [album, palette],
  )
  const [cover, setCover] = useState<THREE.Texture | null>(null)

  useEffect(() => {
    let cancelled = false
    contentExists(album.cover).then((exists) => {
      if (!exists || cancelled) return
      new THREE.TextureLoader().load(contentUrl(album.cover), (tex) => {
        if (cancelled) return
        tex.colorSpace = THREE.SRGBColorSpace
        tex.anisotropy = 8
        setCover(tex)
      })
    })
    return () => {
      cancelled = true
    }
  }, [album.cover])

  useEffect(() => () => placeholder.dispose(), [placeholder])

  const geo = useMemo(
    () => ({
      tray: roundedSlab(W, H, D * 0.55, 0.012, 0.006),
      lid: roundedSlab(W, H, D * 0.4, 0.012, 0.008),
      spine: new THREE.CylinderGeometry(0.018, 0.018, H * 0.98, 24),
      cover: new THREE.PlaneGeometry(COVER, COVER),
    }),
    [],
  )

  const mats = useMemo(
    () => ({
      tray: new THREE.MeshPhysicalMaterial({ color: '#0c0c0e', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      lid: quality.transmission
        ? new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            transmission: 1,
            thickness: 0.02,
            ior: 1.49,
            roughness: 0,
            metalness: 0,
            specularIntensity: 0.5,
            envMapIntensity: 0.3,
          })
        : new THREE.MeshPhysicalMaterial({
            color: '#ffffff',
            transparent: true,
            opacity: 0.06,
            roughness: 0,
            specularIntensity: 0.5,
            envMapIntensity: 0.3,
            depthWrite: false,
          }),
      spine: new THREE.MeshPhysicalMaterial({ color: '#1a1a1d', roughness: 0.3, clearcoat: 0.5 }),
      cover: new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.3, envMapIntensity: 0.4 }),
    }),
    [quality.transmission],
  )

  useEffect(() => {
    mats.cover.map = cover ?? placeholder
    mats.cover.needsUpdate = true
  }, [mats, cover, placeholder])

  return (
    <group>
      <mesh geometry={geo.tray} material={mats.tray} position={[0, 0, -D * 0.22]} castShadow receiveShadow />
      <mesh geometry={geo.cover} material={mats.cover} position={[0.04, 0, D * 0.09]} receiveShadow />
      <mesh geometry={geo.lid} material={mats.lid} position={[0, 0, D * 0.3]} castShadow />
      <mesh geometry={geo.spine} material={mats.spine} position={[-W / 2 + 0.01, 0, D * 0.3]} castShadow />
    </group>
  )
}
