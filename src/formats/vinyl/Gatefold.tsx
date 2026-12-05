import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as THREE from 'three/webgpu'
import { drawPage, type PageSpec } from '../../booklet/pages'
import type { Album } from '../../content/album'
import type { QualitySettings } from '../../scene/quality'
import { VINYL } from '../layout'
import { makeInnerSleeve } from './textures'
import { printMaterial } from '../../booklet/print'

// A gatefold LP jacket: two boards of printed card joined at the spine. The
// front board swings open to the left like a book; the insert booklet rests
// inside the front board and the record in its paper sleeve inside the back.

export const SLEEVE = VINYL.sleeve
const BOARD_T = 0.012
/** Gap between the boards when shut, room for the record and booklet. */
export const GAP = 0.05

interface GatefoldProps {
  album: Album
  quality: QualitySettings
  /** The front board's hinge group; rotation.y opens it (0 shut, −π flat). */
  coverRef: React.Ref<THREE.Group>
  /** Things carried by the front board, in its coordinates (inside face at z −BOARD_T/2). */
  coverContents?: ReactNode
  /** Things carried by the back board, in its coordinates (inside face at z +BOARD_T/2). */
  backContents?: ReactNode
  onPress?: () => void
}

function usePrinted(album: Album, page: PageSpec, res: number) {
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(null)
  useEffect(() => {
    let live = true
    const c = document.createElement('canvas')
    c.width = c.height = res
    drawPage(c.getContext('2d')!, page, { album, style: 'vinyl' }).then(() => {
      if (!live) return
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      setTex(t)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [album, page.kind, res])
  useEffect(() => () => tex?.dispose(), [tex])
  return tex
}

const FRONT: PageSpec = { kind: 'cover' }
const BACK: PageSpec = { kind: 'back' }
const INSIDE_L: PageSpec = { kind: 'intro' }
const INSIDE_R: PageSpec = { kind: 'contents' }

export function Gatefold({ album, quality, coverRef, coverContents, backContents, onPress }: GatefoldProps) {
  const res = quality.tier === 'ultra' ? 2048 : quality.tier === 'high' ? 1536 : 1024
  const front = usePrinted(album, FRONT, res)
  const back = usePrinted(album, BACK, res)
  const insideL = usePrinted(album, INSIDE_L, res)
  const insideR = usePrinted(album, INSIDE_R, res)

  const geo = useMemo(() => new THREE.BoxGeometry(SLEEVE, SLEEVE, BOARD_T), [])
  const spineGeo = useMemo(() => new THREE.BoxGeometry(0.012, SLEEVE, GAP + BOARD_T), [])
  const sleeveGeo = useMemo(() => new THREE.PlaneGeometry(SLEEVE * 0.97, SLEEVE * 0.97), [])
  const sleeveTex = useMemo(() => makeInnerSleeve(1024), [])
  useEffect(
    () => () => {
      geo.dispose()
      spineGeo.dispose()
      sleeveGeo.dispose()
      sleeveTex.dispose()
    },
    [geo, spineGeo, sleeveGeo, sleeveTex],
  )

  // Uncoated card: soft, slightly warm, edges show the grey board inside.
  const card = (map: THREE.Texture | null) =>
    map ? printMaterial(map, 'matte') : new THREE.MeshStandardMaterial({ color: '#d8ccb0', roughness: 0.85 })
  const edge = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b8ab92', roughness: 0.9 }), [])
  const coverMats = useMemo(() => [edge, edge, edge, edge, card(front), card(insideL)], [front, insideL, edge])
  const backMats = useMemo(() => [edge, edge, edge, edge, card(insideR), card(back)], [insideR, back, edge])
  const sleeveMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: sleeveTex, roughness: 0.9, alphaTest: 0.5, side: THREE.DoubleSide }),
    [sleeveTex],
  )

  const shadow = quality.shadows
  return (
    <group
      onClick={(e) => {
        if (!onPress) return
        e.stopPropagation()
        onPress()
      }}
    >
      {/* Back board, centred on the origin. */}
      <group>
        <mesh geometry={geo} material={backMats} castShadow={shadow} receiveShadow={shadow} />
        <mesh geometry={sleeveGeo} material={sleeveMat} position={[0, 0, BOARD_T / 2 + 0.008]} receiveShadow={shadow} />
        {backContents}
      </group>
      {/* Spine. */}
      <mesh geometry={spineGeo} material={edge} position={[-SLEEVE / 2, 0, (GAP + BOARD_T) / 2 - BOARD_T / 2]} />
      {/* Front board on its hinge at the spine. */}
      <group ref={coverRef} position={[-SLEEVE / 2, 0, GAP]}>
        <group position={[SLEEVE / 2, 0, 0]}>
          <mesh geometry={geo} material={coverMats} castShadow={shadow} receiveShadow={shadow} />
          {coverContents}
        </group>
      </group>
    </group>
  )
}

export { BOARD_T }
